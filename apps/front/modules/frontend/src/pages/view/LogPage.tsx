import { useMemo, useState } from "react";
import type { ILogEntry } from "backtest-kit";
import dayjs from "dayjs";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { useMode } from "../../app/useMode";
import { DownloadIcon, RefreshIcon, SearchIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { usePagedList } from "../../hooks/usePagedList";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { VirtualList } from "../../widgets/common/VirtualList";
import { downloadJson } from "../../utils/download";
import { LOG_LEVELS, formatArgs, isOfDataset, levelColor, matchesQuery, type LogLevel } from "./logs/logLevels";
import { LogsLevelDialog, LogsSearchDialog } from "./logs/LogDialogs";

/** The backend keeps this many newest entries */
const KEPT_ENTRIES = 1000;
/** Rows revealed per page */
const PAGE = 50;

const COLUMNS = "150px 64px minmax(0, 1fr)";

/** System Logs: `log_list` of the header dataset newest first, keyword / regex search, level filter, offset pages in a windowed list */
export const LogPage = () => {
    const isMobile = useIsMobile();
    const mode = useMode();
    const [query, setQuery] = useState("");
    const [level, setLevel] = useState<LogLevel | "all">("all");
    const [searchOpen, setSearchOpen] = useState(false);
    const [levelOpen, setLevelOpen] = useState(false);

    const levelLabel = level === "all" ? t("All levels") : t(LOG_LEVELS.find((entry) => entry.key === level)?.label || level);
    usePageCrumbs(t("System Logs"), [t("Main"), t("Logs"), levelLabel]);

    const { data, loading, error, reload } = useAsync<ILogEntry[]>(() => ioc.logViewService.getList());

    const entries = useMemo(() => {
        const rows = [...(data || [])].sort((a, b) => b.timestamp - a.timestamp);
        return rows.filter((entry) => isOfDataset(entry, mode) && (level === "all" || entry.type === level) && matchesQuery(entry, query));
    }, [data, mode, level, query]);

    const { items, total, hasMore, more } = usePagedList(entries, PAGE);

    const chipStyle = (active: boolean) =>
        active ? { background: "var(--raised)", borderColor: "var(--border-3)", color: "#fff" } : undefined;

    const chips = (
        <>
            <button className="btn" type="button" style={chipStyle(level === "all")} onClick={() => setLevel("all")}>
                {t("All")}
            </button>
            {LOG_LEVELS.map((entry) => (
                <button
                    key={entry.key}
                    className="btn"
                    type="button"
                    style={chipStyle(level === entry.key)}
                    onClick={() => (entry.key === "agent" ? setLevelOpen(true) : setLevel(entry.key))}
                >
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: entry.color }} />
                    {t(entry.label)}
                </button>
            ))}
        </>
    );

    const actions = (
        <>
            <button className="btn" type="button" onClick={() => data && downloadJson(entries, "logs.json")} disabled={!data} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <DownloadIcon />
                {t("Download JSON")}
            </button>
            <button className="btn p" type="button" onClick={() => void reload()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
                <RefreshIcon />
                {t("Refresh")}
            </button>
        </>
    );

    const dialogs = (
        <>
            {searchOpen && <LogsSearchDialog value={query} onSubmit={setQuery} onClose={() => setSearchOpen(false)} />}
            {levelOpen && <LogsLevelDialog value={level} onSubmit={setLevel} onClose={() => setLevelOpen(false)} />}
        </>
    );

    const placeholder = t("Keyword or /regex/ — topic and arguments");

    const footer = (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 16px", borderTop: "1px solid var(--border)", fontSize: 12.5, color: "var(--text-2)" }}>
            <span>
                {hasMore ? `${t("Scroll to load more")} · ` : ""}
                {items.length} {t("of")} {total} {t("entries")}
            </span>
            <span>{t("Newest")} {KEPT_ENTRIES} {t("entries are kept")}</span>
        </div>
    );

    const renderMobileRow = (entry: ILogEntry) => (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "10px 14px", borderBottom: "1px solid var(--border-row)" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="mono" style={{ color: levelColor(entry.type), fontWeight: 700, fontSize: 10.5, letterSpacing: "0.04em", width: 42, flex: "0 0 42px" }}>{entry.type.toUpperCase()}</span>
                <span style={{ fontWeight: 600, fontSize: 13, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.topic}</span>
                <span className="mono" style={{ color: "var(--text-3)", fontSize: 11, whiteSpace: "nowrap" }}>{dayjs(entry.timestamp).format("DD.MM HH:mm:ss")}</span>
            </span>
            <span className="mono" style={{ color: "var(--text-2)", fontSize: 11.5, whiteSpace: "pre-wrap", wordBreak: "break-word", paddingLeft: 50 }}>{formatArgs(entry.args)}</span>
        </div>
    );

    const renderDesktopRow = (entry: ILogEntry) => (
        <div style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: 14, alignItems: "start", padding: "10px 16px", borderBottom: "1px solid var(--border-row)", fontSize: 12.5 }}>
            <span className="mono" style={{ color: "var(--text-3)", whiteSpace: "nowrap" }}>{dayjs(entry.timestamp).format("DD.MM.YYYY HH:mm:ss")}</span>
            <span className="mono" style={{ color: levelColor(entry.type), fontWeight: 700, fontSize: 11, letterSpacing: "0.04em", paddingTop: 2 }}>{entry.type.toUpperCase()}</span>
            <span style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <span style={{ fontWeight: 600 }}>{entry.topic}</span>
                <span className="mono" style={{ color: "var(--text-2)", fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{formatArgs(entry.args)}</span>
            </span>
        </div>
    );

    const list = (render: (entry: ILogEntry) => JSX.Element, estimateSize: number) =>
        entries.length ? (
            <VirtualList items={items} itemKey={(entry) => entry.id} estimateSize={estimateSize} hasMore={hasMore} onEndReached={more} renderItem={render} />
        ) : (
            <Empty>{t("No log entries")}</Empty>
        );

    if (isMobile) {
        return (
            <div className="page page-fixed">
                <TabbedPageHead title={t("System Logs")} subtitle={t("Runtime log of the engine, newest first")} tabs={null} actions={actions} />
                <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    style={{ display: "flex", alignItems: "center", gap: 10, height: 44, padding: "0 12px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--panel-2)", color: query ? "var(--text)" : "var(--text-3)", fontSize: 13, fontFamily: "inherit", cursor: "pointer", textAlign: "left", width: "100%", flex: "0 0 auto" }}
                >
                    <SearchIcon />
                    <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{query || placeholder}</span>
                </button>
                <div className="chips">{chips}</div>
                {loading && !data && <Spinner fill />}
                {error && <ErrorView error={error} onRetry={() => void reload()} />}
                {data && (
                    <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border)" }}>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{total} {t("entries")}</span>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>{t("newest")} {KEPT_ENTRIES} {t("are kept")}</span>
                        </div>
                        {list(renderMobileRow, 84)}
                    </div>
                )}
                {dialogs}
            </div>
        );
    }

    return (
        <div className="page page-fixed">
            <TabbedPageHead title={t("System Logs")} subtitle={t("Runtime log of the engine, newest first")} tabs={null} actions={actions} />
            <div className="card" style={{ overflow: "hidden", display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 10, flex: "1 1 280px", height: 44, padding: "0 12px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--panel-2)", color: "var(--text-3)" }}>
                        <span style={{ display: "inline-flex" }}><SearchIcon /></span>
                        <input
                            type="search"
                            aria-label={t("Search logs")}
                            placeholder={placeholder}
                            value={query}
                            onChange={(event) => setQuery(event.currentTarget.value)}
                            style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: 0, color: "var(--text)", font: "13px var(--font)" }}
                        />
                    </label>
                    <div role="group" aria-label={t("Levels")} style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{chips}</div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: 14, padding: "8px 16px", borderBottom: "1px solid var(--border)" }}>
                    <span className="k">{t("Time")}</span>
                    <span className="k">{t("Level")}</span>
                    <span className="k">{t("Topic · arguments")}</span>
                </div>
                {loading && !data && <Spinner fill />}
                {error && <div style={{ padding: 16 }}><ErrorView error={error} onRetry={() => void reload()} /></div>}
                {data && list(renderDesktopRow, 64)}
                {data && footer}
            </div>
            {dialogs}
        </div>
    );
};

export default LogPage;
