// Lighttable import: send MindVault entries (or exported GIFs/clips/stills)
// to a Lighttable board, deck or the inbox.
// Spec: handover-mindvault.md (19.11.2026). All calls go out from the backend;
// the import key never reaches the frontend (GET /settings masks it).

const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const fs = require('fs');
const { db, getSetting, setSetting, getLinkById } = require('./database');
const { GIF_DIR, CLIP_DIR, SCREENSHOT_DIR } = require('./gif-creator');

const DEFAULT_URL = 'https://lighttable.studio';
const MAX_BYTES = 95 * 1024 * 1024;

db.exec(`
  CREATE TABLE IF NOT EXISTS lighttable_sends (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    link_id INTEGER,
    target_type TEXT,
    target_id TEXT,
    target_title TEXT,
    card_url TEXT,
    sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);
db.exec('CREATE INDEX IF NOT EXISTS idx_lighttable_sends_link ON lighttable_sends(link_id)');

const insertSend = db.prepare(`
  INSERT INTO lighttable_sends (link_id, target_type, target_id, target_title, card_url)
  VALUES (@link_id, @target_type, @target_id, @target_title, @card_url)
`);

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
  '.gif': 'image/gif', '.heic': 'image/heic',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/x-m4v', '.webm': 'video/webm',
};

function config() {
  const url = (getSetting.get('lighttable_url')?.value || DEFAULT_URL).trim().replace(/\/+$/, '');
  const key = (getSetting.get('lighttable_import_key')?.value || '').trim();
  return { base: `${url}/api/import`, key };
}

class LighttableError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function errorMessage(status, body) {
  if (status === 401) return 'Import key missing, wrong or revoked. Check Lighttable settings.';
  if (status === 404) return 'Target no longer exists or is not writable. Reload targets.';
  if (status === 413) return 'File too large for Lighttable (max 95 MB).';
  if (status === 429) return 'Too many requests. Try again in a moment.';
  return body?.error || `Lighttable error (${status})`;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// One request with a single retry on 429 (limit: 120/min).
async function ltFetch(pathAndQuery, opts = {}, makeBody) {
  const { base, key } = config();
  if (!key) throw new LighttableError(401, 'No Lighttable import key set.');
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await fetch(`${base}${pathAndQuery}`, {
        ...opts,
        body: makeBody ? makeBody() : opts.body,
        headers: { ...(opts.headers || {}), Authorization: `Bearer ${key}` },
        timeout: 120000,
      });
    } catch (err) {
      throw new LighttableError(0, `Lighttable not reachable: ${err.message}`);
    }
    let body = null;
    try { body = await res.json(); } catch { /* non-JSON */ }
    if (res.status === 429 && attempt === 0) {
      const wait = Math.min(parseInt(res.headers.get('retry-after') || '2', 10) * 1000 || 2000, 10000);
      await sleep(wait);
      continue;
    }
    if (!res.ok || body?.ok === false) throw new LighttableError(res.status, errorMessage(res.status, body));
    return body;
  }
}

function targetParams(target, newSlide) {
  const p = {};
  if (target?.type === 'board') p.board_id = target.id;
  if (target?.type === 'deck') {
    p.deck_id = target.id;
    if (newSlide === false) p.slide = '0';
  }
  return p;
}

async function sendFile(absPath, meta, target, newSlide) {
  const stat = fs.statSync(absPath);
  if (stat.size > MAX_BYTES) {
    throw new LighttableError(413, `File too large for Lighttable (${(stat.size / 1048576).toFixed(0)} MB, max 95 MB).`);
  }
  const ext = path.extname(absPath).toLowerCase();
  const contentType = CONTENT_TYPES[ext] || 'application/octet-stream';
  const params = new URLSearchParams({ ...targetParams(target, newSlide), name: path.basename(absPath) });
  if (meta.title) params.set('title', meta.title.slice(0, 300));
  if (meta.source) params.set('source', meta.source);
  if (meta.note) params.set('note', meta.note.slice(0, 4000));
  return ltFetch(`/file?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': contentType, 'Content-Length': String(stat.size) },
  }, () => fs.createReadStream(absPath));
}

