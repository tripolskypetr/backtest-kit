/** Header fullscreen button: toggles the document fullscreen state */
export const toggleFullscreen = async () => {
    if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
    }
    await document.documentElement.requestFullscreen();
};

export default toggleFullscreen;
