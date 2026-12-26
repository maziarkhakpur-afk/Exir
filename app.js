const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbxzkC1UDw40KeVN9FfFnE_jBMGYMW2xD93NEPaLuHBAwaIttCFUROqpXJVxwUj6Uvgl/exec';

// هویت هر ایجنت برای نام‌گذاری خودکار فایل‌ها + برچسب‌های آرشیو و پیش‌نمایش
const AGENT_META = {
  handout:     { label: 'جزوه جامع',           icon: '📘', color: '#0F766E' },
  summary:     { label: 'خلاصه شب امتحان',     icon: '⚡', color: '#B45309' },
  mcq:         { label: 'بانک تست',            icon: '🎯', color: '#6D28D9' },
  descriptive: { label: 'امتحان نهایی',         icon: '📝', color: '#1D4ED8' }
};

// انواع کادرهای رنگی در محتوای تولیدشده
const CALLOUT_META = {
  TIP:      { icon: '💡', label: 'نکته طلایی' },
  EXAM:     { icon: '🎯', label: 'نکته امتحانی و کنکوری' },
  WARN:     { icon: '⚠️', label: 'اشتباه رایج و تله' },
  MNEMONIC: { icon: '🧠', label: 'رمز و تکنیک حفظ' },
  EXAMPLE:  { icon: '🧪', label: 'مثال حل‌شده' },
  NOTE:     { icon: '📌', label: 'یادآوری مهم' },
  STEP:     { icon: '🪜', label: 'گام‌به‌گام' },
  ANSWER:   { icon: '✅', label: 'پاسخ و راه‌حل' },
  CARDS:    { icon: '🎴', label: 'کارت‌های مفهومی' },
  FLOW:     { icon: '🧭', label: 'مسیر یادگیری' }
};

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function toFa(n) {
  try { return Number(n).toLocaleString('fa-IR'); } catch (e) { return String(n); }
}

const state = {
  url: localStorage.getItem('exir_url') || DEFAULT_API_URL,
  pin: localStorage.getItem('exir_pin') || '',
  topics: [], sources: [], outputs: [],

  selectedSourceIds: new Set(),
  currentMarkdown: '', currentMeta: null,
  currentTheme: 'theme-exir',
  titleTouched: false,
  collapsedArchiveKeys: new Set(),
  archiveLimit: 20,
  archivePageSize: 20,
  ocrFontPx: Number(localStorage.getItem('exir_ocr_font')) || 15,
  previewFontPx: Number(localStorage.getItem('exir_preview_font')) || 15
};

// یکسان‌سازی متن فارسی برای جستجو (ی/ك عربی، نیم‌فاصله و فاصله‌ها)
function normalizeFa(s) {
  return String(s == null ? '' : s)
    .toLowerCase()
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\u200c\u200e\u200f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function showLoader(title, sub) {
  document.getElementById('loader-title').textContent = title || 'اکسیر در حال پردازش است...';
  document.getElementById('loader-sub').textContent = sub || 'لطفاً چند لحظه صبر کنید';
  document.getElementById('loader').classList.add('show');
}
function hideLoader() { document.getElementById('loader').classList.remove('show'); }

function setConnStatus(online) {
  const dot = document.getElementById('connDot');
  const lbl = document.getElementById('connLabel');
  dot.className = 'status-dot ' + (online ? 'online' : 'offline');
  lbl.textContent = online ? 'متصل به سرور' : 'قطع (تنظیمات)';
}

// ارتباط اصلاح‌شده با Google Apps Script
async function apiCall(payload) {
  if (!state.url || !state.pin) {
    document.getElementById('settingsModal').classList.add('show');
    throw new Error('ابتدا آدرس سرور و رمز ورود را وارد کنید.');
  }
  const res = await fetch(state.url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, pin: state.pin })
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('پاسخ نامعتبر از سرور. مطمئن شوید در Deploy گزینه Who has access روی Anyone باشد.');
  }
  if (data.status !== 'ok' && data.status !== 'ocr_failed') throw new Error(data.message || 'خطای سرور');
  return data;
}

async function loadInitData() {
  if (!state.url || !state.pin) {
    setConnStatus(false);
    document.getElementById('settingsModal').classList.add('show');
    return;
  }
  showLoader('در حال اتصال به کتابخانه اکسیر...', 'بارگذاری منابع، تگ‌ها و آرشیو');
  try {
    const data = await apiCall({ action: 'getInitData' });
    state.topics = data.topics || [];
    state.sources = data.sources || [];
    state.outputs = data.outputs || [];
    setConnStatus(true);
    renderAll();
  } catch (e) {
    setConnStatus(false);
    document.getElementById('conn-msg').innerHTML = `<span style="color:#E11D48;">❌ ${e.message}</span>`;
    document.getElementById('settingsModal').classList.add('show');
  } finally {
    hideLoader();
  }
}

