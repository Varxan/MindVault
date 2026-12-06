'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getLighttableConfig, getLighttableTargets, getLighttableSent,
  sendLinksToLighttable, sendExportToLighttable,
} from '../lib/lighttable';

const INBOX = { type: 'inbox', id: null, title: 'Inbox' };
const sameTarget = (a, b) => (a?.type || 'inbox') === (b?.type || 'inbox') && (a?.id || null) === (b?.id || null);

function formatDate(s) {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// Send entries (linkIds) or one export (exportFile: { kind, filename, link_id }) to Lighttable.
export default function LighttableSendModal({ linkIds = [], exportFile = null, onClose, onOpenSettings }) {
  const [phase, setPhase] = useState('loading'); // loading | setup | pick | sending | done | error
  const [targets, setTargets] = useState([]);
  const [selected, setSelected] = useState(INBOX);
  const [newSlide, setNewSlide] = useState(true);
  const [query, setQuery] = useState('');
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [previous, setPrevious] = useState([]);

  const count = exportFile ? 1 : linkIds.length;

  const load = async () => {
    setPhase('loading');
    setError(null);
    try {
      const cfg = await getLighttableConfig();
      if (!cfg.configured) { setPhase('setup'); return; }
      const [t, sent] = await Promise.all([
        getLighttableTargets(),
        linkIds.length ? getLighttableSent(linkIds).catch(() => []) : Promise.resolve([]),
      ]);
      const list = t.targets || [];
      setTargets(list);
      setPrevious(sent);
      const last = cfg.last?.target;
      if (last && (list.some(x => sameTarget(x, last)))) setSelected(list.find(x => sameTarget(x, last)));
      else setSelected(INBOX);
      if (cfg.last && cfg.last.newSlide === false) setNewSlide(false);
      setPhase('pick');
    } catch (err) {
      setError(err.message);
      setPhase(err.status === 401 ? 'setup' : 'error');
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (t) => !q || (t.title || '').toLowerCase().includes(q);
    return {
      boards: targets.filter(t => t.type === 'board' && match(t)),
      decks: targets.filter(t => t.type === 'deck' && match(t)),
      inbox: !q || 'inbox'.includes(q),
    };
  }, [targets, query]);

  const send = async () => {
    setPhase('sending');
    setError(null);
    const target = selected.type === 'inbox' ? null : { type: selected.type, id: selected.id, title: selected.title };
    try {
      if (exportFile) {
        const r = await sendExportToLighttable(exportFile, target, newSlide);
        setResult({ sent: 1, failed: 0, url: r.url, errors: [] });
      } else {
        const r = await sendLinksToLighttable(linkIds, target, newSlide);
        const firstUrl = r.results.find(x => x.ok && x.url)?.url || null;
        const errors = [...new Set(r.results.filter(x => !x.ok).map(x => x.error))];
        setResult({ sent: r.sent, failed: r.failed + (r.skipped || 0), url: firstUrl, errors });
      }
      setPhase('done');
    } catch (err) {
      setError(err.message);
      if (err.status === 404) { load(); return; }
      setPhase(err.status === 401 ? 'setup' : 'pick');
    }
  };

  const prevSummary = useMemo(() => {
    if (!previous.length) return null;
    const p = previous[0];
    const n = new Set(previous.map(x => x.link_id)).size;
    return count > 1
      ? `${n} of ${count} sent before`
      : `Sent before to ${p.target_title} · ${formatDate(p.sent_at)}`;
  }, [previous, count]);

  const Item = ({ t, sub }) => (
    <button
      className={`collection-picker-item lt-item ${sameTarget(selected, t) ? 'lt-item-active' : ''}`}
      onClick={() => setSelected(t)}
    >
      <span className="collection-picker-name">{t.title || 'Untitled'}</span>
      {sub && <span className="collection-picker-count">{sub}</span>}
    </button>
  );

  const title = exportFile
    ? 'Send to Lighttable'
    : count === 1 ? 'Send to Lighttable' : `Send ${count} to Lighttable`;

  const modal = (
    <div className="add-form-backdrop" style={{ zIndex: 10050 }} onClick={onClose}>
      <div className="add-form collection-picker lt-modal" onClick={e => e.stopPropagation()}>
        <div className="add-form-header">
          <h2>{title}</h2>
          <button className="add-form-close" onClick={onClose}>✕</button>
        </div>

        {phase === 'loading' && <div className="lt-status">Connecting…</div>}

        {phase === 'setup' && (
          <div className="lt-status">
            {error || 'Lighttable is not connected yet.'}
            {onOpenSettings && (
              <button className="collection-picker-new" onClick={() => { onClose(); onOpenSettings(); }}>
                Lighttable settings
              </button>
            )}
          </div>
        )}

        {phase === 'error' && (
          <div className="lt-status">
            {error}
            <button className="collection-picker-new" onClick={load}>Retry</button>
          </div>
        )}

        {(phase === 'pick' || phase === 'sending') && (
          <>
            <input
              className="lt-search"
              placeholder="Search boards and decks"
              value={query}
              onChange={e => setQuery(e.target.value)}
              autoFocus
            />
            <div className="collection-picker-list lt-list">
              {filtered.inbox && <Item t={INBOX} />}
              {filtered.boards.length > 0 && <div className="lt-group">Boards</div>}
              {filtered.boards.map(t => <Item key={`b-${t.id}`} t={t} sub={t.shared ? 'Shared' : null} />)}
              {filtered.decks.length > 0 && <div className="lt-group">Decks</div>}
              {filtered.decks.map(t => <Item key={`d-${t.id}`} t={t} />)}
              {!filtered.inbox && !filtered.boards.length && !filtered.decks.length && (
                <div className="lt-status">No match</div>
              )}
            </div>
            {selected.type === 'deck' && (
              <label className="lt-toggle">
                <input type="checkbox" checked={newSlide} onChange={e => setNewSlide(e.target.checked)} />
                New slide
              </label>
            )}
            {prevSummary && <div className="lt-note">{prevSummary}</div>}
            {error && <div className="lt-error">{error}</div>}
            <button className="lt-send" onClick={send} disabled={phase === 'sending'}>
              {phase === 'sending' ? (count > 1 ? `Sending ${count}…` : 'Sending…') : `Send to ${selected.title || 'Untitled'}`}
            </button>
          </>
        )}

        {phase === 'done' && result && (
          <div className="lt-status">
            <div className="lt-done">
              {result.failed === 0
                ? (result.sent === 1 ? `✓ Sent to ${selected.title}` : `✓ ${result.sent} sent to ${selected.title}`)
                : `${result.sent} sent · ${result.failed} failed`}
            </div>
            {result.errors.map(e => <div key={e} className="lt-error">{e}</div>)}
            <div className="lt-actions">
              {result.url && (
                <button className="collection-picker-new" onClick={() => window.open(result.url, '_blank')}>
                  Open in Lighttable
                </button>
              )}
              <button className="collection-picker-new" onClick={onClose}>Done</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modal, document.body);
}
