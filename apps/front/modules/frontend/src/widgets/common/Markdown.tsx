import { useMemo, type MouseEvent } from "react";

import { renderMarkdown, type MarkdownPlugin } from "../../utils/markdown";
import ioc from "../../lib";
import "./Markdown.css";

interface IMarkdownProps {
    content: string;
    className?: string;
    /** Renderer plugins of the page (report chips / tones); plain markdown without them */
    plugins?: MarkdownPlugin[];
}

/** Backend markdown (reports, previews, summaries); links go through LinkService */
export const Markdown = ({ content, className, plugins }: IMarkdownProps) => {
    const html = useMemo(() => renderMarkdown(content, plugins), [content, plugins]);

    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
        const target = (event.target as HTMLElement).closest("a");
        if (!target) {
            return;
        }
        const href = target.getAttribute("href");
        if (!href) {
            return;
        }
        event.preventDefault();
        ioc.linkService.openLink(href);
    };

    return (
        <div
            className={`md${className ? ` ${className}` : ""}`}
            onClick={handleClick}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    );
};

export default Markdown;
