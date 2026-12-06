const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// In production (Electron), DATA_PATH is set to app.getPath('userData')/data
// In development, also use ~/Library/Application Support/MindVault/data/
// so that dev and production share the same DB per user (no cross-user conflicts)
const os = require('os');
const DEV_DATA_ROOT = path.join(
  os.homedir(), 'Library', 'Application Support', 'mindvault', 'data'
);
const DATA_ROOT = process.env.DATA_PATH || DEV_DATA_ROOT;
const DB_PATH = path.join(DATA_ROOT, 'mindvault.db');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent access
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL UNIQUE,
    source TEXT DEFAULT 'web',
    title TEXT,
    description TEXT,
    thumbnail_url TEXT,
    tags TEXT DEFAULT '[]',
    note TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// Migration: add columns if they don't exist (safe for existing DBs)
const columns = db.prepare("PRAGMA table_info(links)").all().map(c => c.name);
if (!columns.includes('note')) {
  db.exec('ALTER TABLE links ADD COLUMN note TEXT');
}
if (!columns.includes('thumbnail_url') && !columns.includes('image_url')) {
  db.exec('ALTER TABLE links ADD COLUMN thumbnail_url TEXT');
}
if (columns.includes('image_url') && !columns.includes('thumbnail_url')) {
  db.exec('ALTER TABLE links RENAME COLUMN image_url TO thumbnail_url');
}
if (!columns.includes('local_thumbnail')) {
  db.exec('ALTER TABLE links ADD COLUMN local_thumbnail TEXT');
}
if (!columns.includes('media_path')) {
  db.exec('ALTER TABLE links ADD COLUMN media_path TEXT');
}
if (!columns.includes('media_type')) {
  db.exec('ALTER TABLE links ADD COLUMN media_type TEXT');
}
if (!columns.includes('file_path')) {
  db.exec('ALTER TABLE links ADD COLUMN file_path TEXT');
}
if (!columns.includes('author_url')) {
  db.exec('ALTER TABLE links ADD COLUMN author_url TEXT');
}
if (!columns.includes('media_saved')) {
  db.exec('ALTER TABLE links ADD COLUMN media_saved INTEGER DEFAULT 0');
}
if (!columns.includes('sort_position')) {
  db.exec('ALTER TABLE links ADD COLUMN sort_position INTEGER');
  // Initialize existing links: sort_position based on created_at DESC
  db.exec(`
    UPDATE links SET sort_position = (
      SELECT COUNT(*) FROM links AS l2 WHERE l2.created_at > links.created_at
    )
  `);
}
if (!columns.includes('space')) {
  db.exec("ALTER TABLE links ADD COLUMN space TEXT DEFAULT 'eye'");
  db.exec("UPDATE links SET space = 'eye' WHERE space IS NULL");
}
if (!columns.includes('embedding')) {
  db.exec('ALTER TABLE links ADD COLUMN embedding BLOB');
}
if (!columns.includes('transcript')) {
  db.exec('ALTER TABLE links ADD COLUMN transcript TEXT');
}
if (!columns.includes('scene_analysis')) {
  // Deep scene descriptions with timestamps, written by Claude via the MCP
  // server (frame-by-frame analysis). Searchable alongside transcript.
  db.exec('ALTER TABLE links ADD COLUMN scene_analysis TEXT');
}

// Cleanup: remove "Watch..." notes that were accidentally saved from Vimeo link previews
db.exec(`UPDATE links SET note = NULL WHERE source = 'vimeo' AND note LIKE 'Watch%'`);

// Enable foreign keys
db.pragma('foreign_keys = ON');

// Collections tables
db.exec(`
  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS collection_links (
    collection_id INTEGER NOT NULL,
    link_id INTEGER NOT NULL,
    added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (collection_id, link_id),
    FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
    FOREIGN KEY (link_id) REFERENCES links(id) ON DELETE CASCADE
  )
`);

// Migration: add sort_position to collection_links
const clColumns = db.prepare("PRAGMA table_info(collection_links)").all().map(c => c.name);
if (!clColumns.includes('sort_position')) {
  db.exec('ALTER TABLE collection_links ADD COLUMN sort_position INTEGER DEFAULT 0');
}

// Migration: add sort_position to collections
const colColumns = db.prepare("PRAGMA table_info(collections)").all().map(c => c.name);
if (!colColumns.includes('sort_position')) {
  db.exec('ALTER TABLE collections ADD COLUMN sort_position INTEGER DEFAULT 0');
  // Initialize existing collections: sort based on created_at
  db.exec(`
    UPDATE collections SET sort_position = (
      SELECT COUNT(*) FROM collections c2 WHERE c2.created_at <= collections.created_at
    )
  `);
}

