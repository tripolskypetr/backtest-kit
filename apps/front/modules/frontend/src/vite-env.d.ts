/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly CC_ENABLE_MOCK?: string;
    readonly CC_DEFAULT_LIMIT?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}

// Name and version of the npm package (apps/front/package.json), injected by vite.config.mts
declare const __PKG_NAME__: string;
declare const __PKG_VERSION__: string;
declare const __PKG_REPOSITORY__: string;
/** Version of the backtest-kit core this frontend was built against */
declare const __CORE_VERSION__: string;
