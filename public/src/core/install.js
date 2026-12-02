export function watchInstallation(onStatus) {
  const mode = matchMedia("(display-mode: standalone)");
  let promptEvent;
  let installed = false;
  const refresh = () => onStatus(mode.matches || navigator.standalone === true ? "standalone"
    : installed ? "installed" : promptEvent ? "offer" : "guide");

  window.addEventListener("beforeinstallprompt", event => {
    if (typeof event.prompt !== "function") return;
    event.preventDefault();
    promptEvent = event;
    refresh();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = undefined;
    installed = true;
    refresh();
  });
  mode.addEventListener?.("change", refresh);
  refresh();

  return async function install() {
    const available = promptEvent;
    if (!available) return false;
    promptEvent = undefined;
    try {
      await available.prompt();
      return true;
    } catch {
      return false;
    } finally {
      refresh();
    }
  };
}
