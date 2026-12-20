// Saving and sharing game records, full screen and keeping the screen on.
//
// In the Android app the web view cannot download a file or open the share sheet, so
// these go through the app's own plugin (android/.../DevicePlugin.java): "Save" opens
// Android's "Save to" picker, "Share" its share sheet (Messages, Gmail, Drive…). In a
// browser they use the page's own ways: a download, the Web Share API, the Fullscreen
// API and a screen wake lock.

import { Capacitor, registerPlugin } from '@capacitor/core';

interface FaritanyDevice {
  saveText(o: { name: string; text: string }): Promise<{ saved: boolean }>;
  shareText(o: { name: string; text: string; title: string }): Promise<void>;
  setFullscreen(o: { on: boolean }): Promise<void>;
  keepAwake(o: { on: boolean }): Promise<void>;
}

const Device = registerPlugin<FaritanyDevice>('FaritanyDevice');
const native = (): boolean => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FaritanyDevice');

/** Save `text` as a file. Resolves to false when the player cancelled the picker. */
export async function saveText(name: string, text: string): Promise<boolean> {
  if (native()) return (await Device.saveText({ name, text })).saved;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** Whether a share sheet can be opened here. */
export function canShare(): boolean {
  return native() || typeof navigator.share === 'function';
}

/** Open the share sheet with `text`, as a file where the receiving app takes one. */
export async function shareText(name: string, text: string, title: string): Promise<void> {
  if (native()) return Device.shareText({ name, text, title });
  const file = new File([text], name, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title });
  return navigator.share({ title, text });
}

/** Full screen is offered in the app, and in browsers that allow it. */
export function canFullscreen(): boolean {
  return native() || !!document.documentElement.requestFullscreen;
}

export async function setFullscreen(on: boolean): Promise<void> {
  if (native()) return Device.setFullscreen({ on });
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // A browser may refuse without a tap; the setting is kept for the next time.
  }
}

let wakeLock: { release(): Promise<void> } | null = null;
let awake = false;

/** Keep the screen from dimming while the game is shown. */
export async function keepAwake(on: boolean): Promise<void> {
  awake = on;
  if (native()) return Device.keepAwake({ on }).catch(() => {});
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await (navigator as Navigator & { wakeLock: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock.request('screen');
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

// A browser drops the wake lock when the page is hidden: ask again on return.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && awake && !native()) {
    wakeLock = null;
    void keepAwake(true);
  }
});
