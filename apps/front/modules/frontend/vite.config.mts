import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { readFileSync } from "fs";

// Backend of the package (`npm start` in apps/front) listens on 60050; another
// instance can be targeted with CC_API_TARGET when that port is taken.
const API_TARGET = process.env.CC_API_TARGET || "http://localhost:60050";

// Name and version shown in the sidebar come from the package that ships this frontend
const pkg = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
);

export default defineConfig({
    plugins: [react()],
    // CC_* variables reach the bundle as import.meta.env.CC_*
    envPrefix: "CC_",
    define: {
        __PKG_NAME__: JSON.stringify(pkg.name),
        __PKG_VERSION__: JSON.stringify(pkg.version),
        __PKG_REPOSITORY__: JSON.stringify(String(pkg.repository?.url || "").replace(/\.git$/, "")),
        __CORE_VERSION__: JSON.stringify(String(pkg.devDependencies?.["backtest-kit"] || pkg.peerDependencies?.["backtest-kit"] || "").replace(/^[\^~]/, "")),
    },
    build: {
        target: "chrome87",
        outDir: "build",
        assetsInlineLimit: 0,
    },
    server: {
        proxy: {
            "/api/v1": {
                target: API_TARGET,
                changeOrigin: true,
                secure: false,
            },
            "/icon": {
                target: API_TARGET,
                changeOrigin: true,
                secure: false,
            },
        },
    },
});
