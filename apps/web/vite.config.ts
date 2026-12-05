import { defineConfig } from 'vite';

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
  ],
});
