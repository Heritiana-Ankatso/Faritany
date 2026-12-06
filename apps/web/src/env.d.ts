/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Version of a release build, like 0.2.0 (set by the release workflow). */
  readonly VITE_APP_VERSION?: string;
  /** 'release' for the APKs published on GitHub Releases. */
  readonly VITE_CHANNEL?: string;
}
