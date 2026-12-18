require('dotenv').config();

const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const { runAutoBackup } = require('./backup');
const supabasePoller = require('./supabase-poller');
const librarySync    = require('./library-sync');
const { runStartupAnalysis } = require('./startup-analyzer');

const app = express();
const PORT = process.env.PORT || 3001;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

// CORS — allow Electron (localhost), local WiFi network, and configured cloud origins
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : [];

// Only this Mac may talk to the backend: the server listens on 127.0.0.1,
// and every request must come from a local page, the MindVault browser
// extension or a configured origin.
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isAllowedOrigin(origin) {
  if (!origin) return true; // Electron main process, MCP server, curl
  if (origin.startsWith('chrome-extension://') || origin.startsWith('moz-extension://')) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && LOCAL_HOSTNAMES.has(u.hostname);
  } catch {
    return false;
  }
}

// Block DNS rebinding: a foreign website pointing its own domain at 127.0.0.1
// arrives with that domain in the Host header.
app.use((req, res, next) => {
  const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (host && !LOCAL_HOSTNAMES.has(host)) return res.status(403).json({ error: 'Forbidden host' });
  next();
});

// Block cross-site requests: CORS only hides responses, it does not stop a
// foreign page from sending a POST. Reject state-changing requests from
// origins that are not ours.
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!isAllowedOrigin(req.headers.origin)) return res.status(403).json({ error: 'Forbidden origin' });
  next();
});

app.use(cors({
  origin: (origin, callback) => callback(null, isAllowedOrigin(origin)),
  credentials: true,
}));
app.use(express.json({ limit: '50mb' }));

// API Routes
app.use('/api', routes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Device info — used by the PWA QR section in Electron
app.get('/api/device-info', (req, res) => {
  const fs   = require('fs');
  const path = require('path');

  // Build a list of candidate paths for user.json, in priority order:
  //   1. DATA_PATH/../user.json  (production: userData/data/../user.json = userData/user.json)
  //   2. MINDVAULT_DEVICE_ID from env (dev mode: Electron sets this directly)
  const candidatePaths = [];
  if (process.env.DATA_PATH) {
    candidatePaths.push(path.join(process.env.DATA_PATH, '..', 'user.json'));
  }
  // Also try reading from the env device ID as last resort (handled in catch)

  let config = null;
  for (const p of candidatePaths) {
    try {
      config = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (config?.deviceId) break;
    } catch (_) {}
  }

  if (config?.deviceId) {
    const TRIAL_DAYS    = 30;
    const trialStarted  = new Date(config.trialStartedAt || Date.now()).getTime();
    const daysUsed      = Math.floor((Date.now() - trialStarted) / (1000 * 60 * 60 * 24));
    const daysRemaining = Math.max(0, TRIAL_DAYS - daysUsed);

    res.json({
      deviceId: config.deviceId,
      email:    config.email,
      trialInfo: {
        isLicensed:    config.isLicensed || false,
        daysRemaining,
        daysUsed,
        trialStartedAt: config.trialStartedAt,
      },
    });
  } else {
    // Fallback: Electron sets MINDVAULT_DEVICE_ID directly via env in dev mode
    const devId = process.env.MINDVAULT_DEVICE_ID || null;
    res.json({
      deviceId:  devId,
      email:     null,
      trialInfo: devId ? { isLicensed: true, daysRemaining: 30, daysUsed: 0 } : null,
    });
  }
});

// Start Express server — loopback only. Phones reach MindVault through the
// share queue on mindvault.ch, never directly over the local network.
app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n🧠 MindVault Backend running on http://127.0.0.1:${PORT}\n`);

  // One-time migration: remove deleted movement tags from custom_preferred_tags
  setImmediate(() => {
    try {
      const { getSetting, setSetting } = require('./database');
      const REMOVED_TAGS = [
        'Static / Locked Off','Handheld','Steadicam','Gimbal','Dolly',
        'Crane / Jib','Drone','Whip Pan','Push In','Pull Out',
        'Tracking (Lateral)','Circular / Orbit','Zoom','Long Take / Oner',
        // Genre tags removed
        'Drama','Thriller','Horror','Sci-Fi','Action','Comedy',
        'Romance','Fantasy','Documentary','Commercial','Music Video','Period',
      ];
      const row = getSetting.get('custom_preferred_tags');
      if (row && row.value) {
        const before = row.value.split(',').map(t => t.trim()).filter(Boolean);
        const after  = before.filter(t => !REMOVED_TAGS.includes(t));
        if (after.length !== before.length) {
          setSetting.run({ key: 'custom_preferred_tags', value: after.join(',') });
          console.log(`[Migration] Removed ${before.length - after.length} tags from preferred tags (${after.length} remaining)`);
        }
      }
    } catch (e) {
      console.warn('[Migration] preferred-tags cleanup skipped:', e.message);
    }
  });

  // Auto-backup on startup (non-blocking)
  setImmediate(() => runAutoBackup());

  // Auto-analyze any links that arrived while the app was offline
  // Runs in background after a short delay so the app is fully ready first
  setTimeout(() => runStartupAnalysis(), 5000);

  // Start Supabase share-queue poller (only if env vars are set)
  supabasePoller.init();

  // Sync library snapshot to Supabase on startup
  librarySync.init();

  // Keep yt-dlp current: self-update 30s after startup + every 24h.
  // Platform extractors (Vimeo, Instagram, TikTok) break regularly when sites
  // change their APIs — without this, every breakage needs a full app release.
  require('./downloader').startYtdlpAutoUpdate();
});

// Global error handlers — prevent crashes from unhandled errors in async routes
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️  Unhandled Promise Rejection:', reason);
  // Do NOT exit — keep server running
});

process.on('uncaughtException', (err) => {
  console.error('⚠️  Uncaught Exception:', err.message, err.stack);
  // Do NOT exit — keep server running
});
