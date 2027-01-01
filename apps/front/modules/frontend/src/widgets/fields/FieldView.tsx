import { useMemo } from "react";
import { Fieldset, TextInput } from "@mantine/core";

import ioc from "../../lib";
import { t } from "../../i18n";
import { useIsMobile } from "../../app/useIsMobile";
import { ChevronRightIcon, CopyIcon } from "../../app/icons";
import { copyToClipboard } from "../../utils/copyToClipboard";
import { resolveFieldValue } from "../../fields/resolve";
import type { FieldDescriptor, FieldTone, IGroupField, ITextField } from "../../fields/types";
import { Markdown } from "../common/Markdown";
import { Empty } from "../common/Empty";
import { PositionHistory } from "./PositionHistory";

interface IFieldViewProps<Data> {
    fields: FieldDescriptor<Data>[];
    data: Data;
    /** Search of the header: keeps the fields whose title or value match */
    search?: string;
}

const TONE_COLOR: Record<FieldTone, string> = {
    profit: "var(--profit)",
    loss: "var(--loss)",
    long: "var(--long)",
    short: "var(--short)",
    warn: "var(--warn)",
    accent: "var(--accent)",
};

const PROFIT_NAMES = /takeProfit|peak/i;
const LOSS_NAMES = /stopLoss|fall|drawdown/i;
const PNL_NAMES = /pnl/i;
const MONO_NAMES = /id$|timestamp|price|cost|amount|percent|pnl|At$|quantity|multiplier|level|duration|entries|partials/i;

/** Colour of a value when the schema gives none: by the field name and the value itself */
const deriveTone = (field: ITextField<unknown>, value: string): FieldTone | undefined => {
    const name = field.name || "";
    if (name === "position") {
        return value === "LONG" ? "long" : value === "SHORT" ? "short" : undefined;
    }
    if (PNL_NAMES.test(name) && /^[+−-]/.test(value)) {
        return value.startsWith("+") ? "profit" : "loss";
    }
    if (PROFIT_NAMES.test(name) && !/original/i.test(name)) {
        return "profit";
    }
    if (LOSS_NAMES.test(name) && !/original/i.test(name)) {
        return "loss";
    }
    return undefined;
};

/** Read-only Mantine fields of a detail view, grouped in fieldsets */
export const FieldView = <Data,>({ fields, data, search = "" }: IFieldViewProps<Data>) => {
    const isMobile = useIsMobile();
    const query = search.trim().toLowerCase();

    const visible = useMemo(() => {
        const keep = (field: FieldDescriptor<Data>): boolean => {
            if (field.type === "history") {
                return !query;
            }
            if (field.isVisible && !field.isVisible(data)) {
                return false;
            }
            if (field.type === "group") {
                return field.fields.some(keep);
            }
            if (!query) {
                return true;
            }
            if (field.type === "markdown") {
                return String(field.compute(data) ?? "").toLowerCase().includes(query);
            }
            const value = String(resolveFieldValue(field, data) ?? "").toLowerCase();
            return (field.title || "").toLowerCase().includes(query) || value.includes(query);
        };
        return fields.filter(keep).map((field) => (field.type === "group" ? { ...field, fields: field.fields.filter(keep) } : field));
    }, [fields, data, query]);

    const handleCopy = async (value: string) => {
        if (await copyToClipboard(value)) {
            ioc.alertService.notify(t("Copied!"));
        }
    };

    const renderText = (field: ITextField<Data>, index: number) => {
        const raw = resolveFieldValue(field, data);
        const value = raw == null || raw === "" ? "—" : String(raw);
        const tone = field.tone ? field.tone(data) : deriveTone(field as ITextField<unknown>, value);
        const mono = field.mono || MONO_NAMES.test(field.name || "");
        const rightSection = field.link && field.action ? (
            <button type="button" aria-label={t("Open")} onClick={() => field.action?.(data)} style={{ width: 36, height: 36, border: 0, background: "transparent", padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--text-2)", cursor: "pointer" }}>
                <ChevronRightIcon />
            </button>
        ) : field.copy ? (
            <button type="button" aria-label={`${t("Copy")} ${field.title || ""}`} onClick={() => void handleCopy(value)} style={{ width: 36, height: 36, border: 0, background: "transparent", padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--text-2)", cursor: "pointer" }}>
                <CopyIcon />
            </button>
        ) : undefined;
        return (
            <TextInput
                key={`${field.name || field.title}-${index}`}
                label={field.title}
                value={value}
                readOnly
                rightSection={rightSection}
                rightSectionWidth={rightSection ? 36 : undefined}
                classNames={{ input: mono ? "mono" : undefined }}
                styles={{ input: tone ? { color: TONE_COLOR[tone] } : undefined, root: field.span ? { gridColumn: `span ${field.span}` } : undefined }}
                onClick={!field.link && field.action ? () => field.action?.(data) : undefined}
            />
        );
    };

    const renderGroup = (group: IGroupField<Data>, index: number) => {
        const columns = group.columns === 1 || (isMobile && /timestamp/i.test(group.title || "")) ? "one" : "";
        return (
            <Fieldset key={`${group.title}-${index}`} legend={group.title}>
                <div className={`field-grid ${columns}`}>
                    {group.fields.map((field, childIndex) => {
                        if (field.type === "text") {
                            return renderText(field, childIndex);
                        }
                        if (field.type === "markdown") {
                            const content = field.compute(data);
                            return content ? (
                                <div key={`md-${childIndex}`} style={{ gridColumn: "1 / -1" }}>
                                    <Markdown content={String(content)} />
                                </div>
                            ) : null;
                        }
                        if (field.type === "history") {
                            return (
                                <div key={`history-${childIndex}`} style={{ gridColumn: "1 / -1" }}>
                                    <PositionHistory data={data as IHistoryData} />
                                </div>
                            );
                        }
                        return <div key={`group-${childIndex}`} style={{ gridColumn: "1 / -1" }}>{renderGroup(field, childIndex)}</div>;
                    })}
                </div>
            </Fieldset>
        );
    };

    if (!visible.length) {
        return <Empty>{query ? t("Nothing matches the search") : t("No fields")}</Empty>;
    }

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {visible.map((field, index) => {
                if (field.type === "group") {
                    return renderGroup(field, index);
                }
                if (field.type === "history") {
                    return <PositionHistory key={`history-${index}`} data={data as IHistoryData} />;
                }
                if (field.type === "markdown") {
                    const content = field.compute(data);
                    return content ? <Markdown key={`md-${index}`} content={String(content)} /> : null;
                }
                return <div key={index} className="field-grid">{renderText(field, index)}</div>;
            })}
        </div>
    );
};

type IHistoryData = Parameters<typeof PositionHistory>[0]["data"];

export default FieldView;
