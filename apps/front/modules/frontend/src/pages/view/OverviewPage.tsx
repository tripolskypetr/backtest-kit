import { useMemo } from "react";
import { useParams } from "react-router-dom";

import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { useMode } from "../../app/useMode";
import { AppLink } from "../../app/AppLink";
import { DownloadIcon, RefreshIcon } from "../../app/icons";
import { useStorageSignals } from "../../hooks/useStorageSignals";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { downloadJson } from "../../utils/download";
import { getDailyPnl } from "../../utils/getDailyPnl";
import { SignalsView } from "./overview/SignalsView";
import { DailyPnlView } from "./overview/DailyPnlView";

type OverviewView = "signals" | "pnl";

/** Portfolio Overview: Signals and Daily PNL tabs over `storage_list/<mode>` */
export const OverviewPage = () => {
    const { view: viewParam } = useParams();
    const view: OverviewView = viewParam === "pnl" ? "pnl" : "signals";
    const isMobile = useIsMobile();
    const mode = useMode();

    usePageCrumbs(t("Portfolio Overview"), [t("Main"), t("Overview"), view === "pnl" ? t("Daily PNL") : t("Signals")]);

    const { data: rows, loading, error, reload } = useStorageSignals(mode);

    const subtitle = useMemo(() => {
        const modeLabel = mode === "live" ? t("live") : t("backtest");
        return view === "pnl"
            ? t("Realized PNL per day built from every closed position")
            : `${t("Closed signals of the")} ${modeLabel} ${t("dataset, grouped by symbol")}`;
    }, [mode, view]);

    const handleDownload = () => {
        if (!rows) {
            return;
        }
        if (view === "pnl") {
            downloadJson(getDailyPnl(rows), `daily-pnl-${mode}.json`);
            return;
        }
        downloadJson(rows, `signals-${mode}.json`);
    };

    const tabs = (
        <div className="tabs" role="tablist" style={isMobile ? undefined : { gap: 20, border: 0, overflow: "visible" }}>
            <AppLink to="/overview/signals" role="tab" aria-selected={view === "signals"} className={`tab${view === "signals" ? " on" : ""}`}>
                {t("Signals")}
            </AppLink>
            <AppLink to="/overview/pnl" role="tab" aria-selected={view === "pnl"} className={`tab${view === "pnl" ? " on" : ""}`}>
                {t("Daily PNL")}
            </AppLink>
        </div>
    );

    const actions = (
        <>
            <button className="btn" type="button" onClick={handleDownload} disabled={!rows} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <DownloadIcon />
                {t("Download JSON")}
            </button>
            <button className="btn p" type="button" onClick={() => void reload()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    return (
        <div className={`page${view === "signals" ? " page-fixed" : ""}`}>
            <TabbedPageHead title={t("Portfolio Overview")} subtitle={subtitle} tabs={tabs} actions={actions} />
            {loading && !rows && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {rows && (view === "pnl" ? <DailyPnlView rows={rows} mode={mode} /> : <SignalsView rows={rows} />)}
        </div>
    );
};

export default OverviewPage;
