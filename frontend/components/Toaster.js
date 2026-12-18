'use client';

import { useEffect, useState } from 'react';

let nextId = 1;

export default function Toaster() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    const onToast = (e) => {
      const id = nextId++;
      const { message, type } = e.detail || {};
      setItems(prev => [...prev.slice(-3), { id, message, type }]);
      setTimeout(() => setItems(prev => prev.filter(t => t.id !== id)), type === 'error' ? 7000 : 3500);
    };
    window.addEventListener('mv-toast', onToast);
    return () => window.removeEventListener('mv-toast', onToast);
  }, []);

  if (!items.length) return null;
  return (
    <div className="mv-toasts" role="status" aria-live="polite">
      {items.map(t => (
        <div
          key={t.id}
          className={`mv-toast ${t.type === 'error' ? 'mv-toast-error' : ''}`}
          onClick={() => setItems(prev => prev.filter(x => x.id !== t.id))}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
