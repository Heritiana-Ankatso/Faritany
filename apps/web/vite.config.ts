import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { readNativeLevel, writeManifest } from './bundle-manifest.mjs';

// One id per build, compiled into the app and published beside it for the updater.
const build = (process.env.GITHUB_SHA?.slice(0, 7) ?? 'local') + '-' + new Date().toISOString().slice(0, 16);

// base './' so the build works from any sub-path (GitHub Pages) and inside an Android WebView.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
  define: { __BUILD__: JSON.stringify(build) },
  plugins: [
    {
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) });
      },
    },
    {
      // dist/bundle.json: every file with its SHA-256, for the Android app's updater.
      name: 'bundle-manifest',
      apply: 'build',
      closeBundle() {
        const dist = fileURLToPath(new URL('./dist', import.meta.url));
        const native = readNativeLevel(fileURLToPath(new URL('./android/native-level', import.meta.url)));
        writeManifest(dist, { version: process.env.VITE_APP_VERSION ?? '', build, native });
      },
    },
  ],
});
