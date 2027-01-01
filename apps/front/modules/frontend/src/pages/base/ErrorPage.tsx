import { useEffect, useState } from "react";

import ioc from "../../lib";
import { t } from "../../i18n";
import { RefreshIcon, HomeIcon } from "../../app/icons";

/** Shown after an unhandled error; the message comes from ErrorService */
export const ErrorPage = () => {
    const [error, setError] = useState<Error | null>(() => ioc.errorService.lastError);

    useEffect(() => ioc.errorService.errorSubject.subscribe(setError), []);

    return (
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
            <div className="card" style={{ width: "100%", maxWidth: 560, padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
                <span className="k">{t("Error")}</span>
                <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>
                    {t("An error occurred")}
                </h1>
                {error && (
                    <span className="mono muted" style={{ fontSize: 12.5, wordBreak: "break-word" }}>
                        {error.message}
                    </span>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button className="btn p" type="button" onClick={() => window.location.reload()}>
                        <RefreshIcon />
                        {t("Reload page")}
                    </button>
                    <button className="btn" type="button" onClick={() => ioc.routerService.push("/main")}>
                        <HomeIcon />
                        {t("Home")}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ErrorPage;
