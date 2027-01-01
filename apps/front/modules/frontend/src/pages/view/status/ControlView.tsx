import { useEffect, useState } from "react";

import ioc from "../../../lib";
import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { useAsync } from "../../../hooks/useAsync";
import { BackIcon, DownloadIcon, PauseIcon, PlayIcon, RefreshIcon, ArrowDownIcon, RepeatIcon, CloseIcon } from "../../../app/icons";
import { TabbedPageHead } from "../../../widgets/common/TabbedPageHead";
import { IconButton } from "../../../widgets/common/IconButton";
import { Spinner } from "../../../widgets/common/Spinner";
import { ErrorView } from "../../../widgets/common/ErrorView";
import { Empty } from "../../../widgets/common/Empty";
import { downloadJson } from "../../../utils/download";
import { formatNumber } from "../../../utils/format";
import type { IStatusRow } from "../../../model/StatusRow.model";
import type { ControlStatusModel } from "../../../model/ControlStatus.model";
import { RecordView } from "./RecordView";

interface IControlViewProps {
    row: IStatusRow;
    onBack: () => void;
}

/** Manual Control: average price, four wizards, pause switch and the strategy status record */
export const ControlView = ({ row, onBack }: IControlViewProps) => {
    const isMobile = useIsMobile();
    const [search, setSearch] = useState("");
    const context = { symbol: row.symbol, strategyName: row.strategyName, exchangeName: row.exchangeName };
    const strategyContext = { strategyName: row.strategyName, exchangeName: row.exchangeName };

    const { data, loading, error, reload } = useAsync<{ status: ControlStatusModel; price: number; paused: boolean } | null>(async () => {
        const runtime = await ioc.runtimeViewService.getRuntimeInfo();
        if (runtime.backtest) {
            return null;
        }
        const [status, price, paused] = await Promise.all([
            ioc.controlViewService.getStrategyStatus(row.symbol, strategyContext),
            ioc.controlViewService.getAveragePrice(row.symbol, strategyContext),
            ioc.pauseViewService.getPaused(row.symbol, strategyContext),
        ]);
        return { status, price, paused };
    }, [row.id]);

    const handleRefresh = async () => {
        ioc.controlViewService.getStrategyStatus.clear();
        ioc.controlViewService.getAveragePrice.clear();
        await reload();
    };

    // A closed wizard means a commit may have happened: re-read the strategy status
    useEffect(
        () =>
            ioc.modalService.stackSubject.subscribe((stack) => {
                if (!stack.length) {
                    void reload();
                }
            }),
        [reload],
    );

    const handlePause = async () => {
        if (!data) {
            return;
        }
        await ioc.pauseViewService.setPaused(row.symbol, strategyContext, !data.paused);
        ioc.alertService.notify(data.paused ? t("Trading resumed") : t("Trading paused"));
        await reload();
    };

    const actions = isMobile ? (
        <>
            <button className="btn" type="button" onClick={onBack} style={{ flex: 1, justifyContent: "center" }}>
                <BackIcon />
                {t("Back to status")}
            </button>
            <IconButton label={t("Download JSON")} onClick={() => data && downloadJson(data.status, `control-${row.symbol}.json`)}>
                <DownloadIcon />
            </IconButton>
            <IconButton label={t("Refresh")} onClick={() => void handleRefresh()}>
                <RefreshIcon />
            </IconButton>
        </>
    ) : (
        <>
            <button className="btn" type="button" onClick={onBack}>
                <BackIcon />
                {t("Back to status")}
            </button>
            <IconButton label={t("Download JSON")} onClick={() => data && downloadJson(data.status, `control-${row.symbol}.json`)}>
                <DownloadIcon />
            </IconButton>
            <button className="btn p" type="button" onClick={() => void handleRefresh()}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    const wizards = (
        <>
            <button className="btn" type="button" style={{ color: "var(--profit)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickOpenPending(context)}>
                <PlayIcon />
                {t("Open position")}
            </button>
            <button className="btn" type="button" style={{ color: "var(--warn)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickAverageBuy(context)}>
                <ArrowDownIcon />
                {isMobile ? t("Averaging") : t("Commit averaging")}
            </button>
            <button className="btn" type="button" style={{ color: "var(--long)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickBreakeven(context)}>
                <RepeatIcon />
                {isMobile ? t("Breakeven") : t("Commit breakeven")}
            </button>
            <button className="btn" type="button" style={{ color: "var(--loss)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickClosePending(context)}>
                <CloseIcon />
                {t("Close position")}
            </button>
        </>
    );

    const pauseState = data && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: isMobile ? 6 : 8, fontSize: isMobile ? 12 : 12.5, color: "var(--text-2)" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: data.paused ? "var(--warn)" : "var(--profit)" }} />
            {data.paused ? t("Trading paused") : t("Trading active")}
        </span>
    );

    return (
        <div className="page">
            <TabbedPageHead
                title={t("Manual Control")}
                subtitle={`${t("Operator panel for")} ${row.symbol} · ${row.strategyName} — ${t("open, average, breakeven or close the position by hand")}`}
                tabs={null}
                actions={actions}
            />
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {!loading && !error && data === null && <Empty>{t("Manual control is available in live mode only")}</Empty>}
            {data && (
                <>
                    {isMobile ? (
                        <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}>
                                    <span className="k">{t("Avg price")} {row.symbol}</span>
                                    <span className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{formatNumber(data.price)} $</span>
                                </span>
                                {pauseState}
                                <IconButton label={data.paused ? t("Resume") : t("Pause")} onClick={() => void handlePause()}>
                                    {data.paused ? <PlayIcon /> : <PauseIcon />}
                                </IconButton>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>{wizards}</div>
                        </div>
                    ) : (
                        <div className="card" style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                            <span style={{ display: "flex", flexDirection: "column", gap: 2, marginRight: 8 }}>
                                <span className="k">{t("Avg price")} {row.symbol}</span>
                                <span className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{formatNumber(data.price)} $</span>
                            </span>
                            {wizards}
                            <span style={{ flex: 1 }} />
                            {pauseState}
                            <button className="btn" type="button" onClick={() => void handlePause()}>
                                {data.paused ? <PlayIcon /> : <PauseIcon />}
                                {data.paused ? t("Resume") : t("Pause")}
                            </button>
                        </div>
                    )}
                    <RecordView record={data.status.strategyInfo} search={search} onSearch={setSearch} />
                </>
            )}
        </div>
    );
};

export default ControlView;
