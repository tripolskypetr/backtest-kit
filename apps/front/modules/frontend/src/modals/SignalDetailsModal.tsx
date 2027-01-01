import { useEffect, useMemo, useState } from "react";
import type { ICandleData, IStorageSignalRow, NotificationModel } from "backtest-kit";
import { TextInput } from "@mantine/core";
import dayjs from "dayjs";

import ioc from "../lib";
import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { useAsync } from "../hooks/useAsync";
import { useLazyMap } from "../hooks/useLazyMap";
import { CodeIcon, CopyIcon, PrintIcon, SearchIcon } from "../app/icons";
import { IconButton } from "../widgets/common/IconButton";
import { Chip, closeReasonTone, positionTone } from "../widgets/common/Chip";
import { Spinner } from "../widgets/common/Spinner";
import { ErrorView } from "../widgets/common/ErrorView";
import { Empty } from "../widgets/common/Empty";
import { TabBar } from "../widgets/common/TabBar";
import { FieldView } from "../widgets/fields/FieldView";
import { PositionPanels } from "../widgets/position/PositionPanels";
import { positionViewOfRow } from "../widgets/position/positionView";
import { SignalNotificationCard } from "../widgets/notification/SignalNotificationCard";
import { VirtualList } from "../widgets/common/VirtualList";
import { CandleChart, type ICandleMarker } from "../widgets/chart/CandleChart";
import { copyToClipboard } from "../utils/copyToClipboard";
import { downloadJson } from "../utils/download";
import { formatMinutes } from "../utils/formatMinutes";
import { formatMoney, formatNumber, formatPercent } from "../utils/format";
import { humanizeReason } from "../pages/view/overview/signalRow";
import { getMinutesInPosition } from "../pages/view/overview/signalRow";
import signal_fields from "../fields/signal_fields";
import { ModalFrame } from "./ModalFrame";
import { ModalMenu } from "./ModalMenu";
import { CandlePanel, describeMissingCandles, MOBILE_LIMIT } from "./CandlePanel";
import { exceedsCandleLimit, focusCandles, type ICandleFocus } from "../widgets/chart/focus";
import { Segments } from "../widgets/common/Segments";

interface ISignalDetailsModalProps {
    signalId: string;
    onBack?: () => void;
    onClose: () => void;
}

type Tab = "status" | "state" | "dividend" | "notifications" | "tf1m" | "tf15m" | "tf1h" | "tf1d";

const TIMEFRAMES = ["1m", "15m", "1h", "1d"] as const;

type Timeframe = (typeof TIMEFRAMES)[number];

interface IBundle {
    row: IStorageSignalRow;
    notifications: NotificationModel[];
}

/** Timeframe a tab draws: the status tab carries the chart of the timeframe picked on its card */
const tabTimeframe = (tab: Tab, statusTimeframe: Timeframe): Timeframe | null => {
    if (tab === "status") {
        return statusTimeframe;
    }
    return tab.startsWith("tf") ? (tab.slice(2) as Timeframe) : null;
};

/** Smallest timeframe the backend serves for the signal window (1m is refused past 5 000 candles) */
const defaultTimeframe = (focus: ICandleFocus | null): Timeframe => TIMEFRAMES.find((interval) => !exceedsCandleLimit(focus, interval)) || "1d";

