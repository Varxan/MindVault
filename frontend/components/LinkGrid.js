'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import LinkCard from './LinkCard';
import SourceFilter from './SourceFilter';
import CollectionFilter from './CollectionFilter';
import AddLink from './AddLink';
import CollectionForm from './CollectionForm';
import PreviewModal from './PreviewModal';
import SettingsPanel from './SettingsPanel';
import MobileQRSection from './MobileQRSection';
import OnboardingModal from './OnboardingModal';
import LighttableSendModal from './LighttableSendModal';
import LighttableSettings from './LighttableSettings';
import Fuse from 'fuse.js';
import { fetchLinks, fetchSources, fetchCollections, deleteLink, addLinksToCollection } from '../lib/api';
import { getApiBase } from '../lib/config';


export default function LinkGrid() {
  const router = useRouter();
  const [links, setLinks] = useState([]);
  const [total, setTotal] = useState(0);
  const [sources, setSources] = useState([]);
  const [collections, setCollections] = useState([]);
  const [search, setSearch] = useState('');
  const [activeSource, setActiveSource] = useState(null);
  const [activeCollection, setActiveCollection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const allMindLinksRef = useRef([]);  // full unfiltered Mind links for Fuse
  const loadGenRef = useRef(0);        // generation counter — discard stale async results
  const spaceCacheRef = useRef({ eye: null, mind: null }); // instant cache per space


  // Bulk selection
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedLinks, setSelectedLinks] = useState(new Set());
  const [showBulkCollectionPicker, setShowBulkCollectionPicker] = useState(false);

  // Preview modal (for list view)
  const [previewLink, setPreviewLink] = useState(null);

  // New collection form
  const [showCollectionForm, setShowCollectionForm] = useState(false);

  // Settings menu
  const [collectionsDropdownOpen, setCollectionsDropdownOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsActioned, setSettingsActioned] = useState(false);
  const [settingsPage, setSettingsPage] = useState('main'); // 'main' | 'tokens' | 'downloads' | 'backup' | 'tagging'
  const [settingsStatus, setSettingsStatus] = useState({});
  const [telegramToken, setTelegramToken] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseKey, setLicenseKey] = useState('');
  const [licenseStatus, setLicenseStatus] = useState(null); // null | 'activating' | 'ok' | 'error'
  const [updateInfo, setUpdateInfo] = useState(null); // { version, url, name } | null

  // Search focus tracking — needed to temporarily disable drag region
  const [searchFocused, setSearchFocused] = useState(false);

  // New SettingsPanel state
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);

  // Send to Lighttable: array of link ids, or null
  const [lighttableSend, setLighttableSend] = useState(null);
  const openLighttableSettings = () => { loadSettings(); setSettingsPage('lighttable'); setSettingsActioned(false); setSettingsOpen(true); };

  // Eye // Mind space filter
  const [activeSpace, setActiveSpace] = useState('eye'); // default to Eye on start

  // Right-click context menu (global — outside card stacking contexts)
  const [cardContextMenu, setCardContextMenu] = useState(null); // { x, y, link } | null
  const [transcriptModal, setTranscriptModal] = useState(null); // link | null
  const [analyzingIds, setAnalyzingIds] = useState(new Set()); // IDs currently being re-analysed

  const handleCardContextMenu = (e, link) => {
    setCardContextMenu({ x: e.clientX, y: e.clientY, link });
  };

  const handleMoveSpace = async (space) => {
    if (!cardContextMenu) return;
    const { link } = cardContextMenu;
    setCardContextMenu(null);
    try {
      const res = await fetch(`${getApiBase()}/links/${link.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ space }),
      });
      if (!res.ok) throw new Error('Failed');
      refresh();
    } catch (err) {
      alert('Error moving link: ' + err.message);
    }
  };

  const handleReanalyze = async () => {
    if (!cardContextMenu) return;
    const { link } = cardContextMenu;
    setCardContextMenu(null);
    // Guard: don't start a second analysis if already running
    if (analyzingIds.has(String(link.id))) return;
    setAnalyzingIds(prev => new Set([...prev, String(link.id)]));
    try {
      const res = await fetch(`${getApiBase()}/links/${link.id}/analyze`, {
        method: 'POST',
      });
      // 202 = started in background, 200 = done synchronously — both are success
      if (!res.ok) throw new Error('Failed');
    } catch (err) {
      setAnalyzingIds(prev => { const n = new Set(prev); n.delete(String(link.id)); return n; });
      alert('Error re-analyzing link: ' + err.message);
    }
    // Note: analyzingIds entry is removed when link-updated SSE fires (see SSE handler below)
  };

  // Re-download: clear cached file for this link, then trigger fresh download
  const handleRedownload = async () => {
    if (!cardContextMenu) return;
    const { link } = cardContextMenu;
    setCardContextMenu(null);
    try {
      // Step 1: delete local media files + reset media_path in DB
      await fetch(`${getApiBase()}/links/${link.id}/media`, { method: 'DELETE' });
      // Step 2: trigger fresh download
      const res = await fetch(`${getApiBase()}/links/${link.id}/download`, { method: 'POST' });
      if (!res.ok) throw new Error('Download failed');
      refresh();
    } catch (err) {
      alert('Re-download failed: ' + err.message);
    }
  };

  // Delete cache file: remove local media for this link only, keep the link
  const handleDeleteCacheFile = async () => {
    if (!cardContextMenu) return;
    const { link } = cardContextMenu;
    setCardContextMenu(null);
    try {
      const res = await fetch(`${getApiBase()}/links/${link.id}/media`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed');
      refresh();
    } catch (err) {
      alert('Error deleting cache file: ' + err.message);
    }
  };

  // QR modal
  const [showQRModal, setShowQRModal] = useState(false);

  // Thumbnail repair
  const [repairStatus, setRepairStatus] = useState(null); // null | 'running' | { fixed, failed, missing }
  const [aiStatus, setAiStatus] = useState(null); // null | { ok, errorType, message, provider }
  const handleRepairThumbnails = async () => {
    setRepairStatus('running');
    setSettingsActioned(true);
    try {
      const res = await fetch(`${getApiBase()}/repair-thumbnails`, { method: 'POST' });
      const data = await res.json();
      setRepairStatus(data);
      setTimeout(() => setRepairStatus(null), 6000);
    } catch (err) {
      setRepairStatus({ error: err.message });
      setTimeout(() => setRepairStatus(null), 4000);
    }
  };

  // Tag catalog modal
  const [showTagModal, setShowTagModal] = useState(false);
  const [tagCatalog, setTagCatalog] = useState(null);
  const [tagSearch, setTagSearch] = useState('');

  const openTagModal = async () => {
    let catalog = tagCatalog;
    if (!catalog) {
      try {
        const res = await fetch(`${getApiBase()}/tag-catalog`);
        const data = await res.json();
        setTagCatalog(data);
        catalog = data;
      } catch {}
    }
    if (catalog) {
      const allCatalogTags = Object.values(catalog).flatMap(cat => cat.tags.map(t => t.label));
      const currentTags = (settingsStatus.custom_preferred_tags || '').split(',').map(t => t.trim()).filter(Boolean);
      // If stored tags are far fewer than the full catalog, the list was never properly initialized
      if (currentTags.length < Math.floor(allCatalogTags.length / 2)) {
        await handleSaveToken('custom_preferred_tags', allCatalogTags.join(', '));
        await loadSettings();
      }
    }
    setShowTagModal(true);
  };

  // Filter dropdown
  const [filterOpen, setFilterOpen] = useState(false);
  const importRef = useRef(null);
  const [theme, setTheme] = useState('dark');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list' | 'large'

  useEffect(() => {
    const saved = localStorage.getItem('mv-theme') || 'dark';
    setTheme(saved);
    const savedView = localStorage.getItem('mv-view') || 'grid';
    setViewMode(savedView);
  }, []);

  const handleViewMode = (mode) => {
    setViewMode(mode);
    localStorage.setItem('mv-view', mode);
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('mv-theme', next);
  };

  const loadSettings = async () => {
    try {
      const res = await fetch(`${getApiBase()}/settings`);
      const data = await res.json();
      // Auto-correct legacy DB value: old default was 80 which exceeds the 0–10 range.
      // Silently reset to 5 so the UI shows a sensible number without user action.
      if (data.tag_catalog_ratio !== undefined) {
        const stored = parseInt(data.tag_catalog_ratio, 10);
        if (!isNaN(stored) && stored > 10) {
          data.tag_catalog_ratio = '5';
          fetch(`${getApiBase()}/settings`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: 'tag_catalog_ratio', value: '5' }),
          }).catch(() => {});
        }
      }
      setSettingsStatus(data);
    } catch {}
  };

  // For tagging preferences (not API keys) - simplified version
  const handleSaveToken = async (key, value) => {
    // Allow clearing path settings (empty string = reset to default)
    const clearableKeys = ['download_path', 'cloud_backup_path', 'media_storage_path', 'media_cache_path'];
    if (!clearableKeys.includes(key) && !value.trim()) return;
    try {
      const res = await fetch(`${getApiBase()}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value: (value || '').trim() }),
      });
      if (!res.ok) throw new Error('Failed');
      loadSettings();
    } catch (err) {
      alert('Error saving: ' + err.message);
    }
  };


  const handleExport = async () => {
    try {
      const res = await fetch(`${getApiBase()}/export`);
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mindvault-backup-${new Date().toISOString().slice(0,10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setSettingsOpen(false);
    } catch (err) {
      alert('Export failed: ' + err.message);
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const res = await fetch(`${getApiBase()}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: text,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      alert(`Import done: ${result.imported} new links, ${result.skipped} already existed, ${result.collections} collections`);
      setSettingsOpen(false);
      refresh();
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      e.target.value = '';
    }
  };

  // Normalize text for fuzzy matching: lowercase, remove spaces, handle colour/color variants
  const normalizeText = (s) =>
    (s || '').toLowerCase().replace(/\s+/g, '').replace(/colour/g, 'color').replace(/grey/g, 'gray');

  const loadLinks = useCallback(async () => {
    // Bump generation — any older in-flight call will see gen !== loadGenRef.current and bail
    const gen = ++loadGenRef.current;

    try {
      // If we have a fresh cache for this space (set during tab-click), show it and bail.
      // Avoids double-setLinks which causes Masonry column-count reflow (thumbnail jump).
      // SSE events invalidate the cache (spaceCacheRef.current[space] = null) so new
      // content still triggers a real fetch.
      const hasCached = !search && !activeSource && !activeCollection && spaceCacheRef.current[activeSpace];
      if (hasCached) {
        setLinks(spaceCacheRef.current[activeSpace].links);
        setTotal(spaceCacheRef.current[activeSpace].total);
        setLoading(false);
        return; // skip fetch — SSE will call loadLinks with cleared cache when new data arrives
      }
      setLoading(true);
      setError(null);

      const isMindSearch = search && activeSpace === 'mind';

      // ── Mind + Fuse.js ────────────────────────────────────────────────────
      if (isMindSearch) {
        // If pool is empty (user typed before Mind links finished loading),
        // fetch them now so search works immediately
        let pool = allMindLinksRef.current;
        if (pool.length === 0) {
          const data = await fetchLinks({ space: 'mind' });
          if (gen !== loadGenRef.current) return; // stale
          allMindLinksRef.current = data.links || [];
          pool = allMindLinksRef.current;
        }

        // Build Fuse items — include "compact" variants for compound-word matching.
        // normalizeText handles: "Colour Grading" → "colorgrading", so user can type
        // either "colourgrading" or "colorgrading" and get the same results.
        const fuseItems = pool.map(l => {
          const tags = (() => { try { return JSON.parse(l.tags || '[]'); } catch { return []; } })();
          return {
            ...l,
            _tags:         tags.join(' '),
            _tagsNorm:     tags.map(t => normalizeText(t)).join(' '),
            _titleNorm:    normalizeText(l.title),
            _descNorm:     normalizeText(l.description),
          };
        });

        const fuse = new Fuse(fuseItems, {
          keys: [
            { name: 'title',      weight: 0.25 },
            { name: '_titleNorm', weight: 0.15 },
            { name: 'description', weight: 0.15 },
            { name: '_descNorm',  weight: 0.10 },
            { name: 'transcript', weight: 0.15 },
            { name: '_tags',      weight: 0.10 },
            { name: '_tagsNorm',  weight: 0.10 }, // catches "colourgrading" → "colorgrading"
          ],
          threshold:          0.45,  // permissive enough for spelling variants
          ignoreLocation:     true,  // search full text, not just beginning
          minMatchCharLength: 2,
        });

        if (gen !== loadGenRef.current) return; // stale
        // Also normalize the search query for the _*Norm fields to match
        const results = fuse.search(normalizeText(search)).map(r => r.item);
        setLinks(results);
        setTotal(results.length);
        return;
      }

      // ── Eye / no search — fetch from backend ─────────────────────────────
      const data = await fetchLinks({
        search:     search || undefined,
        source:     activeSource || undefined,
        collection: activeCollection || undefined,
        space:      activeSpace || undefined,
      });

      if (gen !== loadGenRef.current) return; // stale — discard (prevents Eye going blank)
      setLinks(data.links);
      setTotal(data.total);

      // Cache per-space results for instant tab switching (no reload flash)
      if (!search && !activeSource && !activeCollection) {
        spaceCacheRef.current[activeSpace] = { links: data.links, total: data.total };
      }

      // Keep allMindLinksRef in sync when in Mind with no active search
      if (activeSpace === 'mind' && !search) {
        allMindLinksRef.current = data.links || [];
      }

    } catch (err) {
      if (gen !== loadGenRef.current) return;
      setError(err.message);
    } finally {
      // Only the current generation should clear the loading spinner
      if (gen === loadGenRef.current) setLoading(false);
    }
  }, [search, activeSource, activeCollection, activeSpace]);

  const loadSources = useCallback(async () => {
    try {
      const data = await fetchSources();
      setSources(data);
    } catch {
      // Silently fail
    }
  }, []);

  const loadCollections = useCallback(async () => {
    try {
      const data = await fetchCollections();
      setCollections(data);
    } catch {
      // Silently fail
    }
  }, []);

  const refresh = useCallback(() => {
    spaceCacheRef.current = { eye: null, mind: null }; // force fresh fetch
    loadLinks();
    loadSources();
    loadCollections();
  }, [loadLinks, loadSources, loadCollections]);

  // Always-current ref so SSE can call the latest loadLinks without re-subscribing
  const loadLinksRef = useRef(loadLinks);
  useEffect(() => { loadLinksRef.current = loadLinks; }, [loadLinks]);

  // ── ONE-TIME: initial load + SSE setup ───────────────────────────────────
  // SSE must NOT depend on search/loadLinks — otherwise it tears down and
  // rebuilds on every keystroke, corrupting the UI state and blocking tabs.
  useEffect(() => {
    loadLinksRef.current();
    loadSources();
    loadCollections();
    loadSettings();

    const apiBase = getApiBase();
    const es = new EventSource(`${apiBase}/events`);

    es.onmessage = (e) => {
      try {
        const { type, id } = JSON.parse(e.data);
        if (type === 'link-added' || type === 'link-updated' || type === 'link-deleted') {
          // Invalidate space cache so loadLinks does a real fetch (not a cache bail-out)
          spaceCacheRef.current = { eye: null, mind: null };
          loadLinksRef.current();
        }
        // Clear analysing spinner for this link when update arrives
        if (type === 'link-updated' && id) {
          setAnalyzingIds(prev => { const n = new Set(prev); n.delete(String(id)); return n; });
        }
      } catch {}
    };

    // On (re-)connect: do a fresh fetch to catch any events missed while the
    // connection was down (e.g. Electron backgrounding, network hiccup, etc.)
    es.onopen = () => {
      spaceCacheRef.current = { eye: null, mind: null };
      loadLinksRef.current();
    };

    es.onerror = () => {};

    // Fallback poll: if SSE is not OPEN (CONNECTING or CLOSED), refresh every 30s.
    // Catches the rare case where EventSource stays stuck in CONNECTING state.
    const fallbackInterval = setInterval(() => {
      if (es.readyState !== EventSource.OPEN && !document.hidden) {
        spaceCacheRef.current = { eye: null, mind: null };
        loadLinksRef.current();
      }
    }, 30000);

    return () => {
      es.close();
      clearInterval(fallbackInterval);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Re-run loadLinks when search/filters/space change ───────────────────
  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  // ── Prefetch the other space in the background after initial load ─────────
  // Warms the cache so tab switching is instant with no column-layout reflow.
  useEffect(() => {
    const prefetchOtherSpace = async () => {
      const otherSpace = activeSpace === 'eye' ? 'mind' : 'eye';
      if (spaceCacheRef.current[otherSpace]) return; // already cached
      try {
        const data = await fetchLinks({ space: otherSpace });
        spaceCacheRef.current[otherSpace] = { links: data.links, total: data.total };
        if (otherSpace === 'mind') allMindLinksRef.current = data.links || [];
      } catch (_) {}
    };
    // Delay so it doesn't compete with the primary load
    const t = setTimeout(prefetchOtherSpace, 1500);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Check AI status once on mount + every 60s (lightweight)
  useEffect(() => {
    const checkAIStatus = async () => {
      try {
        const res = await fetch(`${getApiBase()}/ai-status`);
        if (res.ok) {
          const data = await res.json();
          setAiStatus(data);
        }
      } catch (_) {}
    };
    checkAIStatus();
    const interval = setInterval(() => {
      if (!document.hidden) checkAIStatus();
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Show onboarding once — when settings first load and onboarding_complete is not set
  const hasCheckedOnboardingRef = useRef(false);
  useEffect(() => {
    if (Object.keys(settingsStatus).length === 0) return; // not loaded yet
    if (hasCheckedOnboardingRef.current) return;          // already checked this session
    hasCheckedOnboardingRef.current = true;
    if (settingsStatus.onboarding_complete !== 'true') {
      setShowOnboarding(true);
    }
  }, [settingsStatus]);

  // (searchbar blur is handled inside the universal outside-click handler below)

  // Listen for "Setup Wizard" from the native macOS Application Menu
  // main.js executeJavaScript dispatches 'mv:show-onboarding' as CustomEvent directly into renderer
  useEffect(() => {
    const handler = () => setShowOnboarding(true);
    window.addEventListener('mv:show-onboarding', handler);
    return () => window.removeEventListener('mv:show-onboarding', handler);
  }, []);

  // Listen for "License…" → Enter Key flow from the native macOS Application Menu
  useEffect(() => {
    const handler = () => { setLicenseKey(''); setLicenseStatus(null); setShowLicenseModal(true); };
    window.addEventListener('mv:show-license-activation', handler);
    return () => window.removeEventListener('mv:show-license-activation', handler);
  }, []);

  // Listen for update-available event from main process (via executeJavaScript)
  useEffect(() => {
    const handler = (e) => setUpdateInfo(e.detail);
    window.addEventListener('mv:update-available', handler);
    return () => window.removeEventListener('mv:update-available', handler);
  }, []);

  const handleActivateLicense = async () => {
    if (!licenseKey.trim()) return;
    setLicenseStatus('activating');
    try {
      const result = await window.electron?.activateLicense?.(licenseKey.trim());
      if (result?.success) {
        setLicenseStatus('ok');
        setTimeout(() => setShowLicenseModal(false), 1800);
      } else {
        setLicenseStatus('error:' + (result?.error || 'Invalid key'));
      }
    } catch (e) {
      setLicenseStatus('error:' + e.message);
    }
  };

  // ── Universal outside-click handler ─────────────────────────────────────
  // Single capture-phase mousedown listener — always active.
  // Handles: searchbar blur + all popup closes.
  //
  // DRAG REGION FIX: Electron's -webkit-app-region:drag swallows mouse events
  // at native level before they reach JavaScript. When anything is open/focused,
  // we temporarily flip .sticky-top to no-drag so clicks pass through to JS.
  // Once everything closes, drag is re-enabled on the next render cycle.
  useEffect(() => {
    const stickyTop = document.querySelector('.sticky-top');
    const anyOpen = settingsOpen || filterOpen || collectionsDropdownOpen || bulkMode || searchFocused;

    if (stickyTop) {
      if (anyOpen) stickyTop.classList.add('popups-open');
      else         stickyTop.classList.remove('popups-open');
    }

    const handler = (e) => {
      // ── Searchbar blur ─────────────────────────────────────────────────
      const active = document.activeElement;
      if (active && active.classList.contains('search-input')) {
        const searchBar = active.closest('.search-bar');
        if (searchBar && !searchBar.contains(e.target)) active.blur();
      }

      // ── Settings dropdown ──────────────────────────────────────────────
      if (settingsOpen) {
        const wrapper = document.querySelector('.settings-menu-wrapper');
        if (wrapper && !wrapper.contains(e.target)) {
          setSettingsOpen(false);
          setSettingsActioned(false);
        }
      }
      // ── Source filter dropdown ─────────────────────────────────────────
      if (filterOpen) {
        const wrapper = document.querySelector('.filter-wrapper');
        if (wrapper && !wrapper.contains(e.target)) setFilterOpen(false);
      }
      // ── Collections chevron dropdown ───────────────────────────────────
      if (collectionsDropdownOpen) {
        const wrapper = document.querySelector('.collections-btn-group');
        if (wrapper && !wrapper.contains(e.target)) setCollectionsDropdownOpen(false);
      }
      // ── Bulk mode — exit when clicking outside toolbar, bulk toolbar,
      //    collection picker modal, and cards ────────────────────────────
      if (bulkMode) {
        const toolbar     = document.querySelector('.toolbar');
        const bulkToolbar = document.querySelector('.bulk-toolbar');
        const picker      = document.querySelector('.collection-picker');
        const inCard      = e.target.closest('.card-wrapper');
        const inBar       = toolbar     && toolbar.contains(e.target);
        const inBulkBar   = bulkToolbar && bulkToolbar.contains(e.target);
        const inPicker    = picker      && picker.contains(e.target);
        if (!inCard && !inBar && !inBulkBar && !inPicker) {
          setBulkMode(false);
          setSelectedLinks(new Set());
        }
      }
    };

    document.addEventListener('mousedown', handler, true);
    return () => {
      document.removeEventListener('mousedown', handler, true);
      if (stickyTop) stickyTop.classList.remove('popups-open');
    };
  }, [settingsOpen, filterOpen, collectionsDropdownOpen, bulkMode, searchFocused]);

  const handleDelete = async (id) => {
    if (!confirm('Delete this link?')) return;
    try {
      await deleteLink(id);
      setLinks((prev) => prev.filter((l) => l.id !== id));
      setTotal((prev) => prev - 1);
      spaceCacheRef.current[activeSpace] = null; // invalidate so next tab-switch re-fetches
    } catch (err) {
      alert('Delete error: ' + err.message);
    }
  };

  // Called when LinkCard already handled the API delete itself (e.g. imports with file deletion)
  // — just removes from local state, no confirm, no API call.
  const handleRemoveFromState = (id) => {
    setLinks((prev) => prev.filter((l) => l.id !== id));
    setTotal((prev) => prev - 1);
    spaceCacheRef.current[activeSpace] = null;
  };

  const handleClearCache = async () => {
    if (!confirm('Delete unsaved media files? Saved media will be kept. Links will be kept, but unsaved videos will need to be re-downloaded.')) return;
    try {
      const res = await fetch(`${getApiBase()}/cache`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setSettingsOpen(false);
      refresh();
      const msg = data.savedKept > 0
        ? `Cache cleared — ${data.deletedFiles} file${data.deletedFiles !== 1 ? 's' : ''} deleted, ${data.savedKept} saved file${data.savedKept !== 1 ? 's' : ''} kept.`
        : `Cache cleared — ${data.deletedFiles} file${data.deletedFiles !== 1 ? 's' : ''} deleted.`;
      alert(msg);
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  const handleClearAllCache = async () => {
    if (!confirm('Delete ALL media files including saved ones? This cannot be undone.')) return;
    try {
      const res = await fetch(`${getApiBase()}/cache/all`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setSettingsOpen(false);
      refresh();
      alert(`All cache cleared — ${data.deletedFiles} file${data.deletedFiles !== 1 ? 's' : ''} deleted.`);
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  // Bulk selection handlers
  const toggleBulkMode = () => {
    setBulkMode(!bulkMode);
    setSelectedLinks(new Set());
  };

  const toggleLinkSelection = (id) => {
    setSelectedLinks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkAddToCollection = async (collectionId) => {
    try {
      await addLinksToCollection(collectionId, [...selectedLinks]);
      setShowBulkCollectionPicker(false);
      setBulkMode(false);
      setSelectedLinks(new Set());
      loadCollections();
    } catch (err) {
      alert('Error: ' + err.message);
    }
  };

  return (
    <>
      <AddLink onAdded={refresh} />

      {/* AI Status Warning Banner — only when a key exists but has an actual error, not when no key is configured at all */}
      {aiStatus && !aiStatus.ok && aiStatus.errorType !== 'no_key' && (
        <div style={{
          background: aiStatus.errorType === 'rate_limit' ? 'rgba(251,191,36,0.12)' :
                      aiStatus.errorType === 'auth'       ? 'rgba(239,68,68,0.12)' :
                      aiStatus.errorType === 'billing'    ? 'rgba(249,115,22,0.12)' :
                                                            'rgba(148,163,184,0.12)',
          borderBottom: `1px solid ${
            aiStatus.errorType === 'rate_limit' ? 'rgba(251,191,36,0.3)' :
            aiStatus.errorType === 'auth'       ? 'rgba(239,68,68,0.3)' :
            aiStatus.errorType === 'billing'    ? 'rgba(249,115,22,0.3)' :
                                                  'rgba(148,163,184,0.2)'
          }`,
          padding: '8px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontSize: '13px',
          color: aiStatus.errorType === 'rate_limit' ? '#fbbf24' :
                 aiStatus.errorType === 'auth'       ? '#f87171' :
                 aiStatus.errorType === 'billing'    ? '#fb923c' :
                                                       '#94a3b8',
        }}>
          <span style={{ fontSize: '15px' }}>
            {aiStatus.errorType === 'rate_limit' ? '·' :
             aiStatus.errorType === 'auth'       ? '·' :
             aiStatus.errorType === 'billing'    ? '·' :
             aiStatus.errorType === 'network'    ? '·' : '·'}
          </span>
          <span>
            <strong>AI tagging paused</strong> — {aiStatus.message}
            {aiStatus.provider && <span style={{ opacity: 0.6 }}> ({aiStatus.provider})</span>}
          </span>
          <button
            onClick={() => setAiStatus(null)}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', opacity: 0.5, color: 'inherit', fontSize: '16px', lineHeight: 1 }}
          >×</button>
        </div>
      )}

      <div className="sticky-top">
      <header className="header" style={{ position: 'relative' }}>
        <div className="header-left">
          <h1>MindVault</h1>
        </div>

        {/* Eye // Mind — centered in header row, no-drag so Electron doesn't intercept clicks */}
        <div style={{
          position: 'absolute',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          gap: '0',
          alignItems: 'flex-end',
          WebkitAppRegion: 'no-drag',
        }}>
          {[
            { label: 'Eye', value: 'eye' },
            { label: 'Mind', value: 'mind' },
          ].map(tab => (
            <button
              key={tab.label}
              onClick={() => {
                if (tab.value === activeSpace) return; // already active — do nothing (no "all" view)
                // Instant cache hit — show previous results immediately, no loading flash
                const cached = spaceCacheRef.current[tab.value];
                if (cached) { setLinks(cached.links); setTotal(cached.total); }
                setActiveSpace(tab.value);
                setActiveSource(null);
                setActiveCollection(null);
                setSearch('');
              }}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: activeSpace === tab.value ? '2px solid #c8a84b' : '2px solid transparent',
                color: activeSpace === tab.value ? '#c8a84b' : '#888',
                padding: '4px 20px',
                fontSize: '11px',
                fontWeight: activeSpace === tab.value ? 600 : 400,
                fontFamily: 'var(--font-display)',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                transition: 'all 0.15s',
                WebkitAppRegion: 'no-drag',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="header-right">
          <button
            className={`header-btn ${bulkMode ? 'active' : ''}`}
            onClick={toggleBulkMode}
            title={bulkMode ? 'End selection' : 'Select multiple'}
          >
            {bulkMode ? <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg> Cancel</> : <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 12l2 2 4-4"/></svg> Select</>}
          </button>
          {/* Collections split-button: left = navigate to page, right chevron = quick filter dropdown */}
          <div className={`collections-btn-wrapper collections-btn-group ${activeCollection ? 'active' : ''}`}>
            <button
              className="collections-btn-main"
              onClick={() => { setCollectionsDropdownOpen(false); router.push('/collections'); }}
              title="Manage collections"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
              Collections
            </button>
            <button
              className="collections-btn-chevron"
              onClick={() => setCollectionsDropdownOpen(o => !o)}
              title="Quick filter by collection"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
                style={{ transform: collectionsDropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </button>

            {collectionsDropdownOpen && (
              <>
                {/* Dropdown — outside click handled by universal mousedown handler */}
                <div className="collections-dropdown">
                  <button
                    className={`collections-dropdown-item ${!activeCollection ? 'active' : ''}`}
                    onClick={() => { setActiveCollection(null); setCollectionsDropdownOpen(false); }}
                  >
                    <span>All links</span>
                  </button>
                  {collections.length > 0 && <div className="collections-dropdown-divider" />}
                  {collections.map(c => (
                    <button
                      key={c.id}
                      className={`collections-dropdown-item ${activeCollection === c.id ? 'active' : ''}`}
                      onClick={() => { setActiveCollection(c.id); setCollectionsDropdownOpen(false); }}
                    >
                      <span>{c.name}</span>
                      <span className="collections-dropdown-count">{c.link_count}</span>
                    </button>
                  ))}
                  <div className="collections-dropdown-divider" />
                  <button
                    className="collections-dropdown-item collections-dropdown-manage"
                    onClick={() => { setCollectionsDropdownOpen(false); setShowCollectionForm(true); }}
                  >
                    + New collection
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="settings-menu-wrapper" onClick={e => e.stopPropagation()} onMouseLeave={() => { if (settingsActioned) setSettingsOpen(false); }}>
            <button
              className={`header-btn settings-btn ${settingsOpen ? 'active' : ''}`}
              onClick={() => { setSettingsOpen(!settingsOpen); setSettingsActioned(false); setSettingsPage('main'); if (!settingsOpen) loadSettings(); }}
              title="Settings"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </button>
            {settingsOpen && (
              <div className="settings-dropdown" onClick={e => e.stopPropagation()}>
                {settingsPage === 'main' && (
                  <>
                    <div className="settings-section-label">Appearance</div>
                    <button className="settings-item" onClick={() => { handleToggleTheme(); setSettingsActioned(true); }}>
                      {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                      <span className="settings-item-sub">Switch to {theme === 'dark' ? 'white' : 'black'} theme</span>
                    </button>

                    <div className="settings-section-label">Mobile</div>
                    <button className="settings-item" onClick={() => { setSettingsOpen(false); setShowQRModal(true); }}>
                      Connect phone
                      <span className="settings-item-sub">Scan QR code to install app</span>
                    </button>
                    <div className="settings-section-label">Settings</div>
                    <button className="settings-item" onClick={() => { setShowSettingsPanel(true); setSettingsActioned(true); }}>
                      AI Provider
                      <span className="settings-item-sub">
                        {settingsStatus.anthropic_api_key || settingsStatus.openai_api_key ? '● Connected' : '○ No key set'}
                      </span>
                    </button>
                    <div className="settings-divider" />
                    <button className="settings-item" onClick={() => { setSettingsPage('downloads'); setSettingsActioned(false); }}>
                      Export &amp; Import
                      <span className="settings-item-sub">Export folder &amp; import storage</span>
                    </button>
                    <div className="settings-divider" />
                    <button className="settings-item" onClick={() => { setSettingsPage('tagging'); setSettingsActioned(false); }}>
                      AI Tagging
                      <span className="settings-item-sub">Tags, Ratio &amp; Prompt</span>
                    </button>
                    <div className="settings-divider" />
                    <button className="settings-item" onClick={() => { setSettingsPage('lighttable'); setSettingsActioned(false); }}>
                      Lighttable
                      <span className="settings-item-sub">{settingsStatus.lighttable_import_key ? '● Connected' : '○ Not connected'}</span>
                    </button>

                    <div className="settings-section-label">Data</div>
                    <button className="settings-item" onClick={() => { setSettingsPage('backup'); setSettingsActioned(false); }}>
                      Backup
                      <span className="settings-item-sub">{settingsStatus.cloud_backup_path ? 'Cloud sync active' : 'Backup & Import'}</span>
                    </button>
                    <div className="settings-divider" />
                    <button className="settings-item" onClick={() => { importRef.current?.click(); }}>
                      Import library
                      <span className="settings-item-sub">Restore from backup file</span>
                    </button>

                    <div className="settings-section-label">Maintenance</div>
                    <button className="settings-item" onClick={handleRepairThumbnails} disabled={repairStatus === 'running'}>
                      {repairStatus === 'running' ? 'Scanning…' : 'Repair thumbnails'}
                      <span className="settings-item-sub">
                        {repairStatus === 'running'
                          ? 'Checking all links…'
                          : repairStatus?.fixed !== undefined
                            ? repairStatus.fixed > 0
                              ? `✓ Fixed ${repairStatus.fixed} of ${repairStatus.missing} missing`
                              : repairStatus.missing === 0
                                ? '✓ All thumbnails OK'
                                : `${repairStatus.missing} missing, could not fix`
                            : repairStatus?.error
                              ? `Error: ${repairStatus.error}`
                              : 'Re-download missing thumbnails'}
                      </span>
                    </button>
                    <div className="settings-divider" />
                    <button className="settings-item" onClick={() => { handleClearCache(); setSettingsActioned(true); }}>
                      Clear cache
                      <span className="settings-item-sub">Delete unsaved media only</span>
                    </button>
                    <button className="settings-item settings-item-danger" onClick={() => { handleClearAllCache(); setSettingsActioned(true); }}>
                      Clear ALL cache
                      <span className="settings-item-sub">Delete everything including saved</span>
                    </button>
                  </>
                )}

                {/* Telegram settings hidden — bot integration disabled in 0.9.3 */}

                {settingsPage === 'downloads' && (
                  <>
                    <button className="settings-back" onClick={() => setSettingsPage('main')}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                      Back
                    </button>
                    <div className="settings-divider" />
                    <div className="settings-field">
                      <label>Export folder</label>
                      <span className="settings-field-status">
                        {settingsStatus.download_path ? `● ${settingsStatus.download_path}` : '○ Default (~/Downloads)'}
                      </span>
                      <div className="settings-field-row">
                        <button
                          onClick={async () => {
                            try {
                              const res = await fetch(`${getApiBase()}/pick-folder`, { method: 'POST' });
                              const data = await res.json();
                              if (res.ok && data.path) loadSettings();
                            } catch (err) { console.error('Folder picker error:', err); }
                          }}
                          style={{ flex: 1 }}
                        >
                          Choose folder
                        </button>
                      </div>
                      <span className="settings-field-hint">Where exported clips, GIFs &amp; stills are saved</span>
                      {settingsStatus.download_path && (
                        <button
                          onClick={() => handleSaveToken('download_path', '')}
                          style={{ marginTop: '6px', background: 'none', border: 'none', color: '#888', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
                        >
                          Reset to default (~/Downloads)
                        </button>
                      )}
                    </div>
                    <div className="settings-divider" />
                    <div className="settings-field">
                      <label>Import storage folder</label>
                      <span className="settings-field-status">
                        {settingsStatus.media_storage_path ? `● ${settingsStatus.media_storage_path}` : '○ Internal (default)'}
                      </span>
                      <div className="settings-field-row">
                        <button
                          onClick={async () => {
                            try {
                              const res = await fetch(`${getApiBase()}/pick-folder/media-storage`, { method: 'POST' });
                              const data = await res.json();
                              if (res.ok && data.path) loadSettings();
                            } catch (err) { console.error('Media storage error:', err); }
                          }}
                          style={{ flex: 1 }}
                        >
                          {settingsStatus.media_storage_path ? 'Change folder' : 'Choose folder'}
                        </button>
                      </div>
                      <span className="settings-field-hint">Imported videos &amp; images move here — like a Lightroom catalog. Links (Instagram, Vimeo…) always stay internal.</span>
                      {settingsStatus.media_storage_path && (
                        <button
                          onClick={() => handleSaveToken('media_storage_path', '')}
                          style={{ marginTop: '6px', background: 'none', border: 'none', color: '#888', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
                        >
                          Reset to internal storage
                        </button>
                      )}
                    </div>
                    <div className="settings-divider" />
                    <div className="settings-field">
                      <label>Media cache folder</label>
                      <span className="settings-field-status">
                        {settingsStatus.media_cache_path ? `● ${settingsStatus.media_cache_path}` : '○ Internal (default)'}
                      </span>
                      <div className="settings-field-row">
                        <button
                          onClick={async () => {
                            try {
                              const res = await fetch(`${getApiBase()}/pick-folder/media-cache`, { method: 'POST' });
                              const data = await res.json();
                              if (res.ok && data.path) loadSettings();
                            } catch (err) { console.error('Media cache error:', err); }
                          }}
                          style={{ flex: 1 }}
                        >
                          {settingsStatus.media_cache_path ? 'Change folder' : 'Choose folder'}
                        </button>
                      </div>
                      <span className="settings-field-hint">Downloaded videos (YouTube, Instagram…) are saved here. External drive or NAS recommended for large collections.</span>
                      {settingsStatus.media_cache_path && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
                          <button
                            onClick={async () => {
                              if (!confirm('Move all existing cached files to the new folder?')) return;
                              try {
                                const res = await fetch(`${getApiBase()}/move-media-cache`, { method: 'POST' });
                                const data = await res.json();
                                if (res.ok) alert(`Moved ${data.moved} file${data.moved !== 1 ? 's' : ''} to new location.`);
                                else alert('Error: ' + data.error);
                              } catch (err) { alert('Error: ' + err.message); }
                            }}
                            style={{ background: 'none', border: 'none', color: '#aaa', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline', padding: 0, textAlign: 'left' }}
                          >
                            Move existing files here
                          </button>
                          <button
                            onClick={() => handleSaveToken('media_cache_path', '')}
                            style={{ background: 'none', border: 'none', color: '#888', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline', padding: 0, textAlign: 'left' }}
                          >
                            Reset to internal storage
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {settingsPage === 'backup' && (
                  <>
                    <button className="settings-back" onClick={() => setSettingsPage('main')}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                      Back
                    </button>
                    <div className="settings-divider" />
                    <button className="settings-item" onClick={() => { window.open(`${getApiBase()}/backup`, '_blank'); setSettingsActioned(true); }}>
                      Create backup now
                      <span className="settings-item-sub">HTML with thumbnails + JSON download</span>
                    </button>
                    <div className="settings-divider" />
                    <div className="settings-field">
                      <label>Cloud backup folder</label>
                      <span className="settings-field-status">
                        {settingsStatus.cloud_backup_path ? `● ${settingsStatus.cloud_backup_path}` : '○ Not set'}
                      </span>
                      <div className="settings-field-row">
                        <button
                          onClick={async () => {
                            try {
                              const res = await fetch(`${getApiBase()}/pick-folder/cloud-backup`, { method: 'POST' });
                              const data = await res.json();
                              if (res.ok && data.path) loadSettings();
                            } catch (err) { console.error('Cloud backup error:', err); }
                          }}
                          style={{ flex: 1 }}
                        >
                          {settingsStatus.cloud_backup_path ? 'Change folder' : 'Choose folder'}
                        </button>
                      </div>
                      <span className="settings-field-hint">Google Drive, Dropbox, iCloud — auto-backup writes here on startup</span>
                      {settingsStatus.cloud_backup_path && (
                        <button
                          onClick={() => handleSaveToken('cloud_backup_path', '')}
                          style={{ marginTop: '6px', background: 'none', border: 'none', color: '#888', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline', padding: 0 }}
                        >
                          Remove cloud backup
                        </button>
                      )}
                    </div>
                  </>
                )}

                {settingsPage === 'lighttable' && (
                  <>
                    <button className="settings-back" onClick={() => setSettingsPage('main')}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                      Back
                    </button>
                    <div className="settings-divider" />
                    <LighttableSettings maskedKey={settingsStatus.lighttable_import_key} onSaved={loadSettings} />
                  </>
                )}

                {settingsPage === 'tagging' && (
                  <>
                    <button className="settings-back" onClick={() => setSettingsPage('main')}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6"/></svg>
                      Back
                    </button>
                    <div className="settings-divider" />

                    {/* Preferred Tags */}
                    <div className="settings-field">
                      <label>Preferred Tags</label>
                      <span className="settings-field-hint" style={{ marginBottom: '8px' }}>Tags that get higher priority when relevant to the content.</span>
                      <button
                        className="settings-item"
                        onClick={openTagModal}
                        style={{ borderRadius: '6px', border: '1px solid var(--border, #333)', margin: 0 }}
                      >
                        Manage preferred tags
                        <span className="settings-item-sub">
                          {(() => {
                            const count = (settingsStatus.custom_preferred_tags || '').split(',').filter(t => t.trim()).length;
                            return count > 0 ? `${count} tag${count !== 1 ? 's' : ''} selected` : 'None selected — all tags treated equally';
                          })()}
                        </span>
                      </button>
                    </div>
                    <div className="settings-divider" />

                    {/* AI Interpreted Tags Count */}
                    {(() => { const hasApiKey = !!(settingsStatus.anthropic_api_key || settingsStatus.openai_api_key); return (
                    <div className="settings-field" style={{ opacity: hasApiKey ? 1 : 0.4, pointerEvents: hasApiKey ? 'auto' : 'none' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        AI Interpreted Tags
                        {!hasApiKey && <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontWeight: 400, letterSpacing: '0.03em' }}>— requires API key</span>}
                      </label>
                      <span className="settings-field-hint" style={{ marginBottom: '8px' }}>
                        How many additional tags the AI can freely invent beyond the catalog (e.g. &ldquo;red light&rdquo;, &ldquo;smoke effect&rdquo;).
                      </span>
                      {(() => {
                        const val = parseInt(settingsStatus.tag_catalog_ratio !== undefined && settingsStatus.tag_catalog_ratio !== '' ? settingsStatus.tag_catalog_ratio : '5', 10);
                        return (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <input
                              type="number"
                              min="0"
                              max="10"
                              defaultValue={isNaN(val) ? 5 : val}
                              style={{
                                width: '56px', padding: '5px 8px', fontSize: '13px', fontWeight: 600,
                                background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: '6px',
                                color: 'var(--text)', outline: 'none', textAlign: 'center',
                              }}
                              onFocus={e => e.target.style.borderColor = 'var(--accent)'}
                              onBlur={e => {
                                e.target.style.borderColor = 'var(--border)';
                                const n = Math.max(0, Math.min(10, parseInt(e.target.value) || 0));
                                e.target.value = n;
                                handleSaveToken('tag_catalog_ratio', String(n));
                              }}
                            />
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                              tags added on top of catalog tags
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    ); })()}
                    <div className="settings-divider" />

                    {/* Custom AI Prompt */}
                    {(() => { const hasApiKey = !!(settingsStatus.anthropic_api_key || settingsStatus.openai_api_key); return (
                    <div className="settings-field" style={{ opacity: hasApiKey ? 1 : 0.4, pointerEvents: hasApiKey ? 'auto' : 'none' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        Custom AI Prompt
                        {!hasApiKey && <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontWeight: 400, letterSpacing: '0.03em' }}>— requires API key</span>}
                      </label>
                      <span className="settings-field-hint" style={{ marginBottom: '6px' }}>
                        Additional instructions for the AI tagger. Gets appended to the standard prompt.
                      </span>
                      <div className="settings-field-row">
                        <input
                          type="text"
                          placeholder="Add instruction and press Enter..."
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && e.target.value.trim()) {
                              const newLine = e.target.value.trim();
                              const existing = (settingsStatus.custom_ai_prompt || '').split('\n').filter(Boolean);
                              const updated = [...existing, newLine].join('\n');
                              handleSaveToken('custom_ai_prompt', updated);
                              e.target.value = '';
                            }
                          }}
                          style={{ flex: 1 }}
                        />
                      </div>
                      {settingsStatus.custom_ai_prompt && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px' }}>
                          {settingsStatus.custom_ai_prompt.split('\n').filter(Boolean).map((line, i) => (
                            <span
                              key={i}
                              style={{ fontSize: '11px', background: 'rgba(106,163,232,0.12)', color: '#6aa3e8', padding: '4px 8px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', cursor: 'pointer' }}
                              onClick={() => {
                                const existing = settingsStatus.custom_ai_prompt.split('\n').filter(Boolean);
                                const updated = existing.filter((_, idx) => idx !== i).join('\n');
                                handleSaveToken('custom_ai_prompt', updated);
                              }}
                              title="Click to remove"
                            >
                              <span style={{ flex: 1 }}>{line}</span>
                              <span style={{ fontSize: '9px', opacity: 0.6, flexShrink: 0 }}>✕</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    ); })()}
                  </>
                )}

              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Update available banner ── */}
      {updateInfo && (
        <div className="update-banner">
          <span className="update-banner-text">
            MindVault <strong>{updateInfo.version}</strong> is available
          </span>
          <a
            className="update-banner-btn"
            href={updateInfo.url}
            target="_blank"
            rel="noreferrer"
          >
            Download →
          </a>
          <button className="update-banner-close" onClick={() => setUpdateInfo(null)}>✕</button>
        </div>
      )}

      <input
        ref={importRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={handleImport}
      />

      <div className="toolbar">
        <div className="toolbar-row">
          <div className="search-bar">
            <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              className="search-input"
              type="text"
              placeholder="Search..."
              value={search}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onChange={(e) => {
                setSearch(e.target.value);
                setActiveSource(null);
                setActiveCollection(null);
              }}
            />
            {search && (
              <button className="search-clear" onClick={() => setSearch('')}>✕</button>
            )}
          </div>

          {!search && sources.length > 0 && (
            <div className="filter-wrapper" onClick={e => e.stopPropagation()}>
              <button
                className={`filter-toggle ${filterOpen ? 'active' : ''} ${activeSource ? 'has-filter' : ''}`}
                onClick={() => setFilterOpen(!filterOpen)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M3 6h18M7 12h10M10 18h4"/></svg>
                {activeSource ? activeSource : 'Filter'}
              </button>
              {filterOpen && (
                <div className="filter-dropdown">
                  <SourceFilter sources={sources} active={activeSource} onChange={(s) => {
                    setActiveSource(s);
                    setActiveCollection(null);
                    setFilterOpen(false);
                  }} />
                </div>
              )}
            </div>
          )}

          <div className="view-toggle">
            <button
              className={`view-toggle-btn ${viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => handleViewMode('grid')}
              title="Grid view"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>
            </button>
            <button
              className={`view-toggle-btn ${viewMode === 'large' ? 'active' : ''}`}
              onClick={() => handleViewMode('large')}
              title="Large view"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="3" y="3" width="18" height="8" rx="1"/><rect x="3" y="14" width="18" height="8" rx="1"/></svg>
            </button>
            <button
              className={`view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => handleViewMode('list')}
              title="List view"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            </button>
          </div>
        </div>
      </div>
      </div>

      {/* Bulk toolbar */}
      {bulkMode && selectedLinks.size > 0 && (
        <div className="bulk-toolbar">
          <span className="bulk-count">{selectedLinks.size} selected</span>
          <button
            className="bulk-action-btn"
            onClick={() => setShowBulkCollectionPicker(true)}
          >
            Add to collection
          </button>
          <button
            className="bulk-action-btn"
            onClick={() => setLighttableSend([...selectedLinks].map(Number))}
          >
            Send to Lighttable
          </button>
          <button className="bulk-cancel-btn" onClick={toggleBulkMode}>Cancel</button>
        </div>
      )}

      {/* Bulk collection picker modal */}
      {showBulkCollectionPicker && (
        <div className="add-form-backdrop" onClick={() => setShowBulkCollectionPicker(false)}>
          <div className="add-form collection-picker" onClick={(e) => e.stopPropagation()}>
            <div className="add-form-header">
              <h2>Add {selectedLinks.size} links to collection</h2>
              <button className="add-form-close" onClick={() => setShowBulkCollectionPicker(false)}>✕</button>
            </div>
            <div className="collection-picker-list">
              {collections.map((c) => (
                <button
                  key={c.id}
                  className="collection-picker-item"
                  onClick={() => handleBulkAddToCollection(c.id)}
                >
                  <span className="collection-picker-name">{c.name}</span>
                  <span className="collection-picker-count">{c.link_count} Links</span>
                </button>
              ))}
              {collections.length === 0 && (
                <p style={{ padding: '1rem', color: 'var(--text-muted)' }}>No collections yet.</p>
              )}
            </div>
            <button
              className="collection-picker-new"
              onClick={() => {
                setShowBulkCollectionPicker(false);
                setShowCollectionForm(true);
              }}
            >
              + New collection
            </button>
          </div>
        </div>
      )}

      {loading && links.length === 0 ? (
        <div className="loading"><div className="spinner" /></div>
      ) : error ? (
        <div className="empty">
          <div className="empty-icon">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{opacity: 0.25}}>
              <path d="M1 1l22 22"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.56 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>
            </svg>
          </div>
          <h2>Backend not reachable</h2>
          <p>Start the backend with:<br /><code>cd backend && npm run dev</code></p>
        </div>
      ) : links.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{opacity: 0.25}}>
              {search
                ? <><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></>
                : activeCollection
                  ? <><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></>
                  : <><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 8v8"/><path d="M8 12h8"/></>
              }
            </svg>
          </div>
          <h2>{search ? 'No results' : activeCollection ? 'No links in this collection' : 'Your vault is empty'}</h2>
          <p>
            {search
              ? `Nothing found for "${search}"`
              : activeCollection
                ? 'Add links via the collection button on the cards.'
                : 'Click + or drag a link / file here.'}
          </p>
        </div>
      ) : (
        <div className={`grid ${viewMode === 'list' ? 'grid-list' : viewMode === 'large' ? 'grid-large' : ''}`}>
          {links.map((link) => {
            const tags = (() => { try { return JSON.parse(link.tags || '[]'); } catch { return []; } })();
            const thumbSrc = link.local_thumbnail
              ? `${getApiBase()}/files/thumbnails/${link.local_thumbnail}`
              : link.thumbnail_url;
            return (
              <div key={link.id} className={`card-wrapper ${bulkMode ? 'bulk-mode' : ''}`}>
                {bulkMode && (
                  <div
                    className={`bulk-checkbox ${selectedLinks.has(link.id) ? 'checked' : ''}`}
                    onClick={() => toggleLinkSelection(link.id)}
                  >
                    {selectedLinks.has(link.id) ? '✓' : ''}
                  </div>
                )}
                {viewMode === 'list' ? (
                  <div className="list-row" onClick={() => setPreviewLink(link)}>
                    <div className="list-thumb">
                      {thumbSrc ? <img src={thumbSrc} alt="" loading="lazy" /> : <div className="list-thumb-empty" />}
                    </div>
                    <div className="list-info">
                      <span className="list-title">{link.title || 'Untitled'}</span>
                      <span className="list-source">{link.source}</span>
                    </div>
                    <div className="list-tags">
                      {tags.slice(0, 3).map((t, i) => <span key={i} className="list-tag">{t}</span>)}
                    </div>
                    <div className="list-actions">
                      <button className="list-action-btn" onClick={(e) => { e.stopPropagation(); handleDelete(link.id); }} title="Delete">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    </div>
                  </div>
                ) : (
                  <LinkCard
                    link={link}
                    onDelete={handleDelete}
                    onRemoveFromState={handleRemoveFromState}
                    onRefresh={refresh}
                    onContextMenu={handleCardContextMenu}
                    isAnalyzing={analyzingIds.has(String(link.id))}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {showCollectionForm && (
        <CollectionForm
          onClose={() => setShowCollectionForm(false)}
          onSaved={() => {
            setShowCollectionForm(false);
            loadCollections();
          }}
        />
      )}

      {previewLink && (
        <PreviewModal
          link={previewLink}
          onClose={() => setPreviewLink(null)}
        />
      )}

      {/* Tag Library Modal */}
      {showTagModal && (() => {
        const catalogLabels = tagCatalog
          ? Object.values(tagCatalog).flatMap(cat => cat.tags.map(t => t.label))
          : [];

        const allStored = (settingsStatus.custom_preferred_tags || '')
          .split(',').map(t => t.trim()).filter(Boolean);

        // Catalog tags that are active
        const activeCatalog = allStored.filter(t => catalogLabels.includes(t));
        // User-created custom tags (not in predefined catalog)
        const userCustomTags = allStored.filter(t => !catalogLabels.includes(t));
        const currentTags = allStored;

        const toggleTag = (label) => {
          const updated = activeCatalog.includes(label)
            ? allStored.filter(t => t !== label)
            : [...allStored, label];
          handleSaveToken('custom_preferred_tags', updated.join(', '));
        };

        const addUserTag = (val) => {
          if (!val.trim() || allStored.includes(val.trim())) return;
          handleSaveToken('custom_preferred_tags', [...allStored, val.trim()].join(', '));
        };

        const removeUserTag = (tag) => {
          handleSaveToken('custom_preferred_tags', allStored.filter(t => t !== tag).join(', '));
        };

        return (
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}
            onClick={() => setShowTagModal(false)}
          >
            <style>{`
              .mv-tag-modal { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; width: 100%; max-width: 540px; max-height: 82vh; display: flex; flex-direction: column; overflow: hidden; }
              .mv-tag-modal-header { padding: 16px 20px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }
              .mv-tag-modal-title { font-size: 14px; font-weight: 600; color: var(--text); }
              .mv-tag-modal-count { font-size: 11px; color: var(--text-muted); margin-top: 2px; }
              .mv-tag-modal-close { background: none; border: none; color: var(--text-muted); cursor: pointer; font-size: 18px; line-height: 1; padding: 4px; }
              .mv-tag-modal-body { overflow-y: auto; flex: 1; padding: 0 0 8px; }
              .mv-tag-category { padding: 14px 20px 8px; }
              .mv-tag-category-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
              .mv-tag-category-name { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
              .mv-tag-category-limit { font-size: 9px; color: var(--accent); background: var(--accent-bg); padding: 2px 7px; border-radius: 10px; }
              .mv-tag-chips { display: flex; flex-wrap: wrap; gap: 6px; }
              .mv-tag-chip { display: flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 20px; font-size: 11px; cursor: pointer; border: 1px solid var(--border); background: var(--bg); color: var(--text-muted); transition: all 0.12s; user-select: none; }
              .mv-tag-chip:hover { border-color: var(--accent); color: var(--text); }
              .mv-tag-chip.active { background: var(--accent-bg); border-color: var(--accent); color: var(--accent); font-weight: 500; }
              .mv-tag-chip-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); flex-shrink: 0; }
              .mv-tag-category-divider { height: 1px; background: var(--border); margin: 0 20px; }
              .mv-tag-modal-addinput { padding: 12px 20px; border-top: 1px solid var(--border); flex-shrink: 0; display: flex; gap: 8px; }
              .mv-tag-modal-addinput input { flex: 1; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; color: var(--text); padding: 7px 12px; font-size: 12px; outline: none; font-family: inherit; }
              .mv-tag-modal-addinput input:focus { border-color: var(--accent); }
              .mv-tag-modal-addinput input::placeholder { color: var(--text-muted); }
              .mv-tag-modal-addinput button { background: var(--accent); border: none; border-radius: 6px; color: #fff; font-weight: 600; font-size: 12px; padding: 7px 14px; cursor: pointer; flex-shrink: 0; }
              .mv-tag-custom-list { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 20px 4px; }
              .mv-tag-modal-footer { padding: 12px 20px; border-top: 1px solid var(--border); display: flex; justify-content: flex-end; gap: 8px; flex-shrink: 0; }
            `}</style>
            <div className="mv-tag-modal" onClick={e => e.stopPropagation()}>

              {/* Header */}
              <div className="mv-tag-modal-header">
                <div>
                  <div className="mv-tag-modal-title">Tag Library</div>
                  <div className="mv-tag-modal-count">{activeCatalog.length} of {catalogLabels.length} catalog tags active{userCustomTags.length > 0 ? ` · ${userCustomTags.length} custom` : ''}</div>
                </div>
                <button className="mv-tag-modal-close" onClick={() => setShowTagModal(false)}>✕</button>
              </div>

              {/* Catalog grouped by category */}
              <div className="mv-tag-modal-body">
                {tagCatalog && Object.entries(tagCatalog).map(([catId, cat], idx, arr) => (
                  <div key={catId}>
                    <div className="mv-tag-category">
                      <div className="mv-tag-category-header">
                        <span className="mv-tag-category-name">{cat.label}</span>
                        <span className="mv-tag-category-limit">max {cat.maxSelect} selected</span>
                      </div>
                      <div className="mv-tag-chips">
                        {cat.tags.map(tag => {
                          const active = currentTags.includes(tag.label);
                          return (
                            <div
                              key={tag.id}
                              className={`mv-tag-chip${active ? ' active' : ''}`}
                              onClick={() => toggleTag(tag.label)}
                            >
                              {active && <span className="mv-tag-chip-dot" />}
                              {tag.label}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    {idx < arr.length - 1 && <div className="mv-tag-category-divider" />}
                  </div>
                ))}

                {/* User-created custom tags */}
                {userCustomTags.length > 0 && (
                  <>
                    <div className="mv-tag-category-divider" />
                    <div className="mv-tag-category">
                      <div className="mv-tag-category-header">
                        <span className="mv-tag-category-name">My Custom Tags</span>
                      </div>
                      <div className="mv-tag-chips">
                        {userCustomTags.map((tag, i) => (
                          <div key={i} className="mv-tag-chip active">
                            {tag}
                            <span
                              style={{ fontSize: '9px', opacity: 0.6, cursor: 'pointer', marginLeft: '2px' }}
                              onClick={(e) => { e.stopPropagation(); removeUserTag(tag); }}
                            >✕</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Add custom tag input */}
              <div className="mv-tag-modal-addinput">
                <input
                  type="text"
                  placeholder="Add your own tag to the library..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { addUserTag(e.target.value); e.target.value = ''; }
                  }}
                />
                <button onMouseDown={(e) => {
                  const input = e.currentTarget.previousElementSibling;
                  addUserTag(input.value); input.value = ''; input.focus();
                }}>Add</button>
              </div>

              {/* Footer */}
              <div className="mv-tag-modal-footer">
                <button
                  onClick={async () => {
                    if (!tagCatalog) return;
                    if (!confirm('Reset tag list to full catalog defaults?')) return;
                    const allCatalogTags = Object.values(tagCatalog).flatMap(cat => cat.tags.map(t => t.label));
                    await handleSaveToken('custom_preferred_tags', allCatalogTags.join(', '));
                    await loadSettings();
                  }}
                  style={{ marginRight: 'auto', background: 'none', border: '1px solid var(--border)', color: 'var(--text-muted)', fontWeight: '400', borderRadius: '6px', fontSize: '11px', padding: '6px 12px', cursor: 'pointer' }}
                >
                  Reset to defaults
                </button>
                <button
                  style={{ background: 'var(--accent)', border: 'none', borderRadius: '6px', color: '#fff', fontWeight: '600', fontSize: '12px', padding: '7px 22px', cursor: 'pointer' }}
                  onClick={() => setShowTagModal(false)}
                >Done</button>
              </div>
            </div>
          </div>
        );
      })()}

      {lighttableSend && (
        <LighttableSendModal
          linkIds={lighttableSend}
          onClose={() => setLighttableSend(null)}
          onOpenSettings={openLighttableSettings}
        />
      )}

      {/* New Settings Panel Modal */}
      <SettingsPanel
        isOpen={showSettingsPanel}
        onClose={() => setShowSettingsPanel(false)}
        settingsStatus={settingsStatus}
        onSettingsUpdate={loadSettings}
      />

      {/* QR Code Modal */}
      {showQRModal && (
        <div
          onClick={() => setShowQRModal(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '24px',
            animation: 'qrFadeIn 0.2s ease both',
          }}
        >
          <style>{`
            @keyframes qrFadeIn {
              from { opacity:0; }
              to   { opacity:1; }
            }
            @keyframes qrSlideUp {
              from { opacity:0; transform:translateY(16px) scale(0.97); }
              to   { opacity:1; transform:translateY(0)    scale(1);    }
            }
          `}</style>
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#141414',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '20px',
              padding: '28px 28px 24px',
              width: '100%',
              maxWidth: '300px',
              position: 'relative',
              animation: 'qrSlideUp 0.25s cubic-bezier(0.34,1.2,0.64,1) both',
              boxShadow: '0 32px 64px rgba(0,0,0,0.6)',
            }}
          >
            {/* Close button */}
            <button
              onClick={() => setShowQRModal(false)}
              style={{
                position: 'absolute', top: 14, right: 14,
                background: 'rgba(255,255,255,0.06)',
                border: 'none', borderRadius: '50%',
                width: 28, height: 28,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                cursor: 'pointer', color: '#666',
                transition: 'background 0.15s, color 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.1)'; e.currentTarget.style.color='#aaa'; }}
              onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.06)'; e.currentTarget.style.color='#666'; }}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M1 1l10 10M11 1L1 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </button>

            {/* Header */}
            <div style={{ marginBottom: 20 }}>
              <div style={{ color: '#e8e8e8', fontSize: 15, fontWeight: 650, marginBottom: 4 }}>
                Connect phone
              </div>
              <div style={{ color: '#555', fontSize: 12, lineHeight: 1.5 }}>
                Scan to install the app and connect to your library
              </div>
            </div>

            {/* QR Section */}
            <MobileQRSection />
          </div>
        </div>
      )}
      {/* Onboarding wizard — shown once when onboarding_complete is not set */}
      {showOnboarding && (
        <OnboardingModal
          onComplete={() => {
            setShowOnboarding(false);
            loadSettings();
          }}
        />
      )}

      {/* License activation modal — triggered from MindVault → License… menu */}
      {showLicenseModal && (
        <div
          onClick={() => setShowLicenseModal(false)}
          style={{ position:'fixed', inset:0, zIndex:10000, background:'rgba(0,0,0,0.7)', backdropFilter:'blur(8px)', WebkitBackdropFilter:'blur(8px)', display:'flex', alignItems:'center', justifyContent:'center' }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{ background:'#1a1a1a', border:'1px solid rgba(255,255,255,0.08)', borderRadius:'16px', padding:'28px 28px 24px', width:'100%', maxWidth:'360px' }}
          >
            <div style={{ fontSize:'15px', fontWeight:650, color:'#e8e8e8', marginBottom:'6px' }}>Enter License Key</div>
            <div style={{ fontSize:'12px', color:'#555', marginBottom:'20px', lineHeight:1.5 }}>
              Get your key at <span style={{ color:'#c8a84b' }}>mindvault.app</span>
            </div>
            <input
              autoFocus
              value={licenseKey}
              onChange={e => { setLicenseKey(e.target.value); setLicenseStatus(null); }}
              onKeyDown={e => { if (e.key === 'Enter') handleActivateLicense(); if (e.key === 'Escape') setShowLicenseModal(false); }}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              style={{ width:'100%', boxSizing:'border-box', background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:'8px', padding:'10px 12px', color:'#e8e8e8', fontSize:'13px', fontFamily:'monospace', letterSpacing:'0.05em', outline:'none', marginBottom:'12px' }}
            />
            {licenseStatus === 'ok' && (
              <div style={{ color:'#4ade80', fontSize:'12px', marginBottom:'10px' }}>✓ License activated! Thank you.</div>
            )}
            {licenseStatus?.startsWith('error:') && (
              <div style={{ color:'#f87171', fontSize:'12px', marginBottom:'10px' }}>✕ {licenseStatus.slice(6)}</div>
            )}
            <div style={{ display:'flex', gap:'8px' }}>
              <button
                onClick={() => setShowLicenseModal(false)}
                style={{ flex:1, background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:'8px', color:'#666', fontSize:'12px', padding:'8px', cursor:'pointer' }}
              >Cancel</button>
              <button
                onClick={handleActivateLicense}
                disabled={licenseStatus === 'activating'}
                style={{ flex:2, background:'#c8a84b', border:'none', borderRadius:'8px', color:'#000', fontSize:'12px', fontWeight:650, padding:'8px', cursor:'pointer', opacity: licenseStatus === 'activating' ? 0.6 : 1 }}
              >{licenseStatus === 'activating' ? 'Activating…' : 'Activate'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Right-click context menu — rendered at LinkGrid level, outside any card stacking context */}
      {cardContextMenu && (
        <>
          {/* Backdrop */}
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 9998 }}
            onClick={() => setCardContextMenu(null)}
          />
          {/* Menu */}
          <div
            className="card-context-menu"
            style={{ position: 'fixed', top: cardContextMenu.y, left: cardContextMenu.x, zIndex: 9999 }}
          >
            {cardContextMenu.link.space !== 'mind' && (
              <button className="card-context-item" onClick={() => handleMoveSpace('mind')}>
                Move to Mind
              </button>
            )}
            {cardContextMenu.link.space !== 'eye' && (
              <button className="card-context-item" onClick={() => handleMoveSpace('eye')}>
                Move to Eye
              </button>
            )}
            <button
              className="card-context-item"
              onClick={handleReanalyze}
              disabled={analyzingIds.has(String(cardContextMenu.link.id))}
            >
              {analyzingIds.has(String(cardContextMenu.link.id)) ? '⟳ Analysing…' : 'Re-analyse'}
            </button>
            {cardContextMenu.link.space === 'mind' && (
              <button className="card-context-item" onClick={() => {
                setTranscriptModal(cardContextMenu.link);
                setCardContextMenu(null);
              }}>
                Show transcript
              </button>
            )}
            <button className="card-context-item" onClick={() => {
              setLighttableSend([Number(cardContextMenu.link.id)]);
              setCardContextMenu(null);
            }}>
              Send to Lighttable
            </button>
            {cardContextMenu.link.media_path && (
              <>
                <div className="card-context-divider" />
                <button className="card-context-item" onClick={handleRedownload}>
                  Re-download
                </button>
                <button className="card-context-item card-context-danger" onClick={handleDeleteCacheFile}>
                  Delete cache file
                </button>
              </>
            )}
            <button className="card-context-item card-context-cancel" onClick={() => setCardContextMenu(null)}>
              Cancel
            </button>
          </div>
        </>
      )}

      {/* ── Transcript Modal ── */}
      {transcriptModal && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 10000, backdropFilter: 'blur(4px)' }}
            onClick={() => setTranscriptModal(null)}
          />
          <div style={{
            position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
            zIndex: 10001, background: 'var(--surface)', border: '1px solid var(--border)',
            borderRadius: '12px', width: 'min(680px, 92vw)', maxHeight: '75vh',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
          }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>Transcript</div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px', maxWidth: '460px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {transcriptModal.title || transcriptModal.url}
                </div>
              </div>
              <button
                onClick={() => setTranscriptModal(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '18px', padding: '4px 8px', lineHeight: 1 }}
              >✕</button>
            </div>
            {/* Body */}
            <div style={{ padding: '20px', overflowY: 'auto', fontSize: '13px', lineHeight: '1.7', color: 'var(--text-muted)', whiteSpace: 'pre-wrap', fontFamily: 'var(--font-body)' }}>
              {analyzingIds.has(String(transcriptModal.id)) ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-dim)', fontStyle: 'italic' }}>
                  <span className="transcript-spinner" />
                  Analysing… this can take a few minutes.
                </div>
              ) : transcriptModal.transcript ? (
                transcriptModal.transcript
              ) : (
                <span style={{ color: 'var(--text-dim)', fontStyle: 'italic' }}>No transcript yet. Right-click → Re-analyse to generate one.</span>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
