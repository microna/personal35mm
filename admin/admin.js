// Photo CMS front end — talks to cms.js (node cms.js)

const WEBP_WIDTHS = [800, 1600, 2400];
const WEBP_QUALITY = 0.82;
const DEFAULTS_KEY = 'cms_defaults';
const DEFAULT_FIELDS = ['camera', 'film', 'location'];

const form = document.getElementById('photoForm');
const fileInput = document.getElementById('fileInput');
const dropzone = document.getElementById('dropzone');
const preview = document.getElementById('preview');
const dropText = document.getElementById('dropText');
const fileInfo = document.getElementById('fileInfo');
const statusEl = document.getElementById('status');
const saveBtn = document.getElementById('saveBtn');
const cancelBtn = document.getElementById('cancelEdit');
const formHeading = document.getElementById('formHeading');
const list = document.getElementById('photoList');
const countEl = document.getElementById('count');

let photos = [];
let selectedFile = null;
let editingId = null;
let busy = false;

// ── API ───────────────────────────────────────────────
async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ── Helpers ───────────────────────────────────────────
function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle('is-error', isError);
}

function setBusy(value) {
  busy = value;
  saveBtn.disabled = value;
  list.querySelectorAll('button').forEach(b => { b.disabled = value; });
}

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function formatBytes(bytes) {
  return bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`;
}

const siteUrl = rel => `/${rel}`;

function thumbSrc(photo) {
  return siteUrl(photo.sizes?.[0]?.src || photo.src);
}

// Remember camera / film / location between uploads
function loadDefaults() {
  try {
    return JSON.parse(localStorage.getItem(DEFAULTS_KEY)) || {};
  } catch {
    return {};
  }
}

function saveDefaults() {
  try {
    const values = Object.fromEntries(DEFAULT_FIELDS.map(f => [f, form.elements[f].value.trim()]));
    localStorage.setItem(DEFAULTS_KEY, JSON.stringify(values));
  } catch {
    // storage unavailable — defaults are only a convenience
  }
}

function applyDefaults() {
  const saved = loadDefaults();
  const fallback = { camera: 'Kyiv 2a + Jupiter 8', film: 'Kodak Gold 200', location: 'Kyiv, Ukraine' };
  for (const f of DEFAULT_FIELDS) form.elements[f].value = saved[f] ?? fallback[f];
}

// ── Image processing (in the browser, no tools needed) ─
async function decodeImage(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return createImageBitmap(file);
  }
}

// Resized WebP copies for srcset. The original file is kept untouched for the fullscreen viewer.
async function makeVariants(bitmap, onProgress) {
  const { width, height } = bitmap;
  const targets = WEBP_WIDTHS.filter(w => w < width);
  if (width <= WEBP_WIDTHS[WEBP_WIDTHS.length - 1]) targets.push(width);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const variants = [];

  for (const [i, w] of targets.entries()) {
    onProgress(`Making WebP ${i + 1} of ${targets.length} (${w}px)…`);
    canvas.width = w;
    canvas.height = Math.round((height * w) / width);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY));
    // Older Safari can't encode WebP and silently returns PNG — skip variants then
    if (!blob || blob.type !== 'image/webp') return { variants: [], webpSupported: false };
    variants.push({ w, dataUrl: await readAsDataUrl(blob) });
  }
  return { variants, webpSupported: true };
}

// ── File selection ────────────────────────────────────
function selectFile(file) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    setStatus('Please choose a JPEG, PNG or WebP image.', true);
    return;
  }
  selectedFile = file;
  preview.src = URL.createObjectURL(file);
  preview.hidden = false;
  dropText.hidden = true;
  preview.onload = () => {
    fileInfo.textContent = `${file.name} · ${preview.naturalWidth} × ${preview.naturalHeight} · ${formatBytes(file.size)}`;
    fileInfo.hidden = false;
  };
  setStatus('');
  if (!form.elements.title.value) form.elements.title.focus();
}

fileInput.addEventListener('change', () => selectFile(fileInput.files[0]));

['dragenter', 'dragover'].forEach(type =>
  dropzone.addEventListener(type, e => {
    e.preventDefault();
    if (!editingId) dropzone.classList.add('is-dragover');
  })
);
['dragleave', 'drop'].forEach(type =>
  dropzone.addEventListener(type, () => dropzone.classList.remove('is-dragover'))
);
dropzone.addEventListener('drop', e => {
  e.preventDefault();
  if (!editingId) selectFile(e.dataTransfer.files[0]);
});

// ── Form: add / edit ──────────────────────────────────
function metaFromForm() {
  const fields = ['title', 'description', 'camera', 'film', 'location', 'alt', 'layout'];
  return Object.fromEntries(fields.map(f => [f, form.elements[f].value.trim()]));
}

function resetForm() {
  editingId = null;
  selectedFile = null;
  form.reset();
  applyDefaults();
  fileInput.value = '';
  preview.hidden = true;
  preview.removeAttribute('src');
  dropText.hidden = false;
  fileInfo.hidden = true;
  dropzone.classList.remove('is-locked');
  formHeading.textContent = 'Add photo';
  saveBtn.textContent = 'Save photo';
  cancelBtn.hidden = true;
  form.querySelector('.field.is-invalid')?.classList.remove('is-invalid');
  renderList();
}

function startEdit(id) {
  const photo = photos.find(p => p.id === id);
  if (!photo) return;
  resetForm();
  editingId = id;
  for (const f of ['title', 'description', 'camera', 'film', 'location', 'alt']) form.elements[f].value = photo[f] || '';
  form.elements.layout.value = photo.layout || 'auto';
  preview.src = thumbSrc(photo);
  preview.hidden = false;
  dropText.hidden = true;
  dropzone.classList.add('is-locked');
  fileInfo.textContent = `${photo.id} · ${photo.width} × ${photo.height} · image can't be replaced, add a new photo instead`;
  fileInfo.hidden = false;
  formHeading.textContent = `Edit “${photo.title}”`;
  saveBtn.textContent = 'Save changes';
  cancelBtn.hidden = false;
  renderList();
  form.elements.title.focus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

cancelBtn.addEventListener('click', () => {
  resetForm();
  setStatus('');
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;

  const meta = metaFromForm();
  const titleField = form.elements.title.closest('.field');
  titleField.classList.toggle('is-invalid', !meta.title);
  if (!meta.title) {
    setStatus('Add a title.', true);
    form.elements.title.focus();
    return;
  }

  setBusy(true);
  try {
    if (editingId) {
      await request('PUT', `/api/photos/${editingId}`, meta);
      setStatus(`Saved “${meta.title}”.`);
    } else {
      if (!selectedFile) {
        setStatus('Choose a photo first.', true);
        return;
      }
      setStatus('Reading image…');
      const bitmap = await decodeImage(selectedFile);
      const { variants, webpSupported } = await makeVariants(bitmap, setStatus);
      const { width, height } = bitmap;
      bitmap.close();

      setStatus('Uploading…');
      const original = await readAsDataUrl(selectedFile);
      const photo = await request('POST', '/api/photos', { ...meta, width, height, original, variants });
      saveDefaults();
      setStatus(
        webpSupported
          ? `Added “${photo.title}” with ${photo.sizes.length} WebP size${photo.sizes.length === 1 ? '' : 's'}.`
          : `Added “${photo.title}” (this browser can't make WebP — use Chrome or Firefox for smaller files).`
      );
    }
    photos = await request('GET', '/api/photos');
    resetForm();
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    setBusy(false);
  }
});

// ── List: reorder / edit / delete ─────────────────────
function renderList() {
  countEl.textContent = `${photos.length} total`;
  if (!photos.length) {
    list.innerHTML = '<li class="empty">No photos yet — add your first one.</li>';
    return;
  }
  list.innerHTML = photos
    .map((p, i) => {
      const meta = [p.camera, p.film, p.location].filter(Boolean).map(escapeHtml).join(' · ');
      return `
        <li class="photo-row${p.id === editingId ? ' is-editing' : ''}" data-id="${escapeHtml(p.id)}">
          <span class="photo-row__num">${String(i + 1).padStart(2, '0')}</span>
          <img class="photo-row__thumb" src="${escapeHtml(thumbSrc(p))}" alt="" loading="lazy" />
          <div class="photo-row__info">
            <div class="photo-row__title">${escapeHtml(p.title)}</div>
            <div class="photo-row__meta">${meta || '&nbsp;'}</div>
          </div>
          <div class="photo-row__actions">
            <button type="button" class="btn btn--small" data-action="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn--small" data-action="down" aria-label="Move down" ${i === photos.length - 1 ? 'disabled' : ''}>↓</button>
            <a class="btn btn--small" href="/${escapeHtml(photoUrl(p))}" target="_blank" rel="noopener">View</a>
            <button type="button" class="btn btn--small" data-action="edit">Edit</button>
            <button type="button" class="btn btn--small btn--danger" data-action="delete">Delete</button>
          </div>
        </li>`;
    })
    .join('');
}

list.addEventListener('click', async e => {
  const button = e.target.closest('button[data-action]');
  if (!button || busy) return;
  const id = button.closest('.photo-row').dataset.id;
  const action = button.dataset.action;

  if (action === 'edit') return startEdit(id);

  if (action === 'delete') {
    const photo = photos.find(p => p.id === id);
    if (!confirm(`Delete “${photo.title}”? Its files in photos/ are removed too.`)) return;
    setBusy(true);
    try {
      await request('DELETE', `/api/photos/${id}`);
      photos = await request('GET', '/api/photos');
      if (editingId === id) resetForm();
      setStatus(`Deleted “${photo.title}”.`);
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      setBusy(false);
      renderList();
    }
    return;
  }

  // Move up / down
  const from = photos.findIndex(p => p.id === id);
  const to = action === 'up' ? from - 1 : from + 1;
  if (to < 0 || to >= photos.length) return;
  const ids = photos.map(p => p.id);
  [ids[from], ids[to]] = [ids[to], ids[from]];
  setBusy(true);
  try {
    photos = await request('PUT', '/api/photos/order', { ids });
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    setBusy(false);
    renderList();
    list.querySelector(`[data-id="${CSS.escape(id)}"] [data-action="${action}"]:not(:disabled)`)?.focus();
  }
});

document.getElementById('copyCmd').addEventListener('click', async e => {
  try {
    await navigator.clipboard.writeText(document.getElementById('publishCmd').textContent);
    e.target.textContent = 'Copied';
    setTimeout(() => { e.target.textContent = 'Copy command'; }, 1500);
  } catch {
    e.target.textContent = 'Select and copy manually';
  }
});

// ── Start ─────────────────────────────────────────────
applyDefaults();
request('GET', '/api/photos')
  .then(data => {
    photos = data;
    renderList();
  })
  .catch(() => {
    list.innerHTML = '<li class="empty">Can’t reach the CMS. Start it with: node cms.js</li>';
  });
