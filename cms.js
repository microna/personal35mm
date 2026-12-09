#!/usr/bin/env node
// Local photo CMS — no dependencies.
//   node cms.js        → open http://localhost:3000/admin/
// Adds, edits, reorders and deletes photos in photos.json, storing images in photos/.
// Runs on this machine only; publish changes with git commit + push (Netlify redeploys).

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, 'photos.json');
const PHOTOS_DIR = path.join(ROOT, 'photos');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';
const MAX_BODY = 100 * 1024 * 1024; // originals arrive base64-encoded

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
};

const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TEXT_FIELDS = { title: 120, description: 400, camera: 80, film: 80, location: 80, alt: 300 };
const LAYOUTS = ['auto', 'normal', 'tall', 'wide'];

// ── Data ──────────────────────────────────────────────
async function readPhotos() {
  try {
    return JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

// Write to a temp file and rename, so a crash never leaves half a photos.json
async function writePhotos(photos) {
  const tmp = `${DATA_FILE}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(photos, null, 2) + '\n');
  await fs.rename(tmp, DATA_FILE);
}

function slugify(text) {
  return String(text)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'photo';
}

function uniqueId(title, photos) {
  const base = slugify(title);
  const taken = new Set(['order', ...photos.map(p => p.id)]); // "order" is the reorder endpoint
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

function cleanMeta(input) {
  const meta = {};
  for (const [field, max] of Object.entries(TEXT_FIELDS)) {
    if (input[field] !== undefined) meta[field] = String(input[field]).trim().slice(0, max);
  }
  if (input.layout !== undefined) meta.layout = LAYOUTS.includes(input.layout) ? input.layout : 'auto';
  return meta;
}

function decodeDataUrl(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!match) throw httpError(400, 'Images must be JPEG, PNG or WebP.');
  return { type: match[1], buffer: Buffer.from(match[2], 'base64') };
}

// Only ever delete files we created inside photos/ — never the original site images
async function removeOwnedFile(relPath) {
  const abs = path.resolve(ROOT, relPath);
  if (!abs.startsWith(PHOTOS_DIR + path.sep)) return;
  await fs.rm(abs, { force: true });
}

// ── API ───────────────────────────────────────────────
async function createPhoto(body) {
  const photos = await readPhotos();
  const meta = cleanMeta(body);
  if (!meta.title) throw httpError(400, 'Title is required.');

  const width = Math.round(Number(body.width));
  const height = Math.round(Number(body.height));
  if (!(width > 0 && height > 0)) throw httpError(400, 'Missing image size.');

  const id = uniqueId(meta.title, photos);
  const original = decodeDataUrl(body.original);
  await fs.mkdir(PHOTOS_DIR, { recursive: true });

  const src = `photos/${id}.${IMAGE_EXT[original.type]}`;
  await fs.writeFile(path.join(ROOT, src), original.buffer);

  const sizes = [];
  for (const variant of Array.isArray(body.variants) ? body.variants : []) {
    const w = Math.round(Number(variant.w));
    const { type, buffer } = decodeDataUrl(variant.dataUrl);
    if (!(w > 0) || type !== 'image/webp') continue;
    const file = `photos/${id}-${w}.webp`;
    await fs.writeFile(path.join(ROOT, file), buffer);
    sizes.push({ w, src: file });
  }
  sizes.sort((a, b) => a.w - b.w);

  const photo = {
    id,
    title: meta.title,
    description: meta.description || '',
    camera: meta.camera || '',
    film: meta.film || '',
    location: meta.location || '',
    alt: meta.alt || meta.title,
    layout: meta.layout || 'auto',
    src,
    width,
    height,
    sizes,
    added: new Date().toLocaleDateString('en-CA'), // local YYYY-MM-DD
  };

  // Newest first — the gallery shows photos in this order
  photos.unshift(photo);
  await writePhotos(photos);
  return photo;
}

async function updatePhoto(id, body) {
  const photos = await readPhotos();
  const photo = photos.find(p => p.id === id);
  if (!photo) throw httpError(404, 'Photo not found.');
  const meta = cleanMeta(body);
  if (meta.title === '') throw httpError(400, 'Title is required.');
  Object.assign(photo, meta);
  if (!photo.alt) photo.alt = photo.title;
  await writePhotos(photos);
  return photo;
}

async function deletePhoto(id) {
  const photos = await readPhotos();
  const photo = photos.find(p => p.id === id);
  if (!photo) throw httpError(404, 'Photo not found.');
  const remaining = photos.filter(p => p !== photo);
  await writePhotos(remaining);

  // Keep files another entry still uses (e.g. the starter placeholders share images)
  const stillUsed = new Set(remaining.flatMap(p => [p.src, ...(p.sizes || []).map(s => s.src)]));
  for (const file of [photo.src, ...(photo.sizes || []).map(s => s.src)]) {
    if (!stillUsed.has(file)) await removeOwnedFile(file);
  }
  return { deleted: id };
}

async function reorderPhotos(body) {
  const photos = await readPhotos();
  const ids = Array.isArray(body.ids) ? body.ids : [];
  const byId = new Map(photos.map(p => [p.id, p]));
  if (ids.length !== photos.length || !ids.every(id => byId.has(id)) || new Set(ids).size !== ids.length) {
    throw httpError(409, 'The photo list changed — reload the admin page.');
  }
  const ordered = ids.map(id => byId.get(id));
  await writePhotos(ordered);
  return ordered;
}

// ── HTTP plumbing ─────────────────────────────────────
function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(httpError(413, 'Upload too large.'));
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(httpError(400, 'Invalid JSON.'));
      }
    });
    req.on('error', reject);
  });
}

// Refuse requests from other websites and DNS-rebinding tricks while the CMS is running
function isTrusted(req) {
  const allowed = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  if (!allowed.includes(req.headers.host)) return false;
  const origin = req.headers.origin;
  if (origin && !allowed.some(h => origin === `http://${h}`)) return false;
  if (req.method !== 'GET' && !String(req.headers['content-type'] || '').startsWith('application/json')) return false;
  return true;
}

async function handleApi(req, res, url) {
  if (!isTrusted(req)) return send(res, 403, { error: 'Forbidden.' });

  const match = /^\/api\/photos(?:\/([a-z0-9-]+))?$/.exec(url.pathname);
  const isOrder = url.pathname === '/api/photos/order';

  if (isOrder && req.method === 'PUT') return send(res, 200, await reorderPhotos(await readJson(req)));
  if (!match) return send(res, 404, { error: 'Not found.' });

  const id = match[1];
  if (!id && req.method === 'GET') return send(res, 200, await readPhotos());
  if (!id && req.method === 'POST') return send(res, 201, await createPhoto(await readJson(req)));
  if (id && req.method === 'PUT') return send(res, 200, await updatePhoto(id, await readJson(req)));
  if (id && req.method === 'DELETE') return send(res, 200, await deletePhoto(id));
  return send(res, 405, { error: 'Method not allowed.' });
}

async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const abs = path.resolve(ROOT, '.' + rel);

  // Stay inside the project and skip dotfiles (.git, .claude, …)
  const inside = abs === ROOT || abs.startsWith(ROOT + path.sep);
  if (!inside || path.relative(ROOT, abs).split(path.sep).some(part => part.startsWith('.'))) {
    res.writeHead(404).end('Not found');
    return;
  }

  try {
    const data = await fs.readFile(abs);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/admin') {
      res.writeHead(302, { Location: '/admin/' }).end();
    } else if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await serveStatic(req, res, url);
    }
  } catch (err) {
    if (!err.status) console.error(err);
    if (!res.headersSent) send(res, err.status || 500, { error: err.status ? err.message : 'Server error — see the terminal.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Photo CMS → http://localhost:${PORT}/admin/`);
  console.log(`Site preview → http://localhost:${PORT}/gallery.html`);
  console.log('Press Ctrl+C to stop.');
});
