import { useMemo, useState } from "react";

import ioc from "../lib";
import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { useAsync } from "../hooks/useAsync";
import { CopyIcon, DownloadIcon, FileTextIcon, PrintIcon } from "../app/icons";
import { IconButton } from "../widgets/common/IconButton";
import { Spinner } from "../widgets/common/Spinner";
import { ErrorView } from "../widgets/common/ErrorView";
import { Empty } from "../widgets/common/Empty";
import { Markdown } from "../widgets/common/Markdown";
import { TabBar } from "../widgets/common/TabBar";
import { copyToClipboard } from "../utils/copyToClipboard";
import { downloadUrl } from "../utils/download";
import { downloadMarkdown } from "../utils/downloadMarkdown";
import type { ExplorerFile, ExplorerNode } from "../model/Explorer.model";
import { downloadUrlOf, isImage, isMarkdown } from "../pages/view/dump/dumpFile";
import { ModalFrame } from "./ModalFrame";
import { ModalMenu } from "./ModalMenu";

interface IDumpContentModalProps {
    path: string;
    onBack?: () => void;
    onClose: () => void;
}

type Tab = "markdown" | "content";

const findFile = (nodes: ExplorerNode[], path: string): ExplorerFile | null => {
    for (const node of nodes) {
        if (node.type === "file" && node.path === path) {
            return node;
        }
        if (node.type === "directory") {
            const found = findFile(node.nodes, path);
            if (found) {
                return found;
            }
        }
    }
    return null;
};

/** Dump content: `explorer_view/node` of a file; Markdown tab for *.md, Content tab with numbered lines */
export const DumpContentModal = ({ path, onBack, onClose }: IDumpContentModalProps) => {
    const isMobile = useIsMobile();
    const [tab, setTab] = useState<Tab | null>(null);

    const { data, loading, error, reload } = useAsync<{ file: ExplorerFile; content: string }>(async () => {
        const [tree, content] = await Promise.all([ioc.explorerViewService.getFolderTree(), ioc.explorerViewService.getFileContent(path)]);
        const file = findFile(tree, path) || { id: path, path, label: path.split("/").pop() || path, type: "file" as const, mimeType: /\.md$/i.test(path) ? "text/markdown" : "application/octet-stream" };
        return { file, content };
    }, [path]);

    const file = data?.file || null;
    const markdown = !!file && isMarkdown(file);
    const image = !!file && isImage(file);
    const currentTab: Tab = tab ?? (markdown || image ? "markdown" : "content");
    const lines = useMemo(() => (data?.content || "").split("\n"), [data]);

    const handleCopy = async () => {
        if (data && (await copyToClipboard(data.content))) {
            ioc.alertService.notify(t("Copied!"));
        }
    };

    const handlePrint = async () => {
        if (data) {
            await downloadMarkdown(data.content, `${file?.label || "dump"}.pdf`);
        }
    };

    const handleDownload = () => {
        if (file) {
            downloadUrl(downloadUrlOf(file), file.label);
        }
    };

    const tabs = (
        <div className="modal-tabs">
            <TabBar<Tab>
                value={currentTab}
                onChange={setTab}
                padding={10}
                style={{ border: 0, margin: 0, padding: 0, gap: "0 6px" }}
                tabs={[...(markdown || image ? [{ key: "markdown" as const, label: image ? t("Preview") : t("Markdown") }] : []), { key: "content" as const, label: t("Content") }]}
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
        if (!data || !file) {
            return <Empty>{t("File not found")}</Empty>;
        }
        if (currentTab === "markdown" && image) {
            return <img src={downloadUrlOf(file)} alt={file.label} style={{ maxWidth: "100%", borderRadius: 8 }} />;
        }
        if (currentTab === "markdown") {
            return <Markdown content={data.content} />;
        }
        return (
            <>
                <div>
                    <span className="mono" style={{ fontSize: 12, color: "var(--text-3)" }}>
                        {file.path} · {file.mimeType} · {lines.length} {t("line(s)")}
                    </span>
                </div>
                <div className="card mono" style={{ padding: "12px 0", overflowX: "auto", fontSize: 12.5, lineHeight: 1.6, color: "var(--text-2)" }}>
                    {lines.map((line, index) => (
                        <div key={index} style={{ display: "flex", gap: 16, padding: "0 16px" }}>
                            <span style={{ color: "var(--text-4)", minWidth: 36, textAlign: "right", userSelect: "none" }}>{index + 1}</span>
                            <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{line}</span>
                        </div>
                    ))}
                </div>
            </>
        );
    };

    return (
        <ModalFrame
            title={t("Dump content")}
            subtitle={file ? `${file.path} · ${file.mimeType}` : path}
            icon={
                <span style={{ display: "inline-flex", width: 28, height: 28, borderRadius: 8, background: "var(--raised)", color: "var(--text-2)", alignItems: "center", justifyContent: "center", flex: "0 0 28px" }}>
                    <FileTextIcon />
                </span>
            }
            actions={
                <>
                    {markdown && <IconButton label={t("Print")} disabled={!data} onClick={() => void handlePrint()}><PrintIcon /></IconButton>}
                    <IconButton label={t("Copy")} disabled={!data} onClick={() => void handleCopy()}><CopyIcon /></IconButton>
                    <IconButton label={t("Download")} disabled={!file} onClick={handleDownload}><DownloadIcon /></IconButton>
                </>
            }
            menu={
                <ModalMenu
                    ghost={isMobile}
                    items={[
                        ...(markdown ? [{ label: t("Print"), icon: <PrintIcon size={16} />, onClick: () => void handlePrint() }] : []),
                        { label: t("Copy"), icon: <CopyIcon size={16} />, onClick: () => void handleCopy() },
                        { label: t("Download"), icon: <DownloadIcon size={16} />, onClick: handleDownload },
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

export default DumpContentModal;