function renderAll() {
  document.getElementById('stat-sources').textContent = state.sources.length;
  document.getElementById('stat-outputs').textContent = state.outputs.length;

  document.getElementById('topics-datalist').innerHTML = state.topics.map(t => `<option value="${t.name}">`).join('');

  const sel = document.getElementById('source-selector-list');
  sel.innerHTML = state.sources.length
    ? state.sources.map(s => `
        <span class="chip ${state.selectedSourceIds.has(s.extractedDocId) ? 'selected' : ''}"
              onclick="toggleSource('${escHtml(s.extractedDocId)}', this)">
          ${s.coreKnowledge ? '🎓 ' : ''}${escHtml(s.title)} (${escHtml(s.grade)})
        </span>`).join('')
    : '<span style="color:var(--muted);font-size:0.86rem;">هنوز منبعی ثبت نشده (تولید بر اساس کتاب درسی رسمی انجام می‌شود)</span>';

  document.getElementById('library-items').innerHTML = state.sources.map(s => `
    <div class="item-card ${s.coreKnowledge ? 'is-core-source' : ''}">
      <div>
        <strong>${escHtml(s.title)}</strong>
        <div class="tags" style="margin-top:8px;">
          ${s.coreKnowledge ? '<span class="tag core-tag">🎓 دانش پایه ایجنت‌ها</span>' : ''}
          <span class="tag">${escHtml(s.grade)}</span>
          <span class="tag amber">${escHtml(s.topic)}</span>
          <span class="tag">${escHtml(s.sourceType)}</span>
          ${s.sourceLink ? '<span class="tag">🔗 از لینک Drive</span>' : ''}
          ${s.readRange ? `<span class="tag">محدوده: ${escHtml(s.readRange)}</span>` : ''}
        </div>
      </div>
      <div class="item-actions">
        <button type="button" class="core-toggle ${s.coreKnowledge ? 'is-core' : ''}"
                onclick="toggleSourceCore('${escHtml(s.id)}')"
                title="منبع دانش پایه همیشه در همهٔ تولیدها خوانده می‌شود">
          ${s.coreKnowledge ? '🎓 دانش پایه ✓' : '🎓 دانش پایه'}
        </button>
      </div>
    </div>
  `).join('') || '<p style="color:var(--muted)">کتابخانه هنوز خالی است.</p>';

  renderArchive();
}

window.toggleSourceCore = async (sourceId) => {
  const src = state.sources.find(s => String(s.id) === String(sourceId));
  if (!src) return;
  const next = !src.coreKnowledge;
  try {
    await apiCall({ action: 'setSourceCoreKnowledge', sourceId: src.id, coreKnowledge: next });
    src.coreKnowledge = next;
    renderAll();
  } catch (e) {
    alert('خطا در تغییر وضعیت دانش پایه: ' + e.message);
  }
};

window.toggleSource = (docId, el) => {
  if (state.selectedSourceIds.has(docId)) {
    state.selectedSourceIds.delete(docId);
    el.classList.remove('selected');
  } else {
    state.selectedSourceIds.add(docId);
    el.classList.add('selected');
  }
};

function formatFaDate(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }).format(d);
  } catch (e) { return ''; }
}

function updateArchiveToggleLabel() {
  const btn = document.getElementById('archive-toggle-all');
  const groups = Array.from(document.querySelectorAll('#archive-items details[data-key]'));
  if (!btn) return;
  if (!groups.length) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  const anyOpen = groups.some(d => d.open);
  btn.textContent = anyOpen ? 'بستن همه' : 'باز کردن همه';
}

// تگ‌های هر فایل: تگ‌های ذخیره‌شده در بک‌اند + پایه/مبحث/نوع/سطح (برای فایل‌های قدیمی هم پر می‌شود)
function getOutputTags(o) {
  const meta = AGENT_META[o.outputType] || AGENT_META.handout;
  const raw = [].concat(
    Array.isArray(o.tags) ? o.tags : [],
    [o.grade, o.topic, meta.label, o.difficulty, 'شیمی']
  );
  const seen = {};
  const out = [];
  raw.forEach(t => {
    const clean = normalizeFa(t).replace(/,/g, ' ');
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(clean);
  });
  return out;
}

window.searchArchiveTag = (tag) => {
  const input = document.getElementById('archive-search');
  if (!input) return;
  input.value = tag || '';
  resetArchiveLimitAndRender();
};

