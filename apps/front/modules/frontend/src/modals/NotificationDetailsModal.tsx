import { useEffect, useMemo, useState } from "react";
import type { ICandleData, NotificationModel } from "backtest-kit";
import { TextInput } from "@mantine/core";
import dayjs from "dayjs";

import ioc from "../lib";
import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { useAsync } from "../hooks/useAsync";
import { useLazyMap } from "../hooks/useLazyMap";
import { CodeIcon, CopyIcon, PrintIcon, SearchIcon } from "../app/icons";
import { IconButton } from "../widgets/common/IconButton";
import { Chip, positionTone } from "../widgets/common/Chip";
import { Spinner } from "../widgets/common/Spinner";
import { ErrorView } from "../widgets/common/ErrorView";
import { Empty } from "../widgets/common/Empty";
import { TabBar } from "../widgets/common/TabBar";
import { FieldView } from "../widgets/fields/FieldView";
import { getNotificationColor, getNotificationFacts, getNotificationIcon, getNotificationPosition, getNotificationTimestamp } from "../widgets/notification/notificationMeta";
import { copyToClipboard } from "../utils/copyToClipboard";
import { downloadJson } from "../utils/download";
import { formatPercent } from "../utils/format";
import { notificationViewOf } from "../fields/notificationFields";
import { ModalFrame } from "./ModalFrame";
import { ModalMenu } from "./ModalMenu";
import { CandlePanel } from "./CandlePanel";
import type { ICandleFocus } from "../widgets/chart/focus";

interface INotificationDetailsModalProps {
    notificationId: string;
    onBack?: () => void;
    onClose: () => void;
}

type Tab = "event" | "tf1m" | "tf15m" | "tf1h" | "tf1d";

const TIMEFRAMES = ["1m", "15m", "1h", "1d"] as const;

type Timeframe = (typeof TIMEFRAMES)[number];

const stringField = (item: NotificationModel, key: string): string | null => {
    const value = (item as unknown as Record<string, unknown>)[key];
    return typeof value === "string" ? value : null;
};

