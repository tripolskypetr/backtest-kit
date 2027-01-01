/**
 * html2pdf renders the document to one tall canvas and slices it into pages,
 * so without page-break rules a page edge can run through the middle of a
 * line of text. Its `css` pagebreak mode honours `break-inside: avoid` on any
 * element that is at most one page tall: such an element that would straddle a
 * page edge is pushed to the next page instead.
 */

const HEADING_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);

/** Leaf blocks that must never be cut by a page edge */
const AVOID_BREAK_SELECTOR = "h1, h2, h3, h4, h5, h6, li, tr, pre, blockquote, img, table";

const AVOID_BREAK_FN = (element: HTMLElement) => {
    element.style.breakInside = "avoid";
    element.style.pageBreakInside = "avoid";
};

/**
 * Groups every heading with the content that follows it, up to the next
 * heading, so a short section moves to the next page as a whole and a
 * heading is not left alone at the bottom of a page. A section taller than a
 * page is left to its leaf rules by html2pdf.
 */
const GROUP_SECTIONS_FN = (root: HTMLElement) => {
    let section: HTMLElement | null = null;
    for (const node of Array.from(root.childNodes)) {
        if (node instanceof HTMLElement && HEADING_TAGS.has(node.tagName)) {
            section = document.createElement("section");
            AVOID_BREAK_FN(section);
            root.insertBefore(section, node);
        }
        if (section) {
            section.appendChild(node);
        }
    }
};

/**
 * `marked` with `breaks: true` turns consecutive lines into one paragraph
 * separated by `<br>`, and a paragraph longer than a page is still sliced. Each
 * line becomes its own block that must not be cut, so a page edge can only
 * fall between lines.
 */
const SPLIT_PARAGRAPH_LINES_FN = (paragraph: HTMLElement) => {
    const lines: Node[][] = [[]];
    for (const node of Array.from(paragraph.childNodes)) {
        if (node instanceof HTMLElement && node.tagName === "BR") {
            lines.push([]);
            continue;
        }
        lines[lines.length - 1].push(node);
    }
    if (lines.length < 2) {
        return;
    }
    paragraph.innerHTML = "";
    for (const line of lines) {
        if (!line.length) {
            continue;
        }
        const block = document.createElement("span");
        block.style.display = "block";
        AVOID_BREAK_FN(block);
        for (const node of line) {
            block.appendChild(node);
        }
        paragraph.appendChild(block);
    }
};

/**
 * Prepares rendered markdown for html2pdf so that no heading, line, list item
 * or table row is cut by a page edge. Mutates the element in place.
 *
 * @param root - Container holding the HTML produced from the markdown
 */
export const applyPrintPageBreaks = (root: HTMLElement) => {
    GROUP_SECTIONS_FN(root);
    for (const paragraph of Array.from(root.querySelectorAll("p"))) {
        SPLIT_PARAGRAPH_LINES_FN(paragraph);
    }
    for (const element of Array.from(root.querySelectorAll<HTMLElement>(AVOID_BREAK_SELECTOR))) {
        AVOID_BREAK_FN(element);
    }
};

export default applyPrintPageBreaks;
