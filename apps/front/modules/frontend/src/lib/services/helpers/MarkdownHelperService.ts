import { inject } from "../../core/di";
import TYPES from "../../core/TYPES";
import LoggerService from "../base/LoggerService";
import type { FieldDescriptor } from "../../../fields/types";
import { resolveFieldValue } from "../../../fields/resolve";
import downloadMarkdown from "../../../utils/downloadMarkdown";

/**
 * Turns a field schema (the same descriptors the read-only detail views
 * render) into markdown: every group becomes a `##` heading, every visible
 * field a `**Title:** value` line. Used by Print / Copy of the detail modals.
 */
export class MarkdownHelperService {
    private readonly loggerService = inject<LoggerService>(TYPES.loggerService);

    public buildMarkdownFromFields = <Data extends object = object>(
        fields: FieldDescriptor<Data>[],
        data: Data,
    ): string => {
        this.loggerService.log("markdownHelperService buildMarkdownFromFields", { data });
        const lines: string[] = [];
        const walk = (field: FieldDescriptor<Data>) => {
            if (field.type === "history") {
                return;
            }
            if (field.isVisible && !field.isVisible(data)) {
                return;
            }
            if (field.noPrint) {
                return;
            }
            if (field.type === "group") {
                if (field.title) {
                    lines.push(`\n## ${field.title}\n`);
                }
                for (const child of field.fields) {
                    walk(child);
                }
                return;
            }
            if (field.type === "markdown") {
                const value = field.compute(data);
                if (value != null && value !== "") {
                    lines.push(String(value));
                }
                return;
            }
            const value = resolveFieldValue(field, data);
            // 0 и false — валидные значения отчёта, отбрасываем только пустоту
            if (value != null && value !== "") {
                lines.push(field.title ? `**${field.title}:** ${value}` : String(value));
            }
        };
        for (const field of fields) {
            walk(field);
        }
        return lines.join("\n");
    };

    public printFields = async <Data extends object = object>(
        fields: FieldDescriptor<Data>[],
        data: Data,
        fileName = "document.pdf",
    ) => {
        this.loggerService.log("markdownHelperService printFields", { data });
        const content = this.buildMarkdownFromFields(fields, data);
        await downloadMarkdown(content, fileName);
    };
}

export default MarkdownHelperService;
