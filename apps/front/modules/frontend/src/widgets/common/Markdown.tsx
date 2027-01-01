import { useMemo, type MouseEvent } from "react";

import { renderMarkdown } from "../../utils/markdown";
import ioc from "../../lib";
import "./Markdown.css";

interface IMarkdownProps {
    content: string;
    className?: string;
}

/** Backend markdown (reports, previews, summaries); links go through LinkService */
export const Markdown = ({ content, className }: IMarkdownProps) => {
    const html = useMemo(() => renderMarkdown(content), [content]);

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
