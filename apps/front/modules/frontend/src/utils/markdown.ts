import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";

const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true,
    typographer: false,
});

type Token = ReturnType<MarkdownIt["parse"]>[number];

// Report tables scroll inside their own card instead of stretching the page
md.renderer.rules.table_open = () => '<div class="md-table"><table>';
md.renderer.rules.table_close = () => "</table></div>";

const SIGNED_VALUE = /^[+\-−]\s?\d[\d\s.,]*\s*(%|USD|\$)?$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}/;

const FACT_SEPARATOR = '</span><span class="md-fact">';

/** `**Key:** value` summary lines become a row of chips; signed and date cells of tables get their tone */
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
    let inCell = false;
    let listDepth = 0;
    for (let index = 0; index < state.tokens.length; index += 1) {
        const token = state.tokens[index];
        if (token.type === "td_open") {
            inCell = true;
        } else if (token.type === "td_close") {
            inCell = false;
        } else if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
            listDepth += 1;
        } else if (token.type === "bullet_list_close" || token.type === "ordered_list_close") {
            listDepth -= 1;
        }
        if (token.type !== "inline" || !token.children) {
            continue;
        }
        if (inCell) {
            const [only] = token.children;
            if (token.children.length === 1 && only.type === "text") {
                const value = only.content.trim();
                const tone = SIGNED_VALUE.test(value) ? (value.startsWith("+") ? "tone-profit" : "tone-loss") : TIMESTAMP.test(value) ? "md-muted" : null;
                if (tone) {
                    token.children = [html(`<span class="${tone}">`), only, html("</span>")];
                }
            }
            continue;
        }
        if (listDepth) {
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

/** Markdown of the backend reports to safe HTML; links stay so the Markdown widget can route them */
export const renderMarkdown = (content: string): string =>
    sanitizeHtml(md.render(content || ""), {
        allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "del", "ins", "sup", "sub", "input"]),
        allowedAttributes: {
            ...sanitizeHtml.defaults.allowedAttributes,
            a: ["href", "name", "target", "title"],
            img: ["src", "alt", "title", "width", "height"],
            input: ["type", "checked", "disabled"],
            td: ["align"],
            th: ["align"],
            code: ["class"],
            div: ["class"],
            p: ["class"],
            span: ["class"],
        },
        allowedSchemes: ["http", "https", "mailto", "data"],
        // Pseudo-links of the reports (`/pick-signal/:id`) are relative paths
        allowProtocolRelative: false,
    });

/** Strips markdown to plain text for previews */
export const toPlainString = (content: string): string => {
    const element = document.createElement("div");
    element.innerHTML = renderMarkdown(content);
    return (element.textContent || "").replace(/\s+/g, " ").trim();
};

export default renderMarkdown;
