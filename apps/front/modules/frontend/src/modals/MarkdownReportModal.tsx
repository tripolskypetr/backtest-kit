import { useMemo, useState } from "react";

import ioc from "../lib";
import { t } from "../i18n";
import { useIsMobile } from "../app/useIsMobile";
import { useAsync } from "../hooks/useAsync";
import { CodeIcon, CopyIcon, FileTextIcon, PrintIcon } from "../app/icons";
import { IconButton } from "../widgets/common/IconButton";
import { Spinner } from "../widgets/common/Spinner";
import { ErrorView } from "../widgets/common/ErrorView";
import { ReportTabs } from "../widgets/report/ReportTabs";
import { ReportContent } from "../widgets/report/ReportContent";
import { fetchReportBundle, fetchReportData, reportFileName, reportKindsOf, type IReportContext, type ReportBundle, type ReportKind } from "../widgets/report/reportKinds";
import { copyToClipboard } from "../utils/copyToClipboard";
import { downloadJson, downloadText } from "../utils/download";
import { downloadMarkdown } from "../utils/downloadMarkdown";
import { ModalFrame } from "./ModalFrame";
import { ModalMenu } from "./ModalMenu";

interface IMarkdownReportModalProps {
    context: IReportContext;
    onBack?: () => void;
    onClose: () => void;
}

/** Markdown report of a run: one Promise.all of every `markdown_view/<kind>_report`, tabs switch the loaded markdown */
export const MarkdownReportModal = ({ context, onBack, onClose }: IMarkdownReportModalProps) => {
    const isMobile = useIsMobile();
    const kinds = useMemo(() => reportKindsOf(context), [context]);
    const [kind, setKind] = useState<ReportKind>(kinds[0]);
    const { data: bundle, loading, error, reload } = useAsync<ReportBundle>(() => fetchReportBundle(context), [context]);

    const entry = bundle?.[kind];
    const markdown = entry && "markdown" in entry ? entry.markdown : "";

    const handleCopy = async () => {
        if (markdown && (await copyToClipboard(markdown))) {
            ioc.alertService.notify(t("Copied!"));
        }
    };
    const handlePdf = () => markdown && downloadMarkdown(markdown, reportFileName(kind, context, "pdf"));
    const handleMarkdown = () => markdown && downloadText(markdown, reportFileName(kind, context, "md"));
    const handleJson = async () => downloadJson(await fetchReportData(kind, context), reportFileName(kind, context, "json"));

    return (
        <ModalFrame
            title={t("Markdown report")}
            subtitle={`${context.symbol}:${context.strategyName} · ${context.exchangeName} · ${context.backtest ? t("backtest") : t("live")}`}
            icon={isMobile && (
                <span style={{ display: "inline-flex", width: 28, height: 28, borderRadius: 8, background: "var(--raised)", color: "var(--accent)", alignItems: "center", justifyContent: "center", flex: "0 0 28px" }}>
                    <FileTextIcon />
                </span>
            )}
            actions={
                <>
                    <IconButton label={t("Print")} disabled={!markdown} onClick={() => void handlePdf()}><PrintIcon /></IconButton>
                    <IconButton label={t("Copy")} disabled={!markdown} onClick={() => void handleCopy()}><CopyIcon /></IconButton>
                </>
            }
            menu={
                <ModalMenu
                    ghost={isMobile}
                    items={[
                        { label: t("Copy markdown"), icon: <CopyIcon size={16} />, onClick: () => void handleCopy() },
                        { label: t("Download JSON"), icon: <CodeIcon size={16} />, onClick: () => void handleJson() },
                        { label: t("Download Markdown"), icon: <FileTextIcon size={16} />, onClick: handleMarkdown },
                        { label: t("Download PDF"), icon: <PrintIcon size={16} />, onClick: () => void handlePdf() },
                    ]}
                />
            }
            tabs={<ReportTabs kinds={kinds} value={kind} onChange={setKind} className="modal" />}
            onBack={onBack}
            onClose={onClose}
            flush
        >
            {loading && !bundle && <Spinner fill />}
            {error && <div style={{ padding: 20 }}><ErrorView error={error} onRetry={() => void reload()} /></div>}
            {bundle && <ReportContent bundle={bundle} kind={kind} fileName={reportFileName(kind, context, "pdf")} plain compact={isMobile} />}
        </ModalFrame>
    );
};

export default MarkdownReportModal;
