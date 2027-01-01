import type MarkdownIt from "markdown-it";

import type { MarkdownPlugin } from "../../utils/markdown";

type Token = ReturnType<MarkdownIt["parse"]>[number];

const SIGNED_VALUE = /^[+\-−]\s?\d[\d\s.,]*\s*(%|USD|\$)?$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}/;
const FACT_SEPARATOR = '</span><span class="md-fact">';

/**
 * Markdown has no chip: the mockups draw the engine's `**Key:** value` summary
 * lines (one per line or `|`-separated) as chips, so report paragraphs that
 * start with bold text are wrapped accordingly. Report-only, by choice of the page.
 */
export const reportFacts: MarkdownPlugin = (md) => {
    md.core.ruler.push("report_facts", (state) => {
        const html = (content: string): Token => {
            const token = new state.Token("html_inline", "", 0);
            token.content = content;
            return token;
        };
        const text = (content: string): Token => {
            const token = new state.Token("text", "", 0);
            token.content = content;
            return token;
        };
        let listDepth = 0;
        let inCell = false;
        for (let index = 0; index < state.tokens.length; index += 1) {
            const token = state.tokens[index];
            if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
                listDepth += 1;
            } else if (token.type === "bullet_list_close" || token.type === "ordered_list_close") {
                listDepth -= 1;
            } else if (token.type === "td_open") {
                inCell = true;
            } else if (token.type === "td_close") {
                inCell = false;
            }
            if (token.type !== "inline" || !token.children || listDepth || inCell) {
                continue;
            }
            const previous = state.tokens[index - 1];
            const lead = token.children.find((child) => child.type !== "text" || child.content.trim() !== "");
            if (!previous || previous.type !== "paragraph_open" || !lead || lead.type !== "strong_open") {
                continue;
            }
            previous.attrJoin("class", "md-facts");
            const children: Token[] = [html('<span class="md-fact">')];
            for (const child of token.children) {
                if (child.type === "softbreak" || child.type === "hardbreak") {
                    children.push(html(FACT_SEPARATOR));
                    continue;
                }
                if (child.type === "text" && child.content.includes("|")) {
                    child.content.split("|").forEach((part, position) => {
                        if (position) {
                            children.push(html(FACT_SEPARATOR));
                        }
                        if (part.trim()) {
                            children.push(text(part));
                        }
                    });
                    continue;
                }
                children.push(child);
            }
            children.push(html("</span>"));
            token.children = children;
        }
    });
};

/** Signed numbers in report table cells take the profit / loss tone, ISO dates the muted one. Report-only. */
export const reportTones: MarkdownPlugin = (md) => {
    md.core.ruler.push("report_tones", (state) => {
        const html = (content: string): Token => {
            const token = new state.Token("html_inline", "", 0);
            token.content = content;
            return token;
        };
        let inCell = false;
        for (const token of state.tokens) {
            if (token.type === "td_open") {
                inCell = true;
            } else if (token.type === "td_close") {
                inCell = false;
            }
            if (!inCell || token.type !== "inline" || !token.children || token.children.length !== 1) {
                continue;
            }
            const [only] = token.children;
            if (only.type !== "text") {
                continue;
            }
            const value = only.content.trim();
            const tone = SIGNED_VALUE.test(value) ? (value.startsWith("+") ? "tone-profit" : "tone-loss") : TIMESTAMP.test(value) ? "md-muted" : null;
            if (tone) {
                token.children = [html(`<span class="${tone}">`), only, html("</span>")];
            }
        }
    });
};

/** The report renderer: chips for summary lines, tones for signed cells */
export const REPORT_PLUGINS: MarkdownPlugin[] = [reportFacts, reportTones];
