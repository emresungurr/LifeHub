const workerPath = new URL("../../sw.js", import.meta.url);

function cacheMessage(worker, command, timeoutMs) {
  if (!worker) return Promise.resolve(false);
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const finish = ready => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(ready);
    };
    const timeout = setTimeout(() => finish(false), timeoutMs);
    channel.port1.onmessage = event => finish(event.data === true);
    try {
      worker.postMessage(command, [channel.port2]);
    } catch {
      finish(false);
    }
  });
}

export function watchOffline(onStatus) {
  const serviceWorker = navigator.serviceWorker;
  if (!serviceWorker) {
    onStatus("unsupported");
    return null;
  }
  let registration;
  let connecting;
  let revision = 0;

  function controller() {
    const active = serviceWorker.controller;
    return active?.scriptURL === workerPath.href ? active : null;
  }

  async function refresh() {
    const check = ++revision;
    const active = controller();
    const ready = await cacheMessage(active, "cache-status", 3000);
    if (check !== revision) return;
    if (registration?.waiting && active) onStatus("update");
    else if (ready) onStatus("ready");
    else if (registration?.installing || registration?.waiting || registration?.active?.state === "activating") onStatus("preparing");
    else if (active) onStatus("incomplete");
    else onStatus("unavailable");
  }

  const watchInstall = () => registration.installing?.addEventListener("statechange", refresh);
  function connect() {
    connecting ??= serviceWorker.register(workerPath, { updateViaCache: "none" }).then(result => {
      registration = result;
      registration.addEventListener("updatefound", () => {
        watchInstall();
        void refresh();
      });
      watchInstall();
      void refresh();
    }).finally(() => { connecting = undefined; });
    return connecting;
  }

  serviceWorker.addEventListener("controllerchange", refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("online", refresh);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refresh();
  });
  void connect().catch(refresh);

  return {
    async checkForUpdate() {
      try {
        if (!registration) await connect();
        else await registration.update();
        return true;
      } catch {
        return false;
      } finally {
        await refresh();
      }
    },
    async repair() {
      const ready = await cacheMessage(controller(), "repair-cache", 20000);
      await refresh();
      return ready;
    },
  };
}
