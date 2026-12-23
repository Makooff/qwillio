/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_TRIAL_NO_CARD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
