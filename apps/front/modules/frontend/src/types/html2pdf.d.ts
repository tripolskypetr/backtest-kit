declare module "html2pdf.js" {
    interface Html2PdfWorker {
        from(element: HTMLElement | string): Html2PdfWorker;
        set(options: Record<string, unknown>): Html2PdfWorker;
        output(type: "blob"): Promise<Blob>;
        save(fileName?: string): Promise<void>;
    }
    const html2pdf: () => Html2PdfWorker;
    export default html2pdf;
}
