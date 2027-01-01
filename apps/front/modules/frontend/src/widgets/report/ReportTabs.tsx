import { t } from "../../i18n";
import { TabBar } from "../common/TabBar";
import { REPORT_LABELS, type ReportKind } from "./reportKinds";

interface IReportTabsProps {
    kinds: ReportKind[];
    value: ReportKind;
    onChange: (kind: ReportKind) => void;
    /** Modal tabs have 10px padding, page tabs 10px too per the mockups */
    className?: string;
}

/** Tab strip of the report kinds */
export const ReportTabs = ({ kinds, value, onChange, className }: IReportTabsProps) => (
    <TabBar<ReportKind>
        tabs={kinds.map((kind) => ({ key: kind, label: t(REPORT_LABELS[kind]) }))}
        value={value}
        onChange={onChange}
        padding={10}
        style={className === "modal" ? { padding: "0 20px", gap: "0 4px" } : { padding: "0 16px", gap: "0 4px" }}
    />
);

export default ReportTabs;
