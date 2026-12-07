declare global {
  interface Window {
    __mm?: Record<string, unknown>;
  }
}

/** Merges `extra` into window.__mm. Active only in DEV or when the URL has ?mmdebug. */
export function installDebugApi(extra: Record<string, unknown>): void {
  const enabled =
    import.meta.env.DEV || new URLSearchParams(window.location.search).has('mmdebug');
  if (!enabled) return;
  window.__mm = { ...window.__mm, ...extra };
}
