const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const filesList = document.getElementById('files');
const sendBtn = document.getElementById('send-btn');
const resetBtn = document.getElementById('reset-btn');
const jobCard = document.getElementById('job-card');
const jobBar = document.getElementById('job-bar');
const jobMsg = document.getElementById('job-msg');
const jobError = document.getElementById('job-error');
const jobResult = document.getElementById('job-result');
const tourUrlInput = document.getElementById('tour-url');
const tourLink = document.getElementById('tour-link');
const copyBtn = document.getElementById('copy-btn');

let sessionId = null;
const items = new Map(); // localId -> { file, status, xhr, row, bar }

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

['dragenter', 'dragover'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.add('is-drag');
  }),
);
['dragleave', 'drop'].forEach((evt) =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-drag');
  }),
);
dropzone.addEventListener('drop', (e) => {
  if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});

fileInput.addEventListener('change', () => {
  if (fileInput.files?.length) addFiles(fileInput.files);
  fileInput.value = '';
});

sendBtn.addEventListener('click', startProcessing);
resetBtn.addEventListener('click', resetAll);
copyBtn.addEventListener('click', () => {
  tourUrlInput.select();
  navigator.clipboard?.writeText(tourUrlInput.value).catch(() => {});
  copyBtn.textContent = 'Скопировано';
  setTimeout(() => (copyBtn.textContent = 'Копировать'), 1500);
});

async function ensureSession() {
  if (sessionId) return sessionId;
  const r = await fetch('/api/sessions', { method: 'POST' });
  if (!r.ok) throw new Error('Не удалось создать сессию');
  const data = await r.json();
  sessionId = data.sessionId;
  return sessionId;
}

async function addFiles(fileList) {
  const accepted = Array.from(fileList).filter(
    (f) => f.type.startsWith('image/') || f.type.startsWith('video/'),
  );
  if (!accepted.length) return;

  await ensureSession();
  resetBtn.hidden = false;

  for (const file of accepted) {
    const localId = `f_${Math.random().toString(36).slice(2, 10)}`;
    const row = renderFile(localId, file);
    filesList.appendChild(row);
    const item = { file, status: 'uploading', row, bar: row.querySelector('.file__bar'), localId };
    items.set(localId, item);
    uploadOne(item);
  }
  refreshSendState();
}

function renderFile(localId, file) {
  const li = document.createElement('li');
  li.className = 'file';
  li.dataset.id = localId;

  const thumb = document.createElement('div');
  thumb.className = 'file__thumb';
  if (file.type.startsWith('image/')) {
    const img = document.createElement('img');
    img.src = URL.createObjectURL(file);
    img.onload = () => URL.revokeObjectURL(img.src);
    thumb.appendChild(img);
  } else if (file.type.startsWith('video/')) {
    const v = document.createElement('video');
    v.src = URL.createObjectURL(file);
    v.muted = true;
    v.playsInline = true;
    thumb.appendChild(v);
  } else {
    thumb.textContent = 'file';
  }

  const info = document.createElement('div');
  info.className = 'file__info';
  const name = document.createElement('div');
  name.className = 'file__name';
  name.textContent = file.name;
  const meta = document.createElement('div');
  meta.className = 'file__meta';
  meta.textContent = `${formatSize(file.size)} · загрузка 0%`;
  const progress = document.createElement('div');
  progress.className = 'file__progress';
  const bar = document.createElement('div');
  bar.className = 'file__bar';
  progress.appendChild(bar);
  info.appendChild(name);
  info.appendChild(meta);
  info.appendChild(progress);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'file__remove';
  remove.textContent = '×';
  remove.title = 'Убрать';
  remove.addEventListener('click', () => removeItem(localId));

  li.appendChild(thumb);
  li.appendChild(info);
  li.appendChild(remove);
  return li;
}

function uploadOne(item) {
  const { file, row, bar, localId } = item;
  const meta = row.querySelector('.file__meta');

  const fd = new FormData();
  fd.append('file', file, file.name);

  const xhr = new XMLHttpRequest();
  item.xhr = xhr;
  xhr.open('POST', `/api/sessions/${sessionId}/files`);
  xhr.upload.addEventListener('progress', (e) => {
    if (!e.lengthComputable) return;
    const pct = Math.round((e.loaded / e.total) * 100);
    bar.style.width = pct + '%';
    meta.textContent = `${formatSize(file.size)} · загрузка ${pct}%`;
  });
  xhr.addEventListener('load', () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      item.status = 'done';
      bar.style.width = '100%';
      row.classList.add('file--done');
      meta.textContent = `${formatSize(file.size)} · загружено`;
    } else {
      item.status = 'error';
      row.classList.add('file--error');
      meta.textContent = `${formatSize(file.size)} · ошибка (${xhr.status})`;
    }
    refreshSendState();
  });
  xhr.addEventListener('error', () => {
    item.status = 'error';
    row.classList.add('file--error');
    meta.textContent = `${formatSize(file.size)} · ошибка сети`;
    refreshSendState();
  });
  xhr.send(fd);
}

function removeItem(localId) {
  const item = items.get(localId);
  if (!item) return;
  if (item.xhr && item.status === 'uploading') item.xhr.abort();
  item.row.remove();
  items.delete(localId);
  refreshSendState();
}

function refreshSendState() {
  const list = Array.from(items.values());
  const hasAny = list.length > 0;
  const allDone = hasAny && list.every((i) => i.status === 'done');

  sendBtn.hidden = !hasAny;
  sendBtn.disabled = !allDone;
  resetBtn.hidden = !hasAny;
}

async function startProcessing() {
  sendBtn.disabled = true;
  resetBtn.disabled = true;
  jobCard.hidden = false;
  jobError.hidden = true;
  jobResult.hidden = true;
  jobBar.style.width = '2%';
  jobMsg.textContent = 'Ставим задачу в очередь…';

  let jobId;
  try {
    const r = await fetch(`/api/sessions/${sessionId}/process`, { method: 'POST' });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Не удалось запустить обработку');
    jobId = data.jobId;
  } catch (err) {
    showError(String(err.message || err));
    sendBtn.disabled = false;
    resetBtn.disabled = false;
    return;
  }

  pollJob(jobId);
}

async function pollJob(jobId) {
  let stopped = false;
  while (!stopped) {
    let data;
    try {
      const r = await fetch(`/api/jobs/${jobId}`);
      data = await r.json();
    } catch {
      await sleep(1500);
      continue;
    }

    if (typeof data.progress === 'number') {
      jobBar.style.width = `${Math.max(2, Math.min(100, data.progress))}%`;
    }
    if (data.message) jobMsg.textContent = data.message;

    if (data.status === 'done') {
      jobBar.style.width = '100%';
      jobMsg.textContent = 'Готово';
      tourUrlInput.value = data.tourUrl;
      tourLink.href = data.tourUrl;
      jobResult.hidden = false;
      stopped = true;
      break;
    }
    if (data.status === 'failed') {
      showError(data.error || 'Обработка не удалась');
      stopped = true;
      break;
    }
    await sleep(1500);
  }
}

function showError(msg) {
  jobError.hidden = false;
  jobError.textContent = msg;
}

function resetAll() {
  for (const item of items.values()) {
    if (item.xhr && item.status === 'uploading') item.xhr.abort();
    item.row.remove();
  }
  items.clear();
  sessionId = null;
  jobCard.hidden = true;
  jobError.hidden = true;
  jobResult.hidden = true;
  jobBar.style.width = '0%';
  refreshSendState();
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
