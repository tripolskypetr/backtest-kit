/** Saves a Blob under the given file name through a temporary anchor */
export const downloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    // The browser needs the URL until the click is processed
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
};

export const downloadJson = (data: unknown, fileName: string) => {
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), fileName);
};

export const downloadText = (content: string, fileName: string, type = "text/markdown") => {
    downloadBlob(new Blob([content], { type }), fileName);
};

/** Opens a backend download route (`GET /api/v1/file/download/:fileName`) */
export const downloadUrl = (url: string, fileName: string) => {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
};