/** Notification details: `notification_one` when it opens; `candles_point` (backtest) or `candles_live` of a timeframe the first time its tab is shown */
export const NotificationDetailsModal = ({ notificationId, onBack, onClose }: INotificationDetailsModalProps) => {
    const isMobile = useIsMobile();
    const [tab, setTab] = useState<Tab>("event");
    const [search, setSearch] = useState("");
    const [searchOpen, setSearchOpen] = useState(false);

    const { data, loading, error, reload } = useAsync<NotificationModel | null>(() => ioc.notificationViewService.getOne(notificationId), [notificationId]);

    const item = data || null;

    const candles = useLazyMap<Timeframe, ICandleData[]>((interval) => {
        if (!item) {
            return Promise.resolve([]);
        }
        const symbol = stringField(item, "symbol");
        const exchangeName = stringField(item, "exchangeName");
        const signalId = stringField(item, "signalId");
        const at = getNotificationTimestamp(item);
        const backtest = "backtest" in item ? !!item.backtest : false;
        if (backtest && symbol && exchangeName && at) {
            return ioc.exchangeViewService.getPointCandles({ currentTime: at, interval, symbol, exchangeName });
        }
        if (signalId) {
            return Promise.resolve(ioc.exchangeViewService.getLiveCandles(signalId, interval));
        }
        return Promise.resolve([]);
    });
    const timeframe: Timeframe | null = tab.startsWith("tf") ? (tab.slice(2) as Timeframe) : null;

    useEffect(() => {
        if (timeframe && item) {
            candles.load(timeframe);
        }
    }, [timeframe, item, candles]);
    const view = useMemo(() => (item ? notificationViewOf(item.type) : null), [item]);
    const facts = item ? getNotificationFacts(item) : null;
    const position = item ? getNotificationPosition(item) : null;
    const symbol = item ? stringField(item, "symbol") || "" : "";

    const levels = useMemo(
        () => (facts ? [
            ...(facts.takeProfit != null ? [{ price: facts.takeProfit, title: "TP", color: "#3DDC97" }] : []),
            ...(facts.entry != null ? [{ price: facts.entry, title: t("Entry"), color: "#7C8CFF" }] : []),
            ...(facts.stopLoss != null ? [{ price: facts.stopLoss, title: "SL", color: "#FF7B7B" }] : []),
        ] : []),
        [facts],
    );

    const markdown = () => (item && view ? ioc.markdownHelperService.buildMarkdownFromFields(view.fields, item) : "");

    const handlePrint = async () => {
        if (item && view) {
            await ioc.markdownHelperService.printFields(view.fields, item, `notification-${item.id}.pdf`);
        }
    };

    const handleCopy = async () => {
        if (item && (await copyToClipboard(markdown()))) {
            ioc.alertService.notify(t("Copied!"));
        }
    };

    const timestamp = item ? getNotificationTimestamp(item) : null;
    const focus = useMemo<ICandleFocus | null>(() => (timestamp ? { from: timestamp, to: timestamp } : null), [timestamp]);

    const tabs = view && (
        <div className="modal-tabs">
            <TabBar<Tab>
                value={tab}
                onChange={setTab}
                padding={10}
                style={{ border: 0, margin: 0, padding: 0, gap: "0 6px" }}
                tabs={[
                    { key: "event", label: view.tab },
                    { key: "tf1m", label: `${t("Timeframe")} 1m` },
                    { key: "tf15m", label: `${t("Timeframe")} 15m` },
                    { key: "tf1h", label: `${t("Timeframe")} 1h` },
                    { key: "tf1d", label: `${t("Timeframe")} 1d` },
                ]}
            />
        </div>
    );

    const renderBody = () => {
        if (loading && !data) {
            return <Spinner fill />;
        }
        if (error) {
            return <ErrorView error={error} onRetry={() => void reload()} />;
        }
        if (!item || !view) {
            return <Empty>{t("Notification not found")}</Empty>;
        }
        if (tab === "event") {
            return (
                <>
                    {searchOpen && (
                        <TextInput leftSection={<SearchIcon size={16} />} placeholder={t("Search fields")} value={search} onChange={(event) => setSearch(event.currentTarget.value)} autoFocus />
                    )}
                    <FieldView fields={view.fields} data={item} search={search} />
                </>
            );
        }
        const interval = timeframe || "1m";
        const entry = candles.get(interval);
        return (
            <CandlePanel
                symbol={symbol}
                interval={interval}
                candles={entry?.data ?? null}
                error={entry?.error}
                onRetry={() => candles.load(interval, true)}
                levels={levels}
                focus={focus}
            />
        );
    };

    return (
        <ModalFrame
            title={view ? view.title : t("Notification details")}
            subtitle={item ? `${item.type} · ${item.id}${timestamp ? ` · ${dayjs(timestamp).format("DD.MM.YYYY HH:mm")}` : ""}` : notificationId}
            icon={item && (
                <span style={{ display: "inline-flex", width: 28, height: 28, borderRadius: 8, background: "var(--raised)", color: getNotificationColor(item), alignItems: "center", justifyContent: "center", flex: "0 0 28px" }}>
                    {getNotificationIcon(item)}
                </span>
            )}
            chips={item && (
                <>
                    {position && <Chip tone={positionTone(position)} mono>{position.toUpperCase()}</Chip>}
                    {facts?.pnl != null && <Chip tone={facts.pnl < 0 ? "loss" : "profit"} mono>{formatPercent(facts.pnl)}</Chip>}
                </>
            )}
            actions={
                <>
                    <IconButton label={t("Print")} disabled={!item} onClick={() => void handlePrint()}><PrintIcon /></IconButton>
                    <IconButton label={t("Search fields")} disabled={!item} onClick={() => { setTab("event"); setSearchOpen((value) => !value); }}><SearchIcon /></IconButton>
                    <IconButton label={t("Copy")} disabled={!item} onClick={() => void handleCopy()}><CopyIcon /></IconButton>
                </>
            }
            menu={
                <ModalMenu
                    ghost={isMobile}
                    items={[
                        { label: t("Print"), icon: <PrintIcon size={16} />, onClick: () => void handlePrint() },
                        { label: t("Search fields"), icon: <SearchIcon size={16} />, onClick: () => { setTab("event"); setSearchOpen(true); } },
                        { label: t("Copy markdown"), icon: <CopyIcon size={16} />, onClick: () => void handleCopy() },
                        { label: t("Download JSON"), icon: <CodeIcon size={16} />, onClick: () => item && downloadJson(item, `notification-${item.id}.json`) },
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

export default NotificationDetailsModal;