// Settings table (key-value store for app config)
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  )
`);

// Deleted URLs blocklist — prevents re-import from Supabase share queue after local deletion
db.exec(`
  CREATE TABLE IF NOT EXISTS deleted_urls (
    url TEXT PRIMARY KEY,
    deleted_at INTEGER DEFAULT (strftime('%s', 'now'))
  )
`);

const addDeletedUrl  = db.prepare('INSERT OR IGNORE INTO deleted_urls (url) VALUES (?)');
const isDeletedUrl   = db.prepare('SELECT 1 FROM deleted_urls WHERE url = ?');

// ── Tag vocabulary (Phase 2 of semantic search plan) ─────────────────────────
// Curated tags with German main tag + English synonyms, grouped by category.
// update_tags (MCP) validates against this; unknown tags are reported back
// instead of silently created.
db.exec(`
  CREATE TABLE IF NOT EXISTS tag_vocab (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    main_tag TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    synonyms TEXT DEFAULT '[]'
  )
`);

// Seed once (only when empty) — from the Bauplan vocabulary 12.11.2026
if (db.prepare('SELECT COUNT(*) AS c FROM tag_vocab').get().c === 0) {
  const seed = [
    // [main_tag, category, [synonyms]]
    ['Gegenlicht', 'licht', ['backlight']], ['hartes Licht', 'licht', ['hard light']],
    ['weiches Licht', 'licht', ['soft light']], ['Low-Key', 'licht', []], ['High-Key', 'licht', []],
    ['Practicals', 'licht', []], ['Fensterlicht', 'licht', ['window light']],
    ['Toplicht', 'licht', ['top light']], ['Silhouette', 'licht', []], ['Haze', 'licht', ['nebel', 'fog']],
    ['warm', 'farbe', []], ['kühl', 'farbe', ['cool']], ['entsättigt', 'farbe', ['desaturated']],
    ['Pastell', 'farbe', ['pastel']], ['monochrom', 'farbe', ['monochrome']],
    ['Schwarzweiss', 'farbe', ['black-and-white']], ['Teal-Orange', 'farbe', ['teal & orange']],
    ['Rot-Akzent', 'farbe', ['red accent']],
    ['Handkamera', 'kamera', ['handheld']], ['Gimbal', 'kamera', []], ['Steadicam', 'kamera', []],
    ['Drohne', 'kamera', ['drone']], ['statisch', 'kamera', ['static', 'locked off']],
    ['Macro', 'kamera', []], ['Tele', 'kamera', ['telephoto']], ['Weitwinkel', 'kamera', ['wide-angle']],
    ['Untersicht', 'kamera', ['low-angle']], ['Aufsicht', 'kamera', ['high-angle']],
    ['Top-Shot', 'kamera', ['overhead']], ['Symmetrie', 'kamera', ['symmetry']],
    ['Rahmen im Rahmen', 'kamera', ['frame in frame']], ['Schärfeverlagerung', 'kamera', ['rack focus']],
    ['16:9', 'format', []], ['4:3', 'format', []], ['2.39:1', 'format', ['scope']],
    ['Hochformat', 'format', ['vertical']], ['16mm', 'format', []], ['35mm', 'format', []],
    ['Korn', 'format', ['grain']], ['Archiv', 'format', ['archive']],
    ['innen', 'ort', ['interior']], ['aussen', 'ort', ['exterior']], ['Studio', 'ort', []],
    ['Natur', 'ort', ['nature']], ['Stadt', 'ort', ['city', 'urban']], ['Werkstatt', 'ort', ['workshop']],
    ['Küche', 'ort', ['kitchen']], ['Tag', 'ort', ['day']], ['Nacht', 'ort', ['night']],
    ['Golden Hour', 'ort', []], ['Blaue Stunde', 'ort', ['blue hour']],
    ['Werbung', 'gattung', ['commercial']], ['Musikvideo', 'gattung', ['music video']],
    ['Doku', 'gattung', ['documentary']], ['Branded Content', 'gattung', []],
    ['Tanz', 'gattung', ['dance']], ['Kurzfilm', 'gattung', ['short film']],
    ['Produktfilm', 'gattung', ['product film']], ['Tutorial', 'gattung', []],
    ['Auto', 'inhalt', ['car', 'automotive']], ['Uhren', 'inhalt', ['watches']],
    ['Food', 'inhalt', []], ['Mode', 'inhalt', ['fashion']], ['Luxus', 'inhalt', ['luxury']],
    ['Sport', 'inhalt', []], ['Handwerk', 'inhalt', ['craft', 'craftsmanship']],
    ['Familie', 'inhalt', ['family']], ['Kinder', 'inhalt', ['children', 'kids']],
    ['Reisen', 'inhalt', ['travel']],
    ['melancholisch', 'stimmung', ['melancholic']], ['verspielt', 'stimmung', ['playful']],
    ['episch', 'stimmung', ['epic']], ['ruhig', 'stimmung', ['calm', 'quiet']],
    ['unheimlich', 'stimmung', ['eerie']], ['warmherzig', 'stimmung', ['heartwarming']],
    ['nostalgisch', 'stimmung', ['nostalgic']], ['energiegeladen', 'stimmung', ['energetic']],
  ];
  const ins = db.prepare('INSERT OR IGNORE INTO tag_vocab (main_tag, category, synonyms) VALUES (?, ?, ?)');
  const seedAll = db.transaction(() => {
    for (const [tag, cat, syn] of seed) ins.run(tag, cat, JSON.stringify(syn));
  });
  seedAll();
  console.log(`[DB] tag_vocab seeded with ${seed.length} tags`);
}

// ── FTS5 full-text index over links (Phase 2) ────────────────────────────────
// Replaces the word-by-word LIKE search with ranked full-text search (bm25).
// Kept in sync via triggers; rebuilt on startup when out of sync.
try {
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS links_fts USING fts5(
      title, description, tags, note, transcript, scene_analysis,
      content='links', content_rowid='id'
    );
    CREATE TRIGGER IF NOT EXISTS links_fts_ai AFTER INSERT ON links BEGIN
      INSERT INTO links_fts(rowid, title, description, tags, note, transcript, scene_analysis)
      VALUES (new.id, new.title, new.description, new.tags, new.note, new.transcript, new.scene_analysis);
    END;
    CREATE TRIGGER IF NOT EXISTS links_fts_ad AFTER DELETE ON links BEGIN
      INSERT INTO links_fts(links_fts, rowid, title, description, tags, note, transcript, scene_analysis)
      VALUES ('delete', old.id, old.title, old.description, old.tags, old.note, old.transcript, old.scene_analysis);
    END;
    CREATE TRIGGER IF NOT EXISTS links_fts_au AFTER UPDATE ON links BEGIN
      INSERT INTO links_fts(links_fts, rowid, title, description, tags, note, transcript, scene_analysis)
      VALUES ('delete', old.id, old.title, old.description, old.tags, old.note, old.transcript, old.scene_analysis);
      INSERT INTO links_fts(rowid, title, description, tags, note, transcript, scene_analysis)
      VALUES (new.id, new.title, new.description, new.tags, new.note, new.transcript, new.scene_analysis);
    END;
  `);
  const ftsCount   = db.prepare('SELECT COUNT(*) AS c FROM links_fts').get().c;
  const linksCount = db.prepare('SELECT COUNT(*) AS c FROM links').get().c;
  if (ftsCount !== linksCount) {
    db.exec(`INSERT INTO links_fts(links_fts) VALUES('rebuild')`);
    console.log(`[DB] links_fts rebuilt (${linksCount} links)`);
  }
} catch (e) {
  // FTS5 unavailable in this SQLite build — search falls back to LIKE
  console.warn('[DB] FTS5 init failed, search uses LIKE fallback:', e.message);
}

