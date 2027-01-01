import { MantineProvider } from "@mantine/core";
import { RouterProvider } from "react-router-dom";

import { router } from "../router";
import { useLocale } from "../i18n";
import { mantineTheme, cssVariablesResolver } from "../theme/mantine";
import { ErrorBoundary } from "./ErrorBoundary";

/** Remounts the tree when the language changes so every t() re-evaluates */
export const Root = () => {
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

export default Root;
