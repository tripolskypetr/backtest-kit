import { useEffect, useMemo, useState } from "react";
import { Select } from "@mantine/core";

import ioc from "../../../lib";
import { t } from "../../../i18n";
import { useIsMobile } from "../../../app/useIsMobile";
import { useAsync } from "../../../hooks/useAsync";
import { BackIcon, DownloadIcon, PauseIcon, PlayIcon, RefreshIcon, ArrowDownIcon, RepeatIcon, ExitIcon } from "../../../app/icons";
import { TabbedPageHead } from "../../../widgets/common/TabbedPageHead";
import { IconButton } from "../../../widgets/common/IconButton";
import { Spinner } from "../../../widgets/common/Spinner";
import { ErrorView } from "../../../widgets/common/ErrorView";
import { downloadJson } from "../../../utils/download";
import { formatNumber } from "../../../utils/format";
import type { ControlStatusModel } from "../../../model/ControlStatus.model";
import type { ISymbolData } from "../../../lib/services/global/SymbolGlobalService";
import { RecordView } from "./RecordView";

interface IControlViewProps {
    symbol: string;
    strategyName: string;
    exchangeName: string;
    /** Every symbol the engine knows: the operator picks the one to act on */
    symbols: string[];
    symbolMap?: Record<string, ISymbolData> | null;
    onSymbol: (symbol: string) => void;
    onBack: () => void;
}

/** Manual Control of one symbol: average price, four wizards, pause switch and the strategy status record; a position is not required */
export const ControlView = ({ symbol, strategyName, exchangeName, symbols, symbolMap, onSymbol, onBack }: IControlViewProps) => {
    const isMobile = useIsMobile();
    const [search, setSearch] = useState("");
    const context = { symbol, strategyName, exchangeName };
    const strategyContext = { strategyName, exchangeName };

    const { data, loading, error, reload } = useAsync<{ status: ControlStatusModel; price: number; paused: boolean }>(async () => {
        const [status, price, paused] = await Promise.all([
            ioc.controlViewService.getStrategyStatus(symbol, strategyContext),
            ioc.controlViewService.getAveragePrice(symbol, strategyContext),
            ioc.pauseViewService.getPaused(symbol, strategyContext),
        ]);
        return { status, price, paused };
    }, [symbol, strategyName, exchangeName]);

    const symbolOptions = useMemo(
        () => symbols.map((item) => ({ value: item, label: symbolMap?.[item]?.displayName ? `${symbolMap[item].displayName} · ${item}` : item })),
        [symbols, symbolMap],
    );

    const symbolSelect = (
        <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="k">{t("Symbol")}</span>
            <Select
                data={symbolOptions}
                value={symbol || null}
                onChange={(value) => value && value !== symbol && onSymbol(value)}
                allowDeselect={false}
                searchable
                styles={{
                    input: { height: 44, minWidth: isMobile ? undefined : 200, borderRadius: 8, borderColor: "var(--border-2)", background: isMobile ? "var(--panel)" : "var(--panel-2)", fontWeight: 500, fontSize: 13 },
                }}
            />
        </label>
    );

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
        await ioc.pauseViewService.setPaused(symbol, strategyContext, !data.paused);
        ioc.alertService.notify(data.paused ? t("Trading resumed") : t("Trading paused"));
        await reload();
    };

    const actions = isMobile ? (
        <>
            <button className="btn" type="button" onClick={onBack} style={{ flex: 1, justifyContent: "center" }}>
                <BackIcon />
                {t("Back to status")}
            </button>
            <IconButton label={t("Download JSON")} onClick={() => data && downloadJson(data.status, `control-${symbol}.json`)}>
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
            <IconButton label={t("Download JSON")} onClick={() => data && downloadJson(data.status, `control-${symbol}.json`)}>
                <DownloadIcon />
            </IconButton>
            <button className="btn p" type="button" onClick={() => void handleRefresh()}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    // Averaging, breakeven and close act on the pending position; without one only Open makes sense
    const hasPosition = !!data?.status.pendingSignal;
    const noPositionHint = hasPosition ? undefined : t("No pending position for this symbol");

    const wizards = (
        <>
            <button className="btn" type="button" style={{ color: "var(--profit)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickOpenPending(context)}>
                <PlayIcon />
                {t("Open position")}
            </button>
            <button className="btn" type="button" disabled={!hasPosition} title={noPositionHint} style={{ color: "var(--warn)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickAverageBuy(context)}>
                <ArrowDownIcon />
                {isMobile ? t("Averaging") : t("Commit averaging")}
            </button>
            <button className="btn" type="button" disabled={!hasPosition} title={noPositionHint} style={{ color: "var(--long)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickBreakeven(context)}>
                <RepeatIcon />
                {isMobile ? t("Breakeven") : t("Commit breakeven")}
            </button>
            <button className="btn" type="button" disabled={!hasPosition} title={noPositionHint} style={{ color: "var(--loss)", ...(isMobile ? { justifyContent: "center" } : {}) }} onClick={() => ioc.modalService.pickClosePending(context)}>
                <ExitIcon />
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
                subtitle={`${t("Operator panel for")} ${symbol} · ${strategyName} — ${t("open, average, breakeven or close the position by hand")}`}
                tabs={null}
                actions={actions}
            />
            {loading && !data && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {data && (
                <>
                    {isMobile ? (
                        <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
                            {symbolSelect}
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}>
                                    <span className="k">{t("Avg price")} {symbol}</span>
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
                            {symbolSelect}
                            <span style={{ display: "flex", flexDirection: "column", gap: 2, marginRight: 8 }}>
                                <span className="k">{t("Avg price")} {symbol}</span>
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
