import MarkdownIt from "markdown-it";
import sanitizeHtml from "sanitize-html";

/** A markdown-it plugin a page may add to the renderer (report chips, tones, …) */
export type MarkdownPlugin = (md: MarkdownIt) => void;

const NO_PLUGINS: MarkdownPlugin[] = [];
const instances = new WeakMap<MarkdownPlugin[], MarkdownIt>();

const create = (plugins: MarkdownPlugin[]): MarkdownIt => {
    const md = new MarkdownIt({
        html: false,
        linkify: true,
        breaks: true,
        typographer: false,
    });
    // Tables scroll inside their own container instead of stretching the page
    md.renderer.rules.table_open = () => '<div class="md-table"><table>';
    md.renderer.rules.table_close = () => "</table></div>";
    for (const plugin of plugins) {
        plugin(md);
    }
    return md;
};

const instanceOf = (plugins: MarkdownPlugin[]): MarkdownIt => {
    let md = instances.get(plugins);
    if (!md) {
        md = create(plugins);
        instances.set(plugins, md);
    }
    return md;
};

/** Markdown to safe HTML; links stay so the Markdown widget can route them. Plugins are opt-in per page. */
export const renderMarkdown = (content: string, plugins: MarkdownPlugin[] = NO_PLUGINS): string =>
    sanitizeHtml(instanceOf(plugins).render(content || ""), {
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
