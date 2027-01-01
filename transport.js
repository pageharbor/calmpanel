(function (root) {
  "use strict";

  function hashParams() {
    const out = {};
    const h = (root.location.hash || "").replace(/^#/, "");
    for (const part of h.split("&")) {
      const i = part.indexOf("=");
      if (i > 0) {
        try { out[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1)); } catch (e) { /* ні */ }
      }
    }
    return out;
  }

  const launch = hashParams();

  function inTelegram() {
    return !!(launch.tgWebAppVersion || launch.tgWebAppData || root.TelegramWebviewProxy);
  }

  function postEvent(type, data) {
    const payload = data === undefined ? "" : JSON.stringify(data);
    if (root.TelegramWebviewProxy && root.TelegramWebviewProxy.postEvent) {
      root.TelegramWebviewProxy.postEvent(type, payload);
    } else if (root.external && "notify" in root.external) {
      root.external.notify(JSON.stringify({ eventType: type, eventData: data }));
    } else if (root.parent && root.parent !== root) {
      root.parent.postMessage(JSON.stringify({ eventType: type, eventData: data }), "*");
    }
  }

  function theme() {
    try { return JSON.parse(launch.tgWebAppThemeParams || "{}"); } catch (e) { return {}; }
  }

  const listeners = {};
  function on(type, fn) { (listeners[type] = listeners[type] || []).push(fn); }
  function emit(type, data) { for (const fn of listeners[type] || []) fn(data); }
  root.Telegram = root.Telegram || {};
  root.Telegram.WebView = { receiveEvent: emit };
  root.addEventListener("message", (e) => {
    try {
      const m = JSON.parse(e.data);
      if (m && m.eventType) emit(m.eventType, m.eventData);
    } catch (err) { /* чуже повідомлення */ }
  });

  function snapshotParam() {
    return new URLSearchParams(root.location.search).get("s");
  }

  root.CalmTransport = {
    inTelegram,
    theme,
    snapshotParam,
    onTheme: (fn) => on("theme_changed", (d) => fn((d && d.theme_params) || {})),
    ready: () => { postEvent("web_app_ready"); postEvent("web_app_expand"); },
    send: (text) => postEvent("web_app_data_send", { data: text }),
    close: () => postEvent("web_app_close"),
  };
})(window);