const getSetting = db.prepare('SELECT value FROM settings WHERE key = ?');
const setSetting = db.prepare(`
  INSERT INTO settings (key, value) VALUES (@key, @value)
  ON CONFLICT(key) DO UPDATE SET value = @value
`);
const getAllSettings = db.prepare('SELECT key, value FROM settings');

// Prepared statements
const insertLink = db.prepare(`
  INSERT INTO links (url, source, title, description, thumbnail_url, tags, note, space)
  VALUES (@url, @source, @title, @description, @thumbnail_url, @tags, @note, COALESCE(@space, 'eye'))
  ON CONFLICT(url) DO UPDATE SET
    title = COALESCE(@title, links.title),
    description = COALESCE(@description, links.description),
    thumbnail_url = COALESCE(@thumbnail_url, links.thumbnail_url),
    tags = CASE WHEN @tags != '[]' THEN @tags ELSE links.tags END,
    note = COALESCE(@note, links.note),
    updated_at = CURRENT_TIMESTAMP
`);

const getAllLinks = db.prepare('SELECT * FROM links ORDER BY created_at DESC');

// Like getAllLinks but WITHOUT the embedding BLOB — library-sync runs after
// every link change and never needs the vectors; skipping them avoids pulling
// megabytes of binary data per sync.
const getAllLinksForSync = db.prepare(`
  SELECT id, url, title, description, thumbnail_url, local_thumbnail, tags,
         source, space, created_at
  FROM links ORDER BY created_at DESC
`);

const getLinksPaginated = db.prepare(
  'SELECT * FROM links ORDER BY created_at DESC LIMIT @limit OFFSET @offset'
);

