import { randomString } from "functools-kit";

// env-переменные подставляются строками: "0"/"false" тоже должны выключать флаг
const parseBool = (value?: string) =>
    !!value && !["0", "false", "off", "no"].includes(String(value).toLowerCase());

/** Mock mode: view services call the `/api/v1/mock`, `markdown_mock`, `explorer_mock` mirrors */
export const CC_ENABLE_MOCK = parseBool(import.meta.env.CC_ENABLE_MOCK);

/** Page size of the client-side paginated tables */
export const CC_DEFAULT_LIMIT = import.meta.env.CC_DEFAULT_LIMIT
    ? parseInt(import.meta.env.CC_DEFAULT_LIMIT)
    : 25;

export const CC_SERVICE_NAME = "backtest-kit";

export const CC_USER_ID = randomString();

export const CC_CLIENT_ID = "ui";

/** Package name and version shown under the logo in the sidebar */
export const CC_PACKAGE_NAME = __PKG_NAME__;

export const CC_PACKAGE_VERSION = __PKG_VERSION__;

/** GitHub repository of the project and the core version it ships with (About page) */
export const CC_PACKAGE_REPOSITORY = __PKG_REPOSITORY__;

export const CC_CORE_VERSION = __CORE_VERSION__;

/** Width at or below which the mobile layout (drawer, bottom nav, sheets) is used */
export const CC_MOBILE_BREAKPOINT = 768;
