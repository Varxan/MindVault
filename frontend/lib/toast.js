// Small in-window notices instead of blocking alert() dialogs.
// toast('Saved') · toast('Upload failed: …', 'error')
export function toast(message, kind) {
  if (typeof window === 'undefined') return;
  const type = kind || (/^(error|.*failed|.*error)/i.test(String(message)) ? 'error' : 'info');
  window.dispatchEvent(new CustomEvent('mv-toast', { detail: { message: String(message), type } }));
}