const getLinkById = db.prepare('SELECT * FROM links WHERE id = @id');

const updateLink = db.prepare(`
  UPDATE links SET
    title = COALESCE(@title, title),
    description = COALESCE(@description, description),
    thumbnail_url = COALESCE(@thumbnail_url, thumbnail_url),
    tags = CASE WHEN @tags IS NOT NULL THEN @tags ELSE tags END,
    note = CASE WHEN @note IS NOT NULL THEN @note ELSE note END,
    updated_at = CURRENT_TIMESTAMP
  WHERE id = @id
`);

const deleteLink = db.prepare('DELETE FROM links WHERE id = @id');

const searchLinks = db.prepare(`
  SELECT * FROM links
  WHERE url LIKE @query
    OR title LIKE @query
    OR description LIKE @query
    OR tags LIKE @query
    OR note LIKE @query
    OR transcript LIKE @query
    OR scene_analysis LIKE @query
  ORDER BY created_at DESC
`);

const filterBySource = db.prepare(
  'SELECT * FROM links WHERE source = @source ORDER BY created_at DESC'
);

const countLinks = db.prepare('SELECT COUNT(*) as total FROM links');

// ── Collection Prepared Statements ──

const createCollection = db.prepare(`
  INSERT INTO collections (name, description)
  VALUES (@name, @description)
`);

const updateCollection = db.prepare(`
  UPDATE collections SET
    name = COALESCE(@name, name),
    description = COALESCE(@description, description),
    updated_at = CURRENT_TIMESTAMP
  WHERE id = @id
`);

const deleteCollection = db.prepare('DELETE FROM collections WHERE id = @id');

const getCollectionById = db.prepare(`
  SELECT c.*, COUNT(cl.link_id) as link_count
  FROM collections c
  LEFT JOIN collection_links cl ON c.id = cl.collection_id
  WHERE c.id = @id
  GROUP BY c.id
`);

const getAllCollections = db.prepare(`
  SELECT c.*, COUNT(cl.link_id) as link_count
  FROM collections c
  LEFT JOIN collection_links cl ON c.id = cl.collection_id
  GROUP BY c.id
  ORDER BY c.sort_position ASC, c.created_at ASC
`);

const addLinkToCollection = db.prepare(`
  INSERT OR IGNORE INTO collection_links (collection_id, link_id)
  VALUES (@collection_id, @link_id)
`);

const removeLinkFromCollection = db.prepare(`
  DELETE FROM collection_links
  WHERE collection_id = @collection_id AND link_id = @link_id
`);

const getCollectionLinks = db.prepare(`
  SELECT l.* FROM links l
  INNER JOIN collection_links cl ON l.id = cl.link_id
  WHERE cl.collection_id = @collection_id
  ORDER BY cl.added_at DESC
`);

const getCollectionThumbnails = db.prepare(`
  SELECT l.local_thumbnail, l.thumbnail_url FROM links l
  INNER JOIN collection_links cl ON l.id = cl.link_id
  WHERE cl.collection_id = @collection_id
    AND (l.local_thumbnail IS NOT NULL OR l.thumbnail_url IS NOT NULL)
  ORDER BY cl.added_at ASC
  LIMIT 4
`);

const getCollectionsForLink = db.prepare(`
  SELECT c.id, c.name FROM collections c
  INNER JOIN collection_links cl ON c.id = cl.collection_id
  WHERE cl.link_id = @link_id
  ORDER BY c.name ASC
`);

const filterByCollection = db.prepare(`
  SELECT l.* FROM links l
  INNER JOIN collection_links cl ON l.id = cl.link_id
  WHERE cl.collection_id = @collection_id
  ORDER BY cl.sort_position ASC, cl.added_at DESC
`);

// Bulk add links to collection (transaction)
const bulkAddLinksToCollection = db.transaction((collectionId, linkIds) => {
  for (const linkId of linkIds) {
    addLinkToCollection.run({ collection_id: collectionId, link_id: linkId });
  }
});

module.exports = {
  db,
  getSetting,
  setSetting,
  getAllSettings,
  addDeletedUrl,
  isDeletedUrl,
  insertLink,
  getAllLinks,
  getAllLinksForSync,
  getLinksPaginated,
  getLinkById,
  updateLink,
  deleteLink,
  searchLinks,
  filterBySource,
  countLinks,
  // Collections
  createCollection,
  updateCollection,
  deleteCollection,
  getCollectionById,
  getAllCollections,
  addLinkToCollection,
  removeLinkFromCollection,
  getCollectionLinks,
  getCollectionThumbnails,
  getCollectionsForLink,
  filterByCollection,
  bulkAddLinksToCollection,
};
