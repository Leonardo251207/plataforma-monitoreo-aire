interface ImportMetaEnv {
  readonly VITE_CALC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.css";