/** Signal details: `storage_one` + `notification_filter` when it opens; `candles_signal` of a timeframe the first time its tab (or the status card) shows it */
export const SignalDetailsModal = ({ signalId, onBack, onClose }: ISignalDetailsModalProps) => {
    const isMobile = useIsMobile();
    const [tab, setTab] = useState<Tab>("status");
    const [search, setSearch] = useState("");
    const [searchOpen, setSearchOpen] = useState(false);
    const [statusPick, setStatusPick] = useState<Timeframe | null>(null);

    const { data, loading, error, reload } = useAsync<IBundle | null>(async () => {
        const [row, notifications] = await Promise.all([
            ioc.storageViewService.findSignalById(signalId),
            ioc.notificationViewService.findByFilter({ signalId }),
        ]);
        if (!row) {
            return null;
        }
        return { row, notifications };
    }, [signalId]);

    const candles = useLazyMap<Timeframe, ICandleData[]>((interval) => Promise.resolve(ioc.exchangeViewService.getSignalCandles(signalId, interval)));

    const row = data?.row || null;
    const view = useMemo(() => (row ? positionViewOfRow(row) : null), [row]);
    const reason = row?.status === "closed" ? row.closeReason : null;

    const levels = useMemo(
        () => (row ? [
            { price: row.priceTakeProfit, title: "TP", color: "#3DDC97" },
            { price: row.priceOpen, title: t("Entry"), color: "#7C8CFF" },
            { price: row.priceStopLoss, title: "SL", color: "#FF7B7B" },
        ] : []),
        [row],
    );

    const focus = useMemo<ICandleFocus | null>(
        () => (row ? { from: row.pendingAt || row.scheduledAt || row.createdAt, to: row.updatedAt } : null),
        [row],
    );

    const statusTimeframe = statusPick || defaultTimeframe(focus);
    const timeframe = tabTimeframe(tab, statusTimeframe);

    useEffect(() => {
        if (timeframe && data?.row) {
            candles.load(timeframe);
        }
    }, [timeframe, data, candles]);

    const markers = useMemo<ICandleMarker[]>(() => {
        if (!view || !row) {
            return [];
        }
        return [
            // Where the position was closed, coloured by the realised result
            ...(row.status === "closed" ? [{ timestamp: row.closeTimestamp, position: "aboveBar" as const, shape: "circle" as const, color: row.pnl.pnlPercentage >= 0 ? "#3DDC97" : "#FF7B7B", text: `${t("Exit")} ${formatPercent(row.pnl.pnlPercentage)}` }] : []),
            // entries[0] is the entry itself; every later one is an averaging rung
            ...view.entries.map((entry, index) => ({ timestamp: entry.timestamp, position: "belowBar" as const, shape: "circle" as const, color: index === 0 ? "#7C8CFF" : "#F5A524", text: index === 0 ? t("Entry") : `${t("DCA")} ${index}` })),
            ...view.partials.map((partial) => ({ timestamp: partial.timestamp, position: partial.type === "profit" ? ("aboveBar" as const) : ("belowBar" as const), shape: "square" as const, color: partial.type === "profit" ? "#3DDC97" : "#FF7B7B", text: `${partial.type === "profit" ? t("PP") : t("PL")} ${partial.percent}%` })),
            ...view.accruals.map((accrual) => ({ timestamp: accrual.timestamp, position: "aboveBar" as const, shape: "circle" as const, color: "#3DDC97", text: `${t("Dividend")} ${accrual.type === "cash" ? `${accrual.amount}$` : accrual.amount}` })),
        ];
    }, [view, row]);

    const statusEntry = candles.get(statusTimeframe);
    const statusCandles = useMemo(
        () => (statusEntry?.data ? (isMobile ? focusCandles(statusEntry.data, focus, MOBILE_LIMIT[statusTimeframe] || 40) : statusEntry.data) : []),
        [statusEntry?.data, isMobile, focus, statusTimeframe],
    );

    const markdown = () => (row ? ioc.markdownHelperService.buildMarkdownFromFields(signal_fields, row) : "");

    const handlePrint = async () => {
        if (row) {
            await ioc.markdownHelperService.printFields(signal_fields, row, `signal-${row.id}.pdf`);
        }
    };

    const handleCopy = async () => {
        if (row && (await copyToClipboard(markdown()))) {
            ioc.alertService.notify(t("Copied!"));
        }
    };

    const tabs = (
        <div className="modal-tabs">
            <TabBar<Tab>
                value={tab}
                onChange={setTab}
                padding={10}
                style={{ border: 0, margin: 0, padding: 0, gap: "0 6px" }}
                tabs={[
                    { key: "status", label: t("Signal status") },
                    { key: "state", label: t("Signal state") },
                    { key: "dividend", label: t("Dividend") },
                    { key: "notifications", label: t("Notifications") },
                    { key: "tf1m", label: `${t("Timeframe")} 1m` },
                    { key: "tf15m", label: `${t("Timeframe")} 15m` },
                    { key: "tf1h", label: `${t("Timeframe")} 1h` },
                    { key: "tf1d", label: `${t("Timeframe")} 1d` },
                ]}
            />
        </div>
    );

    const renderStatus = () => {
        if (!row || !view || !data) {
            return null;
        }
        const minutes = getMinutesInPosition(row);
        const entry = candles.get(statusTimeframe);
        const renderChart = () => {
            if (entry?.error) {
                return <ErrorView error={entry.error} onRetry={() => candles.load(statusTimeframe, true)} />;
            }
            if (!entry?.data) {
                return <Spinner fill />;
            }
            if (!entry.data.length) {
                return <Empty>{describeMissingCandles(statusTimeframe, focus)}</Empty>;
            }
            return <CandleChart candles={statusCandles} levels={levels} markers={markers} focus={focus} padBars={isMobile ? 3 : 20} height={isMobile ? 220 : 260} />;
        };
        const chart = (
            <div className="card" style={{ padding: isMobile ? "12px 14px" : "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Current status")}</span>
                    <Chip tone={positionTone(row.position)} mono>{row.position.toUpperCase()}</Chip>
                    <Chip>{t(row.status)}</Chip>
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-2)" }}>{formatMinutes(minutes)}</span>
                    <span style={{ flex: 1 }} />
                    <Segments compact ariaLabel={t("Timeframe")} value={statusTimeframe} onChange={setStatusPick} items={TIMEFRAMES.map((interval) => ({ key: interval, label: interval }))} />
                </div>
                <div style={{ minHeight: isMobile ? 220 : 260, display: "flex", flexDirection: "column" }}>{renderChart()}</div>
            </div>
        );
        return <PositionPanels view={view} chart={chart} />;
    };

    const renderDividend = () => {
        if (!view) {
            return null;
        }
        const cash = view.accruals.reduce((sum, accrual) => sum + (accrual.type === "cash" ? accrual.amount : 0), 0);
        const asset = view.accruals.reduce((sum, accrual) => sum + (accrual.type === "asset" ? accrual.amount : 0), 0);
        const total = [cash ? `${formatMoney(cash, 2, false)} ${t("cash")}` : "", asset ? `${asset} ${t("asset")}` : ""].filter(Boolean).join(" · ");
        return (
            <>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Accruals")}</span>
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>
                        {view.accruals.length} {view.accruals.length === 1 ? t("record") : t("records")}{total ? ` · ${t("total")} ${total}` : ""}
                    </span>
                </div>
                {view.accruals.length ? (
                    <div className="card scroll-x">
                        <table className="t" style={{ minWidth: isMobile ? 560 : 720 }}>
                            <thead>
                                <tr>
                                    <th style={{ width: "6%" }}>#</th>
                                    <th style={{ width: "14%" }}>{t("Accrual type")}</th>
                                    <th style={{ width: "30%" }}>{t("Note")}</th>
                                    <th style={{ width: "16%" }}>{t("Amount")}</th>
                                    <th style={{ width: "16%" }}>{t("Price")}</th>
                                    <th style={{ width: "18%" }}>{t("Timestamp")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {view.accruals.map((accrual, index) => (
                                    <tr key={index}>
                                        <td className="mono">{index + 1}</td>
                                        <td><Chip tone={accrual.type === "cash" ? "profit" : "accent"}>{accrual.type}</Chip></td>
                                        <td>{accrual.note || "—"}</td>
                                        <td className="mono">{accrual.type === "cash" ? formatNumber(accrual.amount, 8) : accrual.amount}</td>
                                        <td className="mono">{formatNumber(accrual.currentPrice)} $</td>
                                        <td className="mono">{dayjs(accrual.timestamp).format("DD.MM.YYYY HH:mm")}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <Empty>{t("No accruals")}</Empty>
                )}
            </>
        );
    };

    const renderNotifications = () => {
        if (!data) {
            return null;
        }
        return (
            <>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{t("Notifications of this signal")}</span>
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{data.notifications.length} {t("events")}</span>
                </div>
                {data.notifications.length ? (
                    <VirtualList
                        items={data.notifications}
                        itemKey={(item) => item.id}
                        estimateSize={isMobile ? 360 : 150}
                        gap={10}
                        renderItem={(item) => <SignalNotificationCard item={item} onClick={(entry) => ioc.modalService.pickNotification(entry.id)} />}
                    />
                ) : (
                    <Empty>{t("No notifications")}</Empty>
                )}
            </>
        );
    };

    const renderBody = () => {
        if (loading && !data) {
            return <Spinner fill />;
        }
        if (error) {
            return <ErrorView error={error} onRetry={() => void reload()} />;
        }
        if (!row) {
            return <Empty>{t("Signal not found")}</Empty>;
        }
        switch (tab) {
            case "status":
                return renderStatus();
            case "state":
                return (
                    <>
                        {searchOpen && (
                            <TextInput leftSection={<SearchIcon size={16} />} placeholder={t("Search fields")} value={search} onChange={(event) => setSearch(event.currentTarget.value)} autoFocus />
                        )}
                        <FieldView fields={signal_fields} data={row} search={search} />
                    </>
                );
            case "dividend":
                return renderDividend();
            case "notifications":
                return renderNotifications();
            default: {
                const interval = timeframe || "1m";
                const entry = candles.get(interval);
                return (
                    <CandlePanel
                        symbol={row.symbol}
                        interval={interval}
                        candles={entry?.data ?? null}
                        error={entry?.error}
                        onRetry={() => candles.load(interval, true)}
                        levels={levels}
                        markers={markers}
                        focus={focus}
                    />
                );
            }
        }
    };

    return (
        <ModalFrame
            title={t("Signal details")}
            subtitle={row ? `${row.symbol} · ${row.strategyName} · ${row.id}` : signalId}
            chips={row && (
                <>
                    <Chip tone={positionTone(row.position)} mono>{row.position.toUpperCase()}</Chip>
                    <Chip tone={closeReasonTone(reason)}>{reason ? humanizeReason(reason) : t(row.status)}</Chip>
                </>
            )}
            actions={
                <>
                    <IconButton label={t("Print")} disabled={!row} onClick={() => void handlePrint()}><PrintIcon /></IconButton>
                    <IconButton label={t("Search fields")} disabled={!row} onClick={() => { setTab("state"); setSearchOpen((value) => !value); }}><SearchIcon /></IconButton>
                    <IconButton label={t("Copy")} disabled={!row} onClick={() => void handleCopy()}><CopyIcon /></IconButton>
                </>
            }
            menu={
                <ModalMenu
                    ghost={isMobile}
                    items={[
                        { label: t("Print"), icon: <PrintIcon size={16} />, onClick: () => void handlePrint() },
                        { label: t("Search fields"), icon: <SearchIcon size={16} />, onClick: () => { setTab("state"); setSearchOpen(true); } },
                        { label: t("Copy markdown"), icon: <CopyIcon size={16} />, onClick: () => void handleCopy() },
                        { label: t("Download JSON"), icon: <CodeIcon size={16} />, onClick: () => row && downloadJson(row, `signal-${row.id}.json`) },
                    ]}
                />
            }
            tabs={tabs}
            onBack={onBack}
            onClose={onClose}
        >
            {renderBody()}
        </ModalFrame>
    );
};

export default SignalDetailsModal;
