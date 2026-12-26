// Lightweight native app wrapper bridge (Capacitor Android/iOS + Web PWA Install prompt).
// Zero runtime dependencies; 100% Node.js-safe.

let deferredPrompt = null;
const installListeners = new Set();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installListeners.forEach((fn) => {
      try { fn(true); } catch { /* ignore */ }
    });
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((fn) => {
      try { fn(false); } catch { /* ignore */ }
    });
  });
}

export function onInstallAvailabilityChange(fn) {
  if (typeof fn !== 'function') return () => {};
  installListeners.add(fn);
  return () => installListeners.delete(fn);
}

export function isNativeApp() {
  try {
    return typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function isStandaloneApp() {
  try {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.matchMedia?.('(display-mode: standalone)')?.matches
      || window.navigator?.standalone === true
      || isNativeApp()
    );
  } catch {
    return false;
  }
}

export function isIOS() {
  try {
    if (typeof navigator === 'undefined') return false;
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

export function canInstallPWA() {
  return Boolean(deferredPrompt) || (isIOS() && !isStandaloneApp());
}

export async function promptInstallPWA() {
  if (deferredPrompt) {
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      installListeners.forEach((fn) => {
        try { fn(false); } catch { /* ignore */ }
      });
      return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      return 'dismissed';
    }
  }
  if (isIOS() && !isStandaloneApp()) return 'ios-guide';
  return 'unavailable';
}

export async function scheduleNativeReminders(reminders = [], lang = 'ar') {
  if (!isNativeApp()) return false;
  const plugin = window.Capacitor?.Plugins?.LocalNotifications;
  if (!plugin) return false;
  try {
    if (plugin.requestPermissions) {
      const perm = await plugin.requestPermissions();
      if (perm?.display && perm.display !== 'granted') return false;
    }
    const enabled = (Array.isArray(reminders) ? reminders : []).filter((r) => r && r.enabled && r.time);
    const pending = await plugin.getPending?.().catch(() => null);
    if (pending?.notifications?.length && plugin.cancel) {
      await plugin.cancel({ notifications: pending.notifications });
    }
    if (!enabled.length) return true;
    const notifications = enabled.map((rem, idx) => {
      const [hh, mm] = String(rem.time).split(':').map((n) => Number(n) || 0);
      const body = rem.label?.[lang] || rem.title || (lang === 'en' ? 'Gentle BloomDay check-in ♡' : 'تذكير لطيف من بلوم ♡');
      return {
        id: 1000 + idx,
        title: lang === 'en' ? 'Bloomie ♡' : 'بلوم ♡',
        body,
        schedule: { on: { hour: hh, minute: mm }, allowWhileIdle: true }
      };
    });
    await plugin.schedule({ notifications });
    return true;
  } catch {
    return false;
  }
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
