const state = {
  url: localStorage.getItem('exir_url') || '',
  pin: localStorage.getItem('exir_pin') || '',
  topics: [],
  sources: [],
  outputs: [],
  selectedSourceIds: new Set(),
  currentMarkdown: '',
  currentMeta: null,
  currentTheme: 'theme-exir'
};

// نمایش و مخفی کردن لودر ۳ بعدی
function showLoader(title, sub) {
  document.getElementById('loader-title').textContent = title || 'اکسیر در حال پردازش است...';
  document.getElementById('loader-sub').textContent = sub || 'لطفاً چند لحظه صبر کنید';
  document.getElementById('loader').classList.add('show');
}
function hideLoader() {
  document.getElementById('loader').classList.remove('show');
}

// ارتباط با Google Apps Script (بدون خطای CORS)
async function apiCall(payload) {
  if (!state.url || !state.pin) {
    document.getElementById('settingsModal').classList.add('show');
    throw new Error('ابتدا تنظیمات اتصال را وارد کنید.');
  }
  const res = await fetch(state.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, pin: state.pin })
  });
  const data = await res.json();
  if (data.status !== 'ok') throw new Error(data.message || 'خطای سرور');
  return data;
}

// بارگذاری اولیه اطلاعات
async function loadInitData() {
  if (!state.url || !state.pin) {
    document.getElementById('settingsModal').classList.add('show');
    return;
  }
  showLoader('در حال اتصال به کتابخانه اکسیر...', 'بارگذاری منابع، تگ‌ها و آرشیو');
  try {
    const data = await apiCall({ action: 'getInitData' });
    state.topics = data.topics || [];
    state.sources = data.sources || [];
    state.outputs = data.outputs || [];
    renderAll();
  } catch (e) {
    alert('خطا در اتصال: ' + e.message);
  } finally {
    hideLoader();
  }
}

function renderAll() {
  // پر کردن پیشنهاد خودکار مباحث
  const dl = document.getElementById('topics-datalist');
  dl.innerHTML = state.topics.map(t => `<option value="${t.name}">`).join('');

  // لیست انتخاب منابع در میز کار
  const sel = document.getElementById('source-selector-list');
  sel.innerHTML = state.sources.length
    ? state.sources.map(s => `
        <span class="chip ${state.selectedSourceIds.has(s.extractedDocId) ? 'selected' : ''}"
              onclick="toggleSource('${s.extractedDocId}', this)">
          ${s.title} (${s.grade})
        </span>`).join('')
    : '<span style="color:var(--muted);font-size:0.88rem;">هنوز منبعی ثبت نشده (تولید بر اساس کتاب درسی انجام می‌شود)</span>';

  // کارت‌های کتابخانه
  document.getElementById('library-items').innerHTML = state.sources.map(s => `
    <div class="item-card">
      <div>
        <strong>${s.title}</strong>
        <div class="tags" style="margin-top:8px;">
          <span class="tag">${s.grade}</span>
          <span class="tag amber">${s.topic}</span>
          <span class="tag">${s.sourceType}</span>
        </div>
      </div>
    </div>
  `).join('') || '<p style="color:var(--muted)">کتابخانه خالی است.</p>';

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
      <a href="${o.pdfUrl}" target="_blank" class="btn btn-primary" style="justify-content:center;text-decoration:none;font-size:0.88rem;">
        مشاهده و دانلود PDF
      </a>
    </div>
  `).join('') || '<p style="color:var(--muted)">موردی پیدا نشد.</p>';
}

// تبدیل فایل آپلودی به Base64
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// آپلود منبع به کتابخانه
document.getElementById('uploadSourceBtn').onclick = async () => {
  const title = document.getElementById('src-title').value.trim();
  const grade = document.getElementById('src-grade').value;
  const topic = document.getElementById('src-topic').value.trim();
  const sourceType = document.getElementById('src-type').value;
  const rawText = document.getElementById('src-raw-text').value.trim();
  const fileInput = document.getElementById('src-file');

  if (!title || !topic) return alert('عنوان و مبحث را وارد کنید.');

  showLoader('ایجنت خوانش در حال تحلیل منبع...', 'استخراج متن و معادلات شیمیایی با حفظ جهت فلش‌ها');
  try {
    let base64Data = '', mimeType = '', fileName = '';
    if (fileInput.files.length > 0) {
      const f = fileInput.files[0];
      base64Data = await fileToBase64(f);
      mimeType = f.type;
      fileName = f.name;
    }
    await apiCall({
      action: 'uploadSource',
      title, grade, topic, sourceType, rawText,
      base64Data, mimeType, fileName,
      tags: [grade, topic, sourceType]
    });
    alert('✅ منبع با موفقیت خوانش و در کتابخانه ذخیره شد!');
    document.getElementById('src-title').value = '';
    document.getElementById('src-raw-text').value = '';
    fileInput.value = '';
    await loadInitData();
  } catch (e) {
    alert('خطا: ' + e.message);
  } finally {
    hideLoader();
  }
};

// تولید پیش‌نمایش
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
      action: 'generatePreview',
      grade, outputType, topic, difficulty, customNotes,
      sourceDocIds: Array.from(state.selectedSourceIds)
    });

    state.currentMarkdown = res.markdownContent;
    state.currentMeta = { title, grade, topic, outputType, difficulty };

    document.getElementById('pdf-header-title').textContent = title;
    document.getElementById('pdf-header-meta').textContent = `${grade} | مبحث: ${topic} | سطح: ${difficulty}`;
    const bodyEl = document.getElementById('pdf-body-content');
    bodyEl.innerHTML = marked.parse(res.markdownContent);

    // رندر دقیق فرمول‌های شیمی با KaTeX + mhchem
    if (window.renderMathInElement) {
      renderMathInElement(bodyEl, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false }
        ],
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

// تایید، ساخت PDF فوری با B Nazanin و ذخیره در درایو + پشتیبان Docs
document.getElementById('confirmSavePdfBtn').onclick = async () => {
  showLoader('در حال ساخت PDF و ذخیره در پوشه پایه...', 'ذخیره نسخه پشتیبان Docs در پس‌زمینه');
  try {
    const el = document.getElementById('pdf-preview-sheet');
    const pdfDataUri = await html2pdf().set({
      margin: 10,
      filename: state.currentMeta.title + '.pdf',
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    }).from(el).outputPdf('datauristring');

    const base64Pdf = pdfDataUri.split(',')[1];
    const res = await apiCall({
      action: 'confirmAndSave',
      ...state.currentMeta,
      templateName: state.currentTheme,
      markdownContent: state.currentMarkdown,
      base64Pdf,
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

// مدیریت تب‌ها، چیپ‌ها و مودال‌ها
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.tab-btn, .tab-panel').forEach(el => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  };
});

document.querySelectorAll('#gen-grade-chips .chip, #gen-type-chips .chip').forEach(chip => {
  chip.onclick = () => {
    chip.parentElement.querySelectorAll('.chip').forEach(c => c.classList.remove('selected'));
    chip.classList.add('selected');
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
  document.getElementById('settingsModal').classList.add('show');
};
document.getElementById('saveSettingsBtn').onclick = () => {
  state.url = document.getElementById('cfg-url').value.trim();
  state.pin = document.getElementById('cfg-pin').value.trim();
  localStorage.setItem('exir_url', state.url);
  localStorage.setItem('exir_pin', state.pin);
  document.getElementById('settingsModal').classList.remove('show');
  loadInitData();
};
document.getElementById('archive-search').oninput = renderArchive;
document.getElementById('archive-grade-filter').onchange = renderArchive;

loadInitData();
