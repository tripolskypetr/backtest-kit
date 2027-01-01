import { renderMarkdown } from "./markdown";
import applyPrintPageBreaks from "./applyPrintPageBreaks";
import { downloadBlob } from "./download";

/** Renders markdown to a printable page and saves it as PDF (Print buttons of reports and details) */
export async function downloadMarkdown(content: string, fileName = "document.pdf") {
    if (!content) {
        console.warn("No content provided for PDF export");
        return;
    }

    const element = document.createElement("div");
    element.innerHTML = renderMarkdown(content);
    // The print copy is styled inline only: the application's dark theme classes must not reach the PDF
    for (const node of Array.from(element.querySelectorAll("[class]"))) {
        node.removeAttribute("class");
    }
    element.style.padding = "20px";
    element.style.background = "#fff";
    element.style.fontFamily = "Arial, sans-serif";
    element.style.fontSize = "12pt";
    element.style.lineHeight = "1.5";
    element.style.color = "#111";

    for (const header of Array.from(element.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6"))) {
        header.style.color = "#2f3c9a";
        header.style.fontSize = "1.5em";
        header.style.paddingTop = "8px";
        header.style.paddingBottom = "8px";
    }
    for (const paragraph of Array.from(element.querySelectorAll<HTMLElement>("p"))) {
        paragraph.style.marginBottom = "12px";
    }
    for (const rule of Array.from(element.querySelectorAll<HTMLElement>("hr"))) {
        rule.style.marginTop = "8px";
        rule.style.marginBottom = "16px";
        rule.style.border = "0";
        rule.style.borderTop = "1px solid #e0e0e0";
    }
    for (const table of Array.from(element.querySelectorAll<HTMLElement>("table"))) {
        table.style.borderCollapse = "collapse";
        table.style.width = "100%";
        table.style.tableLayout = "auto";
        table.style.fontSize = "10px";
    }
    for (const cell of Array.from(element.querySelectorAll<HTMLElement>("th, td"))) {
        cell.style.border = "1px solid #ccc";
        cell.style.padding = "4px 8px";
        cell.style.textAlign = "left";
        cell.style.color = "#111";
        cell.style.background = "#fff";
        // Wide report tables wrap inside the page instead of running off its edge
        cell.style.whiteSpace = "normal";
        cell.style.wordBreak = "break-word";
        cell.style.verticalAlign = "top";
    }
    for (const wrapper of Array.from(element.querySelectorAll<HTMLElement>("div"))) {
        wrapper.style.overflow = "visible";
        wrapper.style.background = "transparent";
    }

    // Keep headings, lines and rows whole across page edges
    applyPrintPageBreaks(element);

    const options = {
        margin: [0.5, 0.5, 0.5, 0.5],
        filename: fileName,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "in", format: "letter", orientation: "portrait" },
        // `css` honours the break-inside rules set by applyPrintPageBreaks
        pagebreak: { mode: ["css", "legacy"] },
    };

    try {
        // html2pdf (jsPDF + html2canvas) is heavy and only needed for Print, so it is loaded on demand
        const { default: html2pdf } = await import("html2pdf.js");
        const blob: Blob = await html2pdf().from(element).set(options).output("blob");
        downloadBlob(blob, fileName);
    } catch (error) {
        console.error("PDF generation failed:", error);
    }
}

export default downloadMarkdown;