async function sendUrl(meta, target, newSlide) {
  const body = { url: meta.url, ...targetParams(target, newSlide) };
  if (meta.title) body.title = meta.title.slice(0, 300);
  if (meta.source) body.source = meta.source;
  if (meta.note) body.note = meta.note.slice(0, 4000);
  return ltFetch('/url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function rememberTarget(target, newSlide) {
  setSetting.run({ key: 'lighttable_last_target', value: JSON.stringify({ target: target || null, newSlide: newSlide !== false }) });
}

function recordSend(linkId, target, result) {
  if (!linkId) return;
  insertSend.run({
    link_id: linkId,
    target_type: target?.type || 'inbox',
    target_id: target?.id || null,
    target_title: target?.title || 'Inbox',
    card_url: result?.url || null,
  });
}

function sendsFor(ids) {
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  return db.prepare(`
    SELECT link_id, target_type, target_id, target_title, card_url, sent_at
    FROM lighttable_sends WHERE link_id IN (${ph}) ORDER BY sent_at DESC
  `).all(...ids);
}

module.exports = function createLighttableRouter({ resolveVideoPath }) {
  const router = express.Router();

  router.get('/lighttable/config', (req, res) => {
    const { key } = config();
    let last = null;
    try { last = JSON.parse(getSetting.get('lighttable_last_target')?.value || 'null'); } catch { /* ignore */ }
    res.json({
      url: getSetting.get('lighttable_url')?.value || DEFAULT_URL,
      configured: !!key,
      last,
    });
  });

  router.get('/lighttable/targets', async (req, res) => {
    try {
      const data = await ltFetch('/targets', { method: 'GET' });
      res.json({ inbox: data?.inbox !== false, targets: Array.isArray(data?.targets) ? data.targets : [] });
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message, status: err.status || 500 });
    }
  });

  // Previous sends for the given link ids (?ids=1,2,3)
  router.get('/lighttable/sent', (req, res) => {
    const ids = String(req.query.ids || '').split(',').map(n => parseInt(n, 10)).filter(Boolean).slice(0, 500);
    res.json(sendsFor(ids));
  });

  // Send entries. Body: { link_ids: [..], target: {type,id,title}|null, new_slide }
  router.post('/lighttable/send', async (req, res) => {
    const { link_ids = [], target = null, new_slide = true } = req.body || {};
    const ids = (Array.isArray(link_ids) ? link_ids : []).map(n => parseInt(n, 10)).filter(Boolean);
    if (!ids.length) return res.status(400).json({ error: 'No entries selected' });
    rememberTarget(target, new_slide);

    const results = [];
    for (const id of ids) {
      const link = getLinkById.get({ id });
      if (!link) { results.push({ id, ok: false, error: 'Entry not found' }); continue; }
      // Only the original link travels along; no title, tags or note in the caption
      const meta = { source: link.url, url: link.url };
      try {
        const filePath = resolveVideoPath(link);
        const result = filePath && fs.existsSync(filePath)
          ? await sendFile(filePath, meta, target, new_slide)
          : await sendUrl(meta, target, new_slide);
        recordSend(id, target, result);
        results.push({ id, ok: true, url: result?.url || null });
      } catch (err) {
        results.push({ id, ok: false, error: err.message, status: err.status });
        // Key or target problems affect every entry: stop instead of failing N times
        if (err.status === 401 || err.status === 404 || err.status === 0) break;
      }
    }
    const sent = results.filter(r => r.ok).length;
    res.json({ sent, failed: results.length - sent, skipped: ids.length - results.length, results });
  });

  // Send an export (GIF, clip, still). Body: { kind: 'gifs'|'clips'|'screenshots', filename, link_id, target, new_slide }
  router.post('/lighttable/send-export', async (req, res) => {
    const { kind, filename, link_id, target = null, new_slide = true } = req.body || {};
    const dirs = { gifs: GIF_DIR, clips: CLIP_DIR, screenshots: SCREENSHOT_DIR };
    if (!dirs[kind] || !filename) return res.status(400).json({ error: 'Invalid export' });
    const absPath = path.join(dirs[kind], path.basename(filename));
    if (!fs.existsSync(absPath)) return res.status(404).json({ error: 'Export file not found' });
    rememberTarget(target, new_slide);

    const link = link_id ? getLinkById.get({ id: parseInt(link_id, 10) }) : null;
    const meta = { source: link?.url || '' };
    try {
      const result = await sendFile(absPath, meta, target, new_slide);
      recordSend(link?.id, target, result);
      res.json({ ok: true, url: result?.url || null });
    } catch (err) {
      res.status(err.status || 500).json({ ok: false, error: err.message, status: err.status || 500 });
    }
  });

  return router;
};
