import { useEffect, useState } from "react";

import ioc from "../../lib";
import { t } from "../../i18n";
import { RefreshIcon } from "../../app/icons";

/**
 * Shown after an unhandled error (the original "Data is outdated" screen):
 * the reload starts the application over from the main page.
 */
export const ErrorPage = () => {
    const [error, setError] = useState<Error | null>(() => ioc.errorService.lastError);
    const online = navigator.onLine;

    useEffect(() => ioc.errorService.errorSubject.subscribe(setError), []);

    const handleReload = () => {
        window.location.assign(ioc.routerService.withSearch("/main"));
    };

    return (
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
            <div className="card" style={{ width: "100%", maxWidth: 560, padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
                <span className="k">{t("Error")}</span>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>
                    {online ? t("Data is outdated. Please refresh the page") : t("Disconnected from server")}
                </h1>
                {error && (
                    <span className="mono muted" style={{ fontSize: 12.5, wordBreak: "break-word" }}>
                        {error.message}
                    </span>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button className="btn p" type="button" onClick={handleReload}>
                        <RefreshIcon />
                        {online ? t("Reload page") : t("Reconnect")}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ErrorPage;
