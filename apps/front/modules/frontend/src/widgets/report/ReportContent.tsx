import ioc from "../../lib";
import { t } from "../../i18n";
import { CopyIcon, PrintIcon } from "../../app/icons";
import { IconButton } from "../common/IconButton";
import { Markdown } from "../common/Markdown";
import { Empty } from "../common/Empty";
import { ErrorView } from "../common/ErrorView";
import { copyToClipboard } from "../../utils/copyToClipboard";
import { downloadMarkdown } from "../../utils/downloadMarkdown";
import type { ReportBundle, ReportKind } from "./reportKinds";
import { REPORT_PLUGINS } from "./reportMarkdown";

interface IReportContentProps {
    bundle: ReportBundle;
    kind: ReportKind;
    fileName: string;
    /** Hide the Copy / Print row (the modal header has its own) */
    plain?: boolean;
    compact?: boolean;
}

/** Markdown of one report tab with Copy and Print */
export const ReportContent = ({ bundle, kind, fileName, plain = false, compact = false }: IReportContentProps) => {
    const entry = bundle[kind];
    if (!entry) {
        return <Empty>{t("No report")}</Empty>;
    }
    if ("error" in entry) {
        return <ErrorView error={new Error(entry.error)} />;
    }
    const markdown = entry.markdown;
    if (!markdown) {
        return <Empty>{t("No report")}</Empty>;
    }
    const handleCopy = async () => {
        if (await copyToClipboard(markdown)) {
            ioc.alertService.notify(t("Copied!"));
        }
    };
    return (
        <div style={{ padding: compact ? "14px 14px 16px" : "20px 20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
            {!plain && (
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span style={{ flex: 1 }} />
                    <IconButton label={t("Copy markdown")} onClick={() => void handleCopy()}>
                        <CopyIcon />
                    </IconButton>
                    <IconButton label={t("Print")} onClick={() => void downloadMarkdown(markdown, fileName)}>
                        <PrintIcon />
                    </IconButton>
                </div>
            )}
            <Markdown content={markdown} plugins={REPORT_PLUGINS} />
        </div>
    );
};

export default ReportContent;
