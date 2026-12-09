// Shared photo helpers for gallery.html and photo.html.
// photos.json is written by the local CMS (node cms.js) — edit photos there.

async function loadPhotos() {
  const res = await fetch('photos.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`photos.json: ${res.status}`);
  return res.json();
}

function photoUrl(photo) {
  return `photo.html?id=${encodeURIComponent(photo.id)}`;
}

// "photos/x-800.webp 800w, …" for a <source type="image/webp">; '' when there are no WebP versions
function photoSrcset(photo) {
  return (photo.sizes || []).map(s => `${s.src} ${s.w}w`).join(', ');
}

// Grid shape: the layout chosen in the CMS, or picked from the aspect ratio
function photoLayout(photo) {
  if (photo.layout && photo.layout !== 'auto') return photo.layout;
  const ratio = photo.width / photo.height;
  if (ratio < 0.85) return 'tall';
  if (ratio > 1.9) return 'wide';
  return 'normal';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
