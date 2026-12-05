// The updater. Each build has an id, also published in version.json. When the
// published id differs from the running one, offer to reload into the new build.

declare const __BUILD__: string;
export const BUILD: string = __BUILD__;

export async function newerBuild(): Promise<boolean> {
  try {
    const res = await fetch('./version.json', { cache: 'no-store' });
    if (!res.ok) return false;
    const { build } = await res.json();
    return typeof build === 'string' && build !== BUILD;
  } catch {
    return false; // offline
  }
}

export async function applyUpdate(): Promise<void> {
  try {
    for (const key of await caches.keys()) await caches.delete(key);
    await (await navigator.serviceWorker?.getRegistration())?.update();
  } finally {
    location.reload();
  }
}

export function watchForUpdates(offer: () => void): void {
  if (!import.meta.env.PROD) return;
  navigator.serviceWorker?.register('./sw.js').catch(() => {});
  const check = async () => {
    if (document.visibilityState === 'visible' && (await newerBuild())) offer();
  };
  document.addEventListener('visibilitychange', check);
  void check();
}
