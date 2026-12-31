export const CLOUD_MEDIA_ORIGIN = 'https://bloomday-api.khaledwalid164.workers.dev';

export function isExtraMedia(path) {
  return /^images\/(?:dishes\/R(?:17[1-9]|1[89]\d|[2-4]\d\d)|outfits\/H(?:10[1-9]|1[1-9]\d|[2-4]\d\d)|posters\/E(?:10[1-9]|1[1-9]\d|[23]\d\d))\.webp$/.test(path);
}

export function resolveMediaUrl(relPath) {
  const path = String(relPath || '').replace(/^(?:\.\/|\/)+/, '');
  if (!path) return '';
  const slim = globalThis.BLOOM_MEDIA_REMOTE_FALLBACK === true ||
    globalThis.Capacitor?.isNativePlatform?.();
  return slim && isExtraMedia(path) ? CLOUD_MEDIA_ORIGIN + '/' + path : './' + path;
}
