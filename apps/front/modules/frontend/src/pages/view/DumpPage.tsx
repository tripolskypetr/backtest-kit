import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import ioc from "../../lib";
import { t } from "../../i18n";
import { usePageCrumbs } from "../../app/crumbs";
import { useIsMobile } from "../../app/useIsMobile";
import { CopyIcon, DownloadIcon, FileTextIcon, RefreshIcon, SearchIcon } from "../../app/icons";
import { useAsync } from "../../hooks/useAsync";
import { TabbedPageHead } from "../../widgets/common/TabbedPageHead";
import { IconButton } from "../../widgets/common/IconButton";
import { Spinner } from "../../widgets/common/Spinner";
import { ErrorView } from "../../widgets/common/ErrorView";
import { Empty } from "../../widgets/common/Empty";
import { Markdown } from "../../widgets/common/Markdown";
import { copyToClipboard } from "../../utils/copyToClipboard";
import { downloadUrl } from "../../utils/download";
import type { ExplorerFile, ExplorerNode } from "../../model/Explorer.model";
import { FileTree } from "./dump/FileTree";
import { downloadUrlOf, isImage, isMarkdown } from "./dump/dumpFile";

type View = "preview" | "content";

/** Dump Explorer: `explorer_view/tree` on the left, `explorer_view/node` of the selected file on the right (modal on mobile) */
export const DumpPage = () => {
    const { search: searchParam } = useParams();
    const isMobile = useIsMobile();
    usePageCrumbs(t("Dump Explorer"), isMobile ? [t("Main"), t("Dump")] : [t("Main"), t("Dump Explorer")]);

    const [filter, setFilter] = useState(searchParam ? decodeURIComponent(searchParam) : "");
    const [selected, setSelected] = useState<ExplorerFile | null>(null);
    const [view, setView] = useState<View>("preview");

    useEffect(() => {
        setFilter(searchParam ? decodeURIComponent(searchParam) : "");
    }, [searchParam]);

    const { data: tree, loading, error, reload } = useAsync<ExplorerNode[]>(() => ioc.explorerViewService.getFolderTree());

    const { data: content, loading: contentLoading, error: contentError } = useAsync<string | null>(
        () => (selected ? ioc.explorerViewService.getFileContent(selected.path) : Promise.resolve(null)),
        [selected?.path],
    );

    const canPreview = useMemo(() => !!selected && (isMarkdown(selected) || isImage(selected)), [selected]);
    const currentView: View = canPreview ? view : "content";

    const handleRefresh = async () => {
        ioc.explorerViewService.clear();
        await reload();
    };

    const handleSelect = (file: ExplorerFile) => {
        if (isMobile) {
            ioc.modalService.pickDumpContent(file.path);
            return;
        }
        setSelected(file);
        setView("preview");
    };

    const handleCopyPath = async () => {
        if (selected && (await copyToClipboard(selected.path))) {
            ioc.alertService.notify(t("Copied!"));
        }
    };

    const searchField = (
        <label style={{ display: "flex", alignItems: "center", gap: 10, height: 44, padding: "0 12px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--panel-2)", color: "var(--text-3)", fontSize: 13 }}>
            <span style={{ display: "inline-flex" }}><SearchIcon /></span>
            <input
                type="search"
                aria-label={t("Search files")}
                placeholder={t("Filter by name or path")}
                value={filter}
                onChange={(event) => setFilter(event.currentTarget.value)}
                style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: 0, color: "var(--text)", font: "13px var(--font)" }}
            />
        </label>
    );

    const treeView = tree && <FileTree nodes={tree} filter={filter} selectedId={selected?.id || null} onSelect={handleSelect} />;

    const actions = (
        <button className="btn p" type="button" onClick={() => void handleRefresh()} style={isMobile ? { flex: 1, justifyContent: "center" } : undefined}>
            <RefreshIcon />
            {t("Refresh")}
        </button>
    );

    if (isMobile) {
        return (
            <div className="page">
                <TabbedPageHead title={t("Dump Explorer")} subtitle={t("Everything the engine wrote to disk: logs, reports, artifacts")} tabs={null} actions={actions} />
                {searchField}
                {loading && !tree && <Spinner fill />}
                {error && <ErrorView error={error} onRetry={() => void reload()} />}
                {tree && <div className="card">{treeView}</div>}
            </div>
        );
    }

    const renderContent = () => {
        if (!selected) {
            return <Empty>{t("Select a file to preview it")}</Empty>;
        }
        if (contentLoading && content == null) {
            return <Spinner fill />;
        }
        if (contentError) {
            return <div style={{ padding: 16 }}><ErrorView error={contentError} /></div>;
        }
        if (currentView === "preview" && isImage(selected)) {
            return (
                <div style={{ padding: 20 }}>
                    <img src={downloadUrlOf(selected)} alt={selected.label} style={{ maxWidth: "100%", borderRadius: 8 }} />
                </div>
            );
        }
        if (currentView === "preview" && isMarkdown(selected)) {
            return (
                <div style={{ padding: "20px 22px" }}>
                    <Markdown content={content || ""} />
                </div>
            );
        }
        const lines = (content || "").split("\n");
        return (
            <div style={{ padding: "12px 0", overflowX: "auto" }}>
                <pre className="mono" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: "var(--text-2)" }}>
                    {lines.map((line, index) => (
                        <div key={index} style={{ display: "flex", gap: 16, padding: "0 16px" }}>
                            <span style={{ color: "var(--text-4)", minWidth: 36, textAlign: "right", userSelect: "none" }}>{index + 1}</span>
                            <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{line}</span>
                        </div>
                    ))}
                </pre>
            </div>
        );
    };

    return (
        <div className="page page-fixed">
            <TabbedPageHead title={t("Dump Explorer")} subtitle={t("Everything the engine wrote to disk: logs, reports, artifacts")} tabs={null} actions={actions} />
            {loading && !tree && <Spinner fill />}
            {error && <ErrorView error={error} onRetry={() => void reload()} />}
            {tree && (
                <div className="page-columns">
                    <div className="card" style={{ flex: "0 1 360px", minWidth: 280, display: "flex", flexDirection: "column" }}>
                        <div style={{ padding: "10px 10px 6px", borderBottom: "1px solid var(--border)", flex: "0 0 auto" }}>{searchField}</div>
                        <div className="page-scroll">{treeView}</div>
                    </div>
                    <div className="card" style={{ flex: "999 1 520px", minWidth: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
                            <span style={{ display: "inline-flex", color: "var(--text-3)" }}><FileTextIcon /></span>
                            <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
                                <span style={{ fontWeight: 600, fontSize: 14 }}>{selected?.label || t("No file selected")}</span>
                                <span className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{selected ? `${selected.path} · ${selected.mimeType}` : "—"}</span>
                            </span>
                            <span style={{ flex: 1 }} />
                            <div role="tablist" className="seg-group" style={{ background: "var(--panel-2)", padding: 2 }}>
                                <button type="button" role="tab" className={`seg${currentView === "preview" ? " on" : ""}`} style={{ height: 32, padding: "0 12px" }} disabled={!canPreview} onClick={() => setView("preview")}>{t("Preview")}</button>
                                <button type="button" role="tab" className={`seg${currentView === "content" ? " on" : ""}`} style={{ height: 32, padding: "0 12px" }} onClick={() => setView("content")}>{t("Content")}</button>
                            </div>
                            <IconButton label={t("Copy path")} onClick={() => void handleCopyPath()} disabled={!selected}><CopyIcon /></IconButton>
                            <IconButton label={t("Download file")} onClick={() => selected && downloadUrl(downloadUrlOf(selected), selected.label)} disabled={!selected}><DownloadIcon /></IconButton>
                        </div>
                        <div className="page-scroll">{renderContent()}</div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DumpPage;
