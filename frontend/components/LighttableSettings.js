'use client';

import { useEffect, useState } from 'react';
import { getLighttableConfig, getLighttableTargets, saveLighttableSetting } from '../lib/lighttable';

const DEFAULT_URL = 'https://lighttable.studio';

export default function LighttableSettings({ maskedKey, onSaved }) {
  const [url, setUrl] = useState(DEFAULT_URL);
  const [savedUrl, setSavedUrl] = useState(DEFAULT_URL);
  const [key, setKey] = useState('');
  const [status, setStatus] = useState(null); // null | 'testing' | 'ok' | 'error:<msg>'
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getLighttableConfig().then(c => { setUrl(c.url); setSavedUrl(c.url); }).catch(() => {});
  }, []);

  const test = async () => {
    setStatus('testing');
    try {
      await getLighttableTargets();
      setStatus('ok');
    } catch (err) {
      setStatus('error:' + err.message);
    }
  };

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const u = url.trim().replace(/\/+$/, '') || DEFAULT_URL;
      if (u !== savedUrl) { await saveLighttableSetting('lighttable_url', u); setSavedUrl(u); setUrl(u); }
      if (key.trim()) { await saveLighttableSetting('lighttable_import_key', key.trim()); setKey(''); }
      onSaved?.();
      await test();
    } catch (err) {
      setStatus('error:' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    try {
      await saveLighttableSetting('lighttable_import_key', '');
      setStatus(null);
      onSaved?.();
    } catch (err) {
      setStatus('error:' + err.message);
    }
  };

  const dirty = key.trim() || (url.trim().replace(/\/+$/, '') || DEFAULT_URL) !== savedUrl;

  return (
    <>
      <div className="settings-field">
        <label>Lighttable address</label>
        <div className="settings-field-row">
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder={DEFAULT_URL} spellCheck={false} />
        </div>
      </div>
      <div className="settings-field">
        <label>Import key</label>
        {maskedKey && (
          <div className="settings-field-connected-row">
            <span className="settings-field-masked">{maskedKey}</span>
            <button className="sp-disconnect-btn" onClick={disconnect}>Disconnect</button>
          </div>
        )}
        <div className="settings-field-row">
          <input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="lt_imp_…" spellCheck={false} />
        </div>
      </div>
      <div className="settings-field">
        <div className="settings-field-row">
          <button onClick={save} disabled={!dirty || saving} style={{ flex: 1 }}>{saving ? '…' : 'Save'}</button>
          <button onClick={test} disabled={!maskedKey || status === 'testing'} style={{ flex: 1 }}>
            {status === 'testing' ? '…' : 'Test'}
          </button>
        </div>
        {status === 'ok' && <span className="sp-ok">✓ Connected</span>}
        {status?.startsWith('error') && <span className="sp-err">✕ {status.slice(6)}</span>}
      </div>
    </>
  );
}