function archiveRowHtml(o) {
  const meta = AGENT_META[o.outputType] || AGENT_META.handout;
  const date = formatFaDate(o.createdAt);
  const tags = getOutputTags(o);
  const shown = tags.slice(0, 8);
  const more = tags.length - shown.length;
  return `<div class="archive-row type-${escHtml(o.outputType || 'handout')}">
    <div class="ar-icon" title="${escHtml(meta.label)}">${meta.icon}</div>
    <div class="ar-main">
      <div class="ar-title-row">
        <strong class="ar-title">${escHtml(o.title)}</strong>
        <span class="ar-badge" style="--badge:${meta.color}">${meta.label}</span>
      </div>
      <div class="ar-meta">
        ${o.difficulty ? `<span>📊 ${escHtml(o.difficulty)}</span>` : ''}
        ${date ? `<span>📅 ${date}</span>` : ''}
      </div>
      <div class="ar-tags" title="${escHtml(tags.join('، '))}">
        ${shown.map(t => `<button type="button" class="ar-tag" data-tag="${escHtml(t)}" onclick="searchArchiveTag(this.dataset.tag)">#${escHtml(t)}</button>`).join('')}
        ${more > 0 ? `<span class="ar-tag ar-tag-more" title="${escHtml(tags.join('، '))}">+${toFa(more)}</span>` : ''}
      </div>
    </div>
    <div class="ar-actions">
      <a href="${escHtml(o.pdfUrl)}" target="_blank" rel="noopener" class="btn btn-primary ar-open">مشاهده PDF</a>
      <button type="button" class="ar-del" title="حذف از آرشیو" onclick="deleteOutput('${escHtml(o.id)}')">🗑</button>
    </div>
  </div>`;
}

// پر کردن کشوی «فیلتر مبحث» با مباحث موجود در آرشیو (بر اساس پایهٔ انتخاب‌شده)
function populateArchiveTopicFilter(grade, typeFilter) {
  const sel = document.getElementById('archive-topic-filter');
  if (!sel) return 'همه';
  const current = sel.value || 'همه';
  const topics = {};
  state.outputs.forEach(o => {
    if (grade && grade !== 'همه' && o.grade !== grade) return;
    if (typeFilter && typeFilter !== 'همه' && o.outputType !== typeFilter) return;
    const t = String(o.topic || '').trim();
    if (t) topics[t] = (topics[t] || 0) + 1;
  });
  const names = Object.keys(topics).sort((a, b) => topics[b] - topics[a] || a.localeCompare(b, 'fa'));
  sel.innerHTML = '<option value="همه">همهٔ مباحث</option>' +
    names.map(t => `<option value="${escHtml(t)}">${escHtml(t)} (${toFa(topics[t])})</option>`).join('');
  sel.value = (current !== 'همه' && names.indexOf(current) !== -1) ? current : 'همه';
  return sel.value;
}

function renderArchive() {
  const q = normalizeFa(document.getElementById('archive-search').value || '');
  const g = document.getElementById('archive-grade-filter').value;
  const topicSel = populateArchiveTopicFilter(g, document.getElementById('archive-type-filter').value);
  const tFilter = document.getElementById('archive-type-filter').value;
  const sortEl = document.getElementById('archive-sort');
  const sortMode = sortEl ? sortEl.value : 'newest';

  const filtered = state.outputs.filter(o => {
    const meta = AGENT_META[o.outputType] || AGENT_META.handout;
    const matchG = g === 'همه' || o.grade === g;
    const matchTopic = topicSel === 'همه' || String(o.topic || '').trim() === topicSel;
    const matchT = tFilter === 'همه' || o.outputType === tFilter;
    const hay = normalizeFa([o.title, o.topic, meta.label, o.grade, o.difficulty, getOutputTags(o).join(' ')].join(' '));
    return matchG && matchTopic && matchT && (!q || hay.includes(q));
  });

  filtered.sort((a, b) => {
    if (sortMode === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'fa');
    const da = String(a.createdAt || '');
    const db = String(b.createdAt || '');
    return sortMode === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
  });

  const visible = filtered.slice(0, state.archiveLimit);
  const loadMoreBtn = document.getElementById('archive-load-more');

  const countEl = document.getElementById('archive-count');
  if (countEl) {
    countEl.textContent = filtered.length
      ? `${toFa(visible.length)} از ${toFa(filtered.length)} فایل${state.outputs.length !== filtered.length ? ' (کل: ' + toFa(state.outputs.length) + ')' : ''}`
      : (state.outputs.length ? 'نتیجه‌ای نیست' : 'خالی');
  }

  const container = document.getElementById('archive-items');
  if (loadMoreBtn) {
    const remaining = filtered.length - visible.length;
    loadMoreBtn.style.display = remaining > 0 ? '' : 'none';
    loadMoreBtn.textContent = `نمایش ${toFa(Math.min(state.archivePageSize, remaining))} فایل بیشتر (${toFa(remaining)} باقی‌مانده)`;
  }

  if (!filtered.length) {
    container.innerHTML = `<div class="archive-empty">
      <span class="ae-emoji">${state.outputs.length ? '🔎' : '🗂'}</span>
      ${state.outputs.length
        ? 'با این فیلترها چیزی پیدا نشد. جستجو یا فیلتر را عوض کن.'
        : 'هنوز فایلی در آرشیو ذخیره نشده است. از تب «تولید محتوا» اولین PDF را بساز و تایید کن.'}
    </div>`;
    updateArchiveToggleLabel();
    return;
  }

  // گروه‌بندی دو سطحی: پایه ← مبحث (برای تعداد زیاد فایل، مرور را ساده می‌کند)
  const gradeGroups = {};
  visible.forEach(o => {
    const gradeKey = o.grade || 'بدون پایه';
    const topicKey = String(o.topic || 'بدون مبحث').trim() || 'بدون مبحث';
    if (!gradeGroups[gradeKey]) gradeGroups[gradeKey] = {};
    if (!gradeGroups[gradeKey][topicKey]) gradeGroups[gradeKey][topicKey] = [];
    gradeGroups[gradeKey][topicKey].push(o);
  });

  const gradeOrder = ['پایه دوازدهم', 'پایه یازدهم', 'پایه دهم'];
  Object.keys(gradeGroups).forEach(k => { if (gradeOrder.indexOf(k) === -1) gradeOrder.push(k); });

  let html = '';
  gradeOrder.forEach(grade => {
    const topics = gradeGroups[grade];
    if (!topics) return;
    const topicNames = Object.keys(topics).sort((a, b) => topics[b].length - topics[a].length || a.localeCompare(b, 'fa'));
    const gradeCount = topicNames.reduce((sum, t) => sum + topics[t].length, 0);
    const gradeKey = 'g:' + grade;
    const gradeOpen = !state.collapsedArchiveKeys.has(gradeKey);

    html += `<details class="archive-group" data-key="${escHtml(gradeKey)}" ${gradeOpen ? 'open' : ''}>
      <summary class="archive-group-head">
        <span class="ag-title"><span class="ag-emoji">🎓</span>${escHtml(grade)}</span>
        <span class="ag-right">
          <span class="ag-count">${toFa(gradeCount)} فایل</span>
          <span class="ag-count">${toFa(topicNames.length)} مبحث</span>
          <span class="ag-caret">▾</span>
        </span>
      </summary>
      <div class="archive-topics">`;

    topicNames.forEach(topic => {
      const items = topics[topic];
      const topicKey = 't:' + grade + '::' + topic;
      const topicOpen = !state.collapsedArchiveKeys.has(topicKey);
      html += `<details class="archive-topic" data-key="${escHtml(topicKey)}" ${topicOpen ? 'open' : ''}>
        <summary class="archive-topic-head">
          <span class="at-title"><span class="at-emoji">🔬</span>${escHtml(topic)}</span>
          <span class="at-right"><span class="at-count">${toFa(items.length)}</span><span class="ag-caret">▾</span></span>
        </summary>
        <div class="archive-rows">${items.map(archiveRowHtml).join('')}</div>
      </details>`;
    });

    html += `</div></details>`;
  });

  container.innerHTML = html;
  container.querySelectorAll('details[data-key]').forEach(det => {
    det.addEventListener('toggle', () => {
      const key = det.dataset.key;
      if (det.open) state.collapsedArchiveKeys.delete(key);
      else state.collapsedArchiveKeys.add(key);
      updateArchiveToggleLabel();
    });
  });
  updateArchiveToggleLabel();
}

// حذف یک خروجی از آرشیو (فایل PDF از Drive هم به سطل زباله می‌رود)
window.deleteOutput = async (id) => {
  const o = state.outputs.find(x => x.id === id);
  if (!o) return;
  if (!confirm(`«${o.title}» از آرشیو حذف شود؟\nفایل PDF و سند پشتیبان آن هم از Drive به سطل زباله می‌روند.`)) return;
  showLoader('در حال حذف از آرشیو...', 'فایل PDF از پوشهٔ پایه به سطل زباله منتقل می‌شود');
  try {
    await apiCall({ action: 'deleteOutput', outputId: id });
    state.outputs = state.outputs.filter(x => x.id !== id);
    document.getElementById('stat-outputs').textContent = state.outputs.length;
    renderArchive();
  } catch (e) {
    alert('خطا در حذف: ' + e.message);
  } finally {
    hideLoader();
  }
};

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

document.getElementById('src-file').onchange = (e) => {
  const f = e.target.files[0];
  document.getElementById('upload-file-label').textContent = f ? `فایل انتخاب شد: ${f.name}` : 'برای انتخاب عکس جزوه یا PDF کلیک کنید';
};

// state برای آپلود موقت (تا کاربر متن OCR را تایید کند)
state.pendingUpload = null;

function resetSourceForm() {
  document.getElementById('src-title').value = '';
  document.getElementById('src-raw-text').value = '';
  document.getElementById('src-file').value = '';
  document.getElementById('src-drive-link').value = '';
  document.getElementById('src-read-range').value = '';
  const coreEl = document.getElementById('src-core-knowledge');
  if (coreEl) coreEl.checked = false;
  document.getElementById('upload-file-label').textContent = 'برای انتخاب عکس جزوه یا PDF کلیک کنید';
  const heroLink = document.getElementById('hero-drive-link');
  if (heroLink) heroLink.value = '';
}

// ===== میان‌بر صفحهٔ خوش‌آمد: ورود لینک Drive در همان لحظهٔ باز شدن اپ =====
document.getElementById('heroLinkBtn').onclick = () => {
  const link = document.getElementById('hero-drive-link').value.trim();
  if (!link) return alert('لطفاً لینک فایل Drive را در کادر بالا بچسبان.');
  document.getElementById('ql-link').value = link;
  document.getElementById('quickLinkModal').classList.add('show');
  setTimeout(() => { try { document.getElementById('ql-title').focus(); } catch (e) {} }, 60);
};

document.getElementById('qlCancelBtn').onclick = () => {
  document.getElementById('quickLinkModal').classList.remove('show');
};

document.getElementById('qlSubmitBtn').onclick = () => {
  const link = document.getElementById('ql-link').value.trim();
  const title = document.getElementById('ql-title').value.trim();
  const grade = document.getElementById('ql-grade').value;
  const topic = document.getElementById('ql-topic').value.trim();
  const sourceType = document.getElementById('ql-type').value;
  const readRange = document.getElementById('ql-range').value.trim();

  if (!link) return alert('لینک فایل Drive را وارد کن.');
  if (!title || !topic) return alert('لطفاً عنوان و نام مبحث را وارد کنید.');

  // انتقال به فرم کتابخانه و اجرای همان مسیر خوانش/پیش‌نمایش
  document.getElementById('src-drive-link').value = link;
  document.getElementById('src-title').value = title;
  document.getElementById('src-grade').value = grade;
  document.getElementById('src-topic').value = topic;
  document.getElementById('src-type').value = sourceType;
  document.getElementById('src-read-range').value = readRange;
  document.getElementById('src-raw-text').value = '';
  document.getElementById('src-file').value = '';
  const coreEl = document.getElementById('src-core-knowledge');
  const qlCoreEl = document.getElementById('ql-core-knowledge');
  if (coreEl && qlCoreEl) coreEl.checked = qlCoreEl.checked;
  if (qlCoreEl) qlCoreEl.checked = false;
  document.getElementById('quickLinkModal').classList.remove('show');
  switchTab('library');
  document.getElementById('uploadSourceBtn').click();
};

document.getElementById('uploadSourceBtn').onclick = async () => {
  const title = document.getElementById('src-title').value.trim();
  const grade = document.getElementById('src-grade').value;
  const topic = document.getElementById('src-topic').value.trim();
  const sourceType = document.getElementById('src-type').value;
  const rawText = document.getElementById('src-raw-text').value.trim();
  const driveUrl = document.getElementById('src-drive-link').value.trim();
  const readRange = document.getElementById('src-read-range').value.trim();
  const fileInput = document.getElementById('src-file');

  if (!title || !topic) return alert('لطفاً عنوان و نام مبحث را وارد کنید.');
  if (driveUrl && fileInput.files.length > 0) return alert('یا فایل را انتخاب کن یا لینک Drive را بده — هر دو با هم نه.');
  if (!driveUrl && fileInput.files.length === 0 && !rawText) return alert('یک فایل انتخاب کن، لینک Drive بده، یا متن منبع را بنویس.');

  showLoader(
    driveUrl ? 'در حال دانلود از Drive و خوانش منبع...' : 'ایجنت خوانش در حال تحلیل منبع...',
    driveUrl ? 'فایل اصلی شما دست‌نخورده می‌ماند؛ فقط خوانده می‌شود' : 'استخراج متن و معادلات شیمیایی با حفظ جهت فلش‌ها'
  );
  try {
    let res = null;
    let sourceLink = '';
    if (driveUrl) {
      res = await apiCall({
        action: 'uploadSourceFromLink', driveUrl, readRange, title, grade, topic, sourceType,
        tags: [grade, topic, sourceType]
      });
      sourceLink = driveUrl;
    } else {
      let base64Data = '', mimeType = '', fileName = '';
      if (fileInput.files.length > 0) {
        const f = fileInput.files[0];
        base64Data = await fileToBase64(f);
        mimeType = f.type;
        fileName = f.name;
      }
      res = await apiCall({
        action: 'uploadSource', title, grade, topic, sourceType, rawText, readRange,
        base64Data, mimeType, fileName, tags: [grade, topic, sourceType]
      });
    }

    // ذخیرهٔ موقت تا کاربر متن را در پیش‌نمایش تایید/ویرایش کند
    const coreEl = document.getElementById('src-core-knowledge');
    state.pendingUpload = {
      title, grade, topic, sourceType, readRange, tags: [grade, topic, sourceType],
      driveFileId: res.driveFileId || '',
      sourceLink: sourceLink || res.sourceLink || '',
      coreKnowledge: !!(coreEl && coreEl.checked)
    };

    const ta = document.getElementById('ocr-preview-text');
    ta.value = res.extractedText || '';
    const warn = document.getElementById('ocr-warning');
    if (res.status === 'ocr_failed') {
      warn.style.display = 'block';
      warn.innerHTML = '';
      const mainMsg = document.createElement('div');
      mainMsg.textContent = '⚠️ ' + (res.message || 'خوانش متن ناموفق بود. متن را دستی بنویسید یا انصراف بدهید.');
      warn.appendChild(mainMsg);
      if (res.error) {
        const det = document.createElement('div');
        det.style.cssText = 'margin-top:6px; font-size:0.76rem; direction:ltr; text-align:left; word-break:break-word; opacity:0.85;';
        det.textContent = 'جزئیات خطا: ' + String(res.error).slice(0, 500);
        warn.appendChild(det);
      }
      ta.placeholder = 'متن استخراج نشد — در صورت تمایل خودتان اینجا بنویسید...';
    } else {
      warn.style.display = 'none';
    }
    document.getElementById('ocrCancelBtn').textContent = state.pendingUpload.driveFileId
      ? 'انصراف (حذف فایل موقت)'
      : 'انصراف (فایل اصلی دست‌نخورده می‌ماند)';
    updateOcrCharCount();
    document.getElementById('ocrPreviewModal').classList.add('show');
  } catch (e) {
    alert('خطا: ' + e.message);
  } finally {
    hideLoader();
  }
};

function applyOcrFont() {
  const ta = document.getElementById('ocr-preview-text');
  if (ta) ta.style.fontSize = state.ocrFontPx + 'px';
}
function changeOcrFont(delta) {
  state.ocrFontPx = Math.max(12, Math.min(24, state.ocrFontPx + delta));
  try { localStorage.setItem('exir_ocr_font', String(state.ocrFontPx)); } catch (e) {}
  applyOcrFont();
}
document.getElementById('ocrFontDown').onclick = () => changeOcrFont(-1);
document.getElementById('ocrFontUp').onclick = () => changeOcrFont(1);
applyOcrFont();

function applyPreviewFont() {
  const sheet = document.getElementById('pdf-preview-sheet');
  if (sheet) sheet.style.setProperty('--preview-font', state.previewFontPx + 'px');
}
function changePreviewFont(delta) {
  state.previewFontPx = Math.max(12, Math.min(22, state.previewFontPx + delta));
  try { localStorage.setItem('exir_preview_font', String(state.previewFontPx)); } catch (e) {}
  applyPreviewFont();
}
document.getElementById('previewFontDown').onclick = () => changePreviewFont(-1);
document.getElementById('previewFontUp').onclick = () => changePreviewFont(1);
applyPreviewFont();

function updateOcrCharCount() {
  const len = document.getElementById('ocr-preview-text').value.length;
  document.getElementById('ocr-char-count').textContent = len.toLocaleString('fa-IR') + ' نویسه';
}
document.getElementById('ocr-preview-text').oninput = updateOcrCharCount;

function closeOcrPreview() {
  document.getElementById('ocrPreviewModal').classList.remove('show');
  state.pendingUpload = null;
}

document.getElementById('ocrCancelBtn').onclick = async () => {
  const p = state.pendingUpload;
  closeOcrPreview();
  if (p && p.driveFileId) {
    try { await apiCall({ action: 'cancelUpload', driveFileId: p.driveFileId }); } catch (e) {}
  }
  resetSourceForm();
};

document.getElementById('ocrSaveBtn').onclick = async () => {
  const p = state.pendingUpload;
  if (!p) return closeOcrPreview();
  const text = document.getElementById('ocr-preview-text').value.trim();
  if (!text) return alert('متنی برای ذخیره وجود ندارد. ابتدا متن را وارد کنید.');

  showLoader('در حال ذخیره در کتابخانه اکسیر...');
  try {
    await apiCall({ action: 'saveSource', ...p, extractedText: text });
    closeOcrPreview();
    alert('✅ منبع پس از تایید شما در کتابخانه ذخیره شد!');
    resetSourceForm();
    await loadInitData();
  } catch (e) {
    alert('خطا: ' + e.message);
  } finally {
    hideLoader();
  }
};

// ===== رندر غنی Markdown در پیش‌نمایش (کالوت‌باکس‌های رنگی، کارت، مسیر، هایلایت) =====
function applyHighlights(html) {
  return String(html || '').replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
}

// محافظت از فرمول‌های $...$ و $$...$$ تا mardown آن‌ها را خراب نکند
function protectMath(md) {
  const store = [];
  const text = String(md || '').replace(/\$\$([\s\S]*?)\$\$|\$([^$\n]+)\$/g, function (m) {
    const idx = store.length;
    store.push(m);
    return 'EXIRMATHTOKEN' + idx + 'END';
  });
  return { text: text, store: store };
}
function restoreMath(html, store) {
  return String(html || '').replace(/EXIRMATHTOKEN(\d+)END/g, function (m, i) {
    return store[Number(i)] || '';
  });
}
function renderInlineMd(text) {
  const p = protectMath(text);
  let html = (typeof marked !== 'undefined' && typeof marked.parseInline === 'function')
    ? marked.parseInline(p.text)
    : escHtml(p.text);
  html = applyHighlights(html);
  return restoreMath(html, p.store);
}
function parseMdBlock(md, opts) {
  const p = protectMath(md);
  let html = marked.parse(p.text, opts || { gfm: true, breaks: true });
  html = applyHighlights(html);
  return restoreMath(html, p.store);
}

function renderCardsHtml(lines) {
  const cards = (lines || []).map(function (line) {
    const raw = String(line || '').trim();
    if (!raw) return null;
    const parts = raw.split('|').map(x => x.trim()).filter(Boolean);
    if (parts.length >= 3) return { icon: parts[0], title: parts[1], desc: parts.slice(2).join(' ') };
    if (parts.length === 2) return { icon: '✨', title: parts[0], desc: parts[1] };
    return { icon: '✨', title: parts[0] || '', desc: '' };
  }).filter(Boolean);
  if (!cards.length) return '';
  return '<div class="callout callout-cards">' +
    '<div class="cards-grid">' + cards.map(function (c) {
      return '<div class="info-card">' +
        '<div class="ic-ico">' + escHtml(c.icon) + '</div>' +
        '<div class="ic-title">' + renderInlineMd(c.title) + '</div>' +
        (c.desc ? '<div class="ic-desc">' + renderInlineMd(c.desc) + '</div>' : '') +
        '</div>';
    }).join('') + '</div></div>';
}

function renderFlowHtml(lines) {
  const steps = (lines || []).map(function (l) {
    return String(l || '').trim()
      .replace(/^[①②③④⑤⑥⑦⑧⑨⑩]\s*/, '')
      .replace(/^\d+[.)]\s*/, '');
  }).filter(Boolean);
  if (!steps.length) return '';
  return '<div class="callout callout-flow">' +
    '<div class="flow-steps">' + steps.map(function (s, idx) {
      return '<div class="flow-step">' +
        '<span class="fs-num">' + toFa(idx + 1) + '</span>' +
        '<div class="fs-text">' + renderInlineMd(s) + '</div>' +
        '</div>';
    }).join('') + '</div></div>';
}

function buildCalloutHtml(c) {
  const key = CALLOUT_META[c.type] ? c.type : 'NOTE';
  const meta = CALLOUT_META[key];
  if (key === 'CARDS') return renderCardsHtml(c.body);
  if (key === 'FLOW') return renderFlowHtml(c.body);
  const bodyMd = (c.body || []).join('\n').trim();
  const bodyHtml = bodyMd ? parseMdBlock(bodyMd, { gfm: true, breaks: true }) : '';
  return '<div class="callout callout-' + key.toLowerCase() + '">' +
    '<div class="callout-head"><span class="callout-ico">' + meta.icon + '</span><span>' + meta.label + '</span></div>' +
    '<div class="callout-body">' + bodyHtml + '</div></div>';
}

function renderRichMarkdown(md) {
  const raw = String(md || '').replace(/\r/g, '');
  const lines = raw.split('\n');
  const callouts = [];
  const kept = [];
  let i = 0;

  while (i < lines.length) {
    const m = lines[i].match(/^\s*>\s*\**\[!([A-Za-z_]+)\]\**\s*(.*)$/);
    if (m) {
      const type = m[1].toUpperCase();
      const body = [];
      if (m[2]) body.push(m[2]);
      i++;
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        body.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const idx = callouts.length;
      callouts.push({ type: type, body: body });
      kept.push('');
      kept.push('EXIRCALLOUTTOKEN' + idx + 'END');
      kept.push('');
      continue;
    }
    kept.push(lines[i]);
    i++;
  }

  const p = protectMath(kept.join('\n'));
  let html = marked.parse(p.text, { gfm: true, breaks: false });
  html = applyHighlights(html);
  html = restoreMath(html, p.store);
  html = html.replace(/<p>\s*EXIRCALLOUTTOKEN(\d+)END\s*<\/p>/g, (m, n) => buildCalloutHtml(callouts[Number(n)]));
  html = html.replace(/EXIRCALLOUTTOKEN(\d+)END/g, (m, n) => buildCalloutHtml(callouts[Number(n)]));
  return html;
}

// ===== نام‌گذاری هوشمند عنوان خروجی (هر ایجنت/مبحث نام یکتا و گویا داشته باشد) =====
function selectedVal(selector, fallback) {
  const el = document.querySelector(selector);
  return el && el.dataset && el.dataset.val ? el.dataset.val : fallback;
}

function buildAutoTitle(outputType, topic, grade) {
  const meta = AGENT_META[outputType] || AGENT_META.handout;
  const g = String(grade || '').replace(/^پایه\s+/, '').trim();
  const t = String(topic || '').trim() || 'شیمی';
  // مبحث اول می‌آید تا همهٔ فایل‌ها با «جزوه...» شروع نشوند و نام هر ایجنت مشخص باشد
  return `${t} — ${meta.label}${g ? ` — پایه ${g}` : ''}`;
}

// جلوگیری از نام تکراری در آرشیو: در صورت تکرار، شمارهٔ فارسی اضافه می‌شود
function ensureUniqueTitle(baseTitle) {
  const titles = new Set(state.outputs.map(o => String(o.title || '').trim()));
  let candidate = baseTitle;
  let n = 2;
  while (titles.has(candidate)) {
    candidate = `${baseTitle} (${toFa(n)})`;
    n++;
  }
  return candidate;
}

function syncAutoTitle(force) {
  const input = document.getElementById('gen-title');
  if (!input) return;
  if (force) state.titleTouched = false;
  if (state.titleTouched) return;
  const topic = (document.getElementById('gen-topic').value || '').trim();
  if (!topic) { input.value = ''; return; }
  const outputType = selectedVal('#gen-type-chips .selected', 'handout');
  const grade = selectedVal('#gen-grade-chips .selected', 'پایه دهم');
  input.value = buildAutoTitle(outputType, topic, grade);
}

document.getElementById('gen-title').addEventListener('input', () => {
  state.titleTouched = true;
});
document.getElementById('gen-topic').addEventListener('input', () => {
  syncAutoTitle();
});

document.getElementById('generatePreviewBtn').onclick = async () => {
  const grade = selectedVal('#gen-grade-chips .selected', 'پایه دهم');
  const outputType = selectedVal('#gen-type-chips .selected', 'handout');
  const topic = document.getElementById('gen-topic').value.trim();
  const difficulty = document.getElementById('gen-difficulty').value;
  let title = document.getElementById('gen-title').value.trim();
  const customNotes = document.getElementById('gen-notes').value.trim();

  if (!topic) return alert('لطفاً نام مبحث را وارد کنید.');
  if (!title || !state.titleTouched) {
    title = ensureUniqueTitle(buildAutoTitle(outputType, topic, grade));
    document.getElementById('gen-title').value = title;
  }

  const typeMeta = AGENT_META[outputType] || AGENT_META.handout;

  showLoader('ایجنت تخصصی در حال نگارش است...', 'بررسی منابع انتخابی و تنظیم فرمول‌های شیمی');
  try {
    const res = await apiCall({
      action: 'generatePreview', grade, outputType, topic, difficulty, customNotes,
      sourceDocIds: Array.from(state.selectedSourceIds),
      autoSources: document.getElementById('gen-auto-sources').checked,
      useCoreKnowledge: document.getElementById('gen-use-core').checked
    });

    state.currentMarkdown = res.markdownContent;
    state.currentMeta = { title, grade, topic, outputType, difficulty };

    const sheet = document.getElementById('pdf-preview-sheet');
    sheet.className = state.currentTheme + ' type-' + outputType;
    applyPreviewFont();
    document.getElementById('pdf-header-kicker').textContent = `${typeMeta.icon} ${typeMeta.label} • اکسیر`;
    document.getElementById('pdf-header-title').textContent = `${typeMeta.icon} ${title}`;
    document.getElementById('pdf-header-meta').innerHTML =
      `<span class="pdf-badge">🎓 ${escHtml(grade)}</span>` +
      `<span class="pdf-badge">🔬 مبحث: ${escHtml(topic)}</span>` +
      `<span class="pdf-badge">📊 ${escHtml(difficulty)}</span>`;
    const bodyEl = document.getElementById('pdf-body-content');
    bodyEl.innerHTML = renderRichMarkdown(res.markdownContent);

    if (window.renderMathInElement) {
      renderMathInElement(bodyEl, {
        delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
        throwOnError: false
      });
    }
    document.getElementById('previewModal').classList.add('show');
  } catch (e) {
    alert('خطا در تولید محتوا: ' + e.message);
  } finally {
    hideLoader();
  }
};

document.getElementById('confirmSavePdfBtn').onclick = async () => {
  showLoader('در حال ساخت PDF واقعی و ذخیره در پوشه پایه...', 'فرمت‌بندی عنوان‌ها، جدول‌ها و فرمول‌ها در Google Docs');
  try {
    // PDF سمت سرور ساخته می‌شود (متن جستجوپذیر و پرینت‌پذیر) — دیگر اسکرین‌شات نیست
    const res = await apiCall({
      action: 'confirmAndSave', ...state.currentMeta,
      templateName: state.currentTheme, markdownContent: state.currentMarkdown,
      sourceDocIds: Array.from(state.selectedSourceIds),
      tags: [state.currentMeta.grade, state.currentMeta.topic, state.currentMeta.outputType, state.currentMeta.difficulty]
    });

    document.getElementById('previewModal').classList.remove('show');
    window.open(res.pdfUrl, '_blank');
    await loadInitData();
    // برای تولید بعدی، عنوان خودکار دوباره از نوع ایجنت و مبحث ساخته شود
    document.getElementById('gen-title').value = '';
    state.titleTouched = false;
    syncAutoTitle();
  } catch (e) {
    alert('خطا در ذخیره PDF: ' + e.message);
  } finally {
    hideLoader();
  }
};

// سوییچ تب‌ها (هم دسکتاپ هم موبایل)
function switchTab(tabName) {
  document.querySelectorAll('.tab-btn, .m-nav-btn, .tab-panel').forEach(el => el.classList.remove('active'));
  document.querySelectorAll(`[data-tab="${tabName}"]`).forEach(el => el.classList.add('active'));
  document.getElementById('tab-' + tabName).classList.add('active');
}
document.querySelectorAll('.tab-btn, .m-nav-btn').forEach(btn => {
  btn.onclick = () => switchTab(btn.dataset.tab);
});

document.querySelectorAll('#gen-grade-chips .select-card, #gen-type-chips .agent-card').forEach(card => {
  card.onclick = () => {
    card.parentElement.querySelectorAll('.selected').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    syncAutoTitle();
  };
});

document.querySelectorAll('#theme-chips .chip').forEach(chip => {
  chip.onclick = () => {
    chip.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    state.currentTheme = chip.dataset.theme;
    const sheet = document.getElementById('pdf-preview-sheet');
    sheet.classList.remove('theme-exir', 'theme-classic', 'theme-exam-night', 'theme-konkur');
    sheet.classList.add(chip.dataset.theme);
  };
});

document.getElementById('closePreviewBtn').onclick = () => document.getElementById('previewModal').classList.remove('show');
document.getElementById('openSettingsBtn').onclick = () => {
  document.getElementById('cfg-url').value = state.url;
  document.getElementById('cfg-pin').value = state.pin;
  document.getElementById('conn-msg').innerHTML = '';
  document.getElementById('settingsModal').classList.add('show');
};
document.getElementById('saveSettingsBtn').onclick = async () => {
  state.url = document.getElementById('cfg-url').value.trim();
  state.pin = document.getElementById('cfg-pin').value.trim();
  localStorage.setItem('exir_url', state.url);
  localStorage.setItem('exir_pin', state.pin);
  document.getElementById('settingsModal').classList.remove('show');
  await loadInitData();
};
function resetArchiveLimitAndRender() {
  state.archiveLimit = state.archivePageSize;
  renderArchive();
}
document.getElementById('archive-search').oninput = resetArchiveLimitAndRender;
document.getElementById('archive-grade-filter').onchange = resetArchiveLimitAndRender;
document.getElementById('archive-topic-filter').onchange = resetArchiveLimitAndRender;
document.getElementById('archive-type-filter').onchange = resetArchiveLimitAndRender;
document.getElementById('archive-sort').onchange = resetArchiveLimitAndRender;
document.getElementById('archive-load-more').onclick = () => {
  state.archiveLimit += state.archivePageSize;
  renderArchive();
};
document.getElementById('archive-toggle-all').onclick = () => {
  const groups = Array.from(document.querySelectorAll('#archive-items details[data-key]'));
  const anyOpen = groups.some(d => d.open);
  groups.forEach(d => {
    d.open = !anyOpen;
    if (!anyOpen) state.collapsedArchiveKeys.delete(d.dataset.key);
    else state.collapsedArchiveKeys.add(d.dataset.key);
  });
  updateArchiveToggleLabel();
};

loadInitData();
