const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbxzkC1UDw40KeVN9FfFnE_jBMGYMW2xD93NEPaLuHBAwaIttCFUROqpXJVxwUj6Uvgl/exec';

const state = {
  url: localStorage.getItem('exir_url') || DEFAULT_API_URL,
  pin: localStorage.getItem('exir_pin') || '',
  topics: [], sources: [], outputs: [],

  selectedSourceIds: new Set(),
  currentMarkdown: '', currentMeta: null,
  currentTheme: 'theme-exir'
};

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
              onclick="toggleSource('${s.extractedDocId}', this)">
          ${s.title} (${s.grade})
        </span>`).join('')
    : '<span style="color:var(--muted);font-size:0.86rem;">هنوز منبعی ثبت نشده (تولید بر اساس کتاب درسی رسمی انجام می‌شود)</span>';

  document.getElementById('library-items').innerHTML = state.sources.map(s => `
    <div class="item-card">
      <div>
        <strong>${s.title}</strong>
        <div class="tags" style="margin-top:8px;">
          <span class="tag">${s.grade}</span>
          <span class="tag amber">${s.topic}</span>
          <span class="tag">${s.sourceType}</span>
          ${s.sourceLink ? '<span class="tag">🔗 از لینک Drive</span>' : ''}
          ${s.readRange ? `<span class="tag">محدوده: ${s.readRange}</span>` : ''}
        </div>
      </div>
    </div>
  `).join('') || '<p style="color:var(--muted)">کتابخانه هنوز خالی است.</p>';

  renderArchive();
}

window.toggleSource = (docId, el) => {
  if (state.selectedSourceIds.has(docId)) {
    state.selectedSourceIds.delete(docId);
    el.classList.remove('selected');
  } else {
    state.selectedSourceIds.add(docId);
    el.classList.add('selected');
  }
};

function renderArchive() {
  const q = (document.getElementById('archive-search').value || '').toLowerCase();
  const g = document.getElementById('archive-grade-filter').value;
  const filtered = state.outputs.filter(o => {
    const matchG = g === 'همه' || o.grade === g;
    const matchQ = !q || (o.title + ' ' + o.topic + ' ' + (o.tags || []).join(' ')).toLowerCase().includes(q);
    return matchG && matchQ;
  });

  document.getElementById('archive-items').innerHTML = filtered.map(o => `
    <div class="item-card">
      <div>
        <strong>${o.title}</strong>
        <div class="tags" style="margin-top:8px;">
          <span class="tag">${o.grade}</span>
          <span class="tag amber">${o.topic}</span>
          <span class="tag">${o.difficulty}</span>
        </div>
      </div>
      <a href="${o.pdfUrl}" target="_blank" class="btn btn-primary" style="text-decoration:none;font-size:0.88rem;padding:9px;">
        مشاهده و دانلود PDF
      </a>
    </div>
  `).join('') || '<p style="color:var(--muted)">موردی در آرشیو پیدا نشد.</p>';
}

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
    state.pendingUpload = {
      title, grade, topic, sourceType, readRange, tags: [grade, topic, sourceType],
      driveFileId: res.driveFileId || '',
      sourceLink: sourceLink || res.sourceLink || ''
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

document.getElementById('generatePreviewBtn').onclick = async () => {
  const grade = document.querySelector('#gen-grade-chips .selected').dataset.val;
  const outputType = document.querySelector('#gen-type-chips .selected').dataset.val;
  const topic = document.getElementById('gen-topic').value.trim();
  const difficulty = document.getElementById('gen-difficulty').value;
  const title = document.getElementById('gen-title').value.trim() || `${topic} - ${grade}`;
  const customNotes = document.getElementById('gen-notes').value.trim();

  if (!topic) return alert('لطفاً نام مبحث را وارد کنید.');

  showLoader('ایجنت تخصصی در حال نگارش است...', 'بررسی منابع انتخابی و تنظیم فرمول‌های شیمی');
  try {
    const res = await apiCall({
      action: 'generatePreview', grade, outputType, topic, difficulty, customNotes,
      sourceDocIds: Array.from(state.selectedSourceIds),
      autoSources: document.getElementById('gen-auto-sources').checked
    });

    state.currentMarkdown = res.markdownContent;
    state.currentMeta = { title, grade, topic, outputType, difficulty };

    document.getElementById('pdf-header-title').textContent = title;
    document.getElementById('pdf-header-meta').textContent = `${grade} | مبحث: ${topic} | سطح: ${difficulty}`;
    const bodyEl = document.getElementById('pdf-body-content');
    bodyEl.innerHTML = marked.parse(res.markdownContent);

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
  };
});

document.querySelectorAll('#theme-chips .chip').forEach(chip => {
  chip.onclick = () => {
    chip.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
    state.currentTheme = chip.dataset.theme;
    document.getElementById('pdf-preview-sheet').className = state.currentTheme;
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
document.getElementById('archive-search').oninput = renderArchive;
document.getElementById('archive-grade-filter').onchange = renderArchive;

loadInitData();
