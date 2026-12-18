// The Android app's in-app updater (Java side: android/app/src/main/java/mg/faritany/app).
// A release usually changes only web files: the app downloads just those (checked against
// the release's signed file list), switches to them and deletes the old ones. When a release
// needs a newer Android shell, the app downloads the new APK and opens Android's installer.

import { registerPlugin } from '@capacitor/core';

export type Plan = {
  version: string;
  /** 'web': only changed web files; 'apk': a new APK. */
  kind: 'web' | 'apk';
  /** Bytes to download for a web update (-1 for an APK). */
  bytes: number;
  files: number;
  removed: number;
};

export type Applied = { kind: 'web' | 'apk'; needsPermission?: boolean; installing?: boolean };

interface FaritanyUpdater {
  plan(o: { version: string }): Promise<Plan>;
  apply(o: { version: string }): Promise<Applied>;
  ready(): Promise<{ downloaded: boolean; versionCode: number }>;
  addListener(event: 'progress', fn: (p: { done: number; total: number }) => void): Promise<{ remove: () => Promise<void> }>;
}

export const Updater = registerPlugin<FaritanyUpdater>('FaritanyUpdater');

/** A size for people: 85 KB, 4.2 MB. */
export function formatSize(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1000) return '1 KB';
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Whole percent of a download, or null when its size is unknown. */
export function percent(done: number, total: number): number | null {
  if (!(total > 0)) return null;
  return Math.min(100, Math.floor((done / total) * 100));
}
