import "@mantine/core/styles.css";
import "./theme/tokens.css";
import "./theme/global.css";
import "./theme/mantine.css";

import "./config/dayjs";

import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { RouterProvider } from "react-router-dom";

import ioc from "./lib";
import { router } from "./router";
import { useLocale } from "./i18n";
import { mantineTheme, cssVariablesResolver } from "./theme/mantine";
import { ErrorBoundary } from "./app/ErrorBoundary";

ioc.routerService.attach(router);

/** Remounts the tree when the language changes so every t() re-evaluates */
const Root = () => {
    const locale = useLocale();
    return (
        <ErrorBoundary>
            <MantineProvider
                key={locale}
                theme={mantineTheme}
                forceColorScheme="dark"
                cssVariablesResolver={cssVariablesResolver}
            >
                <RouterProvider router={router} />
            </MantineProvider>
        </ErrorBoundary>
    );
};

createRoot(document.getElementById("root")!).render(<Root />);
