/* ============================================================================
   MY TEAM ↔ ElArabyDev — External Bridge
   أضف هذه الكتلة في نهاية background.js (بعد آخر onMessage listener).
   لا تعدّل أي كود موجود. الكتلة مستقلة ومغلّفة في IIFE.
   ============================================================================ */
(() => {
  "use strict";

  // ID إضافة MY TEAM (ثابت في manifest الإضافة الجديدة عبر حقل key)
  const MT_ALLOWED_EXTENSION_ID = "jdpinnemnegniohkbkgplcnedhaiiklf";
  const MT_ERP_ORIGIN = "https://elarabyportalpfs.powerappsportals.com";
  const MT_ERP_ORDERS_URL = MT_ERP_ORIGIN + "/en-US/Orders/";
  const MT_MAX_TASKS = 5;
  const MT_MAX_LINE = 4000;
  const MT_MAX_DATA_BYTES = 20000;
  const MT_SEND_RETRIES = 20;
  const MT_SEND_RETRY_DELAY = 500;

  function mtAuthorized(sender) {
    return Boolean(sender && sender.id === MT_ALLOWED_EXTENSION_ID);
  }

  function mtSanitizeTask(input) {
    if (!input || typeof input !== "object") return null;
    const orderId = String(input.orderId || "").trim();
    if (!/^[A-Za-z0-9_-]{3,64}$/.test(orderId)) return null;

    const taskId = String(
      input.taskId || ("mt-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6))
    ).slice(0, 80);

    const line = typeof input.line === "string" ? input.line.slice(0, MT_MAX_LINE) : "";

    let data = {};
    if (input.data && typeof input.data === "object" && !Array.isArray(input.data)) {
      try {
        const json = JSON.stringify(input.data);
        if (json.length <= MT_MAX_DATA_BYTES) data = JSON.parse(json);
      } catch (_) {
        data = {};
      }
    }

    return { taskId, orderId, line, data };
  }

  async function mtFindErpTab() {
    const tabs = await chrome.tabs.query({ url: MT_ERP_ORIGIN + "/*" });
    return tabs.find((t) => t.active) || tabs[0] || null;
  }

  function mtWaitForTabReady(tabId, timeoutMs) {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        chrome.tabs.get(tabId, (tab) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (tab && tab.status === "complete") {
            resolve(tab);
            return;
          }
          if (Date.now() - started > timeoutMs) {
            reject(new Error("ERP_TAB_TIMEOUT"));
            return;
          }
          setTimeout(check, 500);
        });
      };
      check();
    });
  }

  async function mtEnsureErpTab() {
    const existing = await mtFindErpTab();
    if (existing && existing.id) return existing;

    const tab = await chrome.tabs.create({ url: MT_ERP_ORDERS_URL, active: true });
    await mtWaitForTabReady(tab.id, 30000);
    return tab;
  }

  async function mtSendToErpTab(tabId, message) {
    let lastError = null;
    for (let i = 0; i < MT_SEND_RETRIES; i++) {
      try {
        return await chrome.tabs.sendMessage(tabId, message);
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, MT_SEND_RETRY_DELAY));
      }
    }
    throw new Error(
      "ERP_NOT_READY: " + String(lastError && lastError.message ? lastError.message : lastError)
    );
  }

  async function mtGetStatus(orderId) {
    const store = await chrome.storage.local.get({
      currentTask: null,
      taskQueue: [],
      lastStatusUpdate: null,
      activeSession: null,
      sessionLogs: [],
      autoReports: []
    });

    const orders = [];
    if (store.activeSession && Array.isArray(store.activeSession.orders)) {
      orders.push(...store.activeSession.orders);
    }
    for (const session of store.sessionLogs || []) {
      if (session && Array.isArray(session.orders)) orders.push(...session.orders);
    }

    let order = null;
    if (orderId) {
      order =
        orders
          .filter((o) => String(o && o.orderId) === String(orderId))
          .sort((a, b) =>
            String((b && b.timestamp) || "").localeCompare(String((a && a.timestamp) || ""))
          )[0] || null;
    } else if (orders.length) {
      order = orders[orders.length - 1];
    }

    let report = null;
    const reports = Array.isArray(store.autoReports) ? store.autoReports : [];
    if (orderId) {
      report =
        reports
          .filter((r) => String(r && r.orderNumber) === String(orderId))
          .slice(-1)[0] || null;
    } else if (reports.length) {
      report = reports[reports.length - 1];
    }

    return {
      ok: true,
      now: Date.now(),
      current: store.currentTask
        ? {
            taskId: store.currentTask.taskId || null,
            orderId: store.currentTask.orderId || null
          }
        : null,
      queueLength: Array.isArray(store.taskQueue) ? store.taskQueue.length : 0,
      lastStatus: store.lastStatusUpdate || null,
      session: store.activeSession
        ? {
            id: store.activeSession.id || null,
            startTime: store.activeSession.startTime || null,
            endTime: store.activeSession.endTime || null,
            orderCount: Array.isArray(store.activeSession.orders)
              ? store.activeSession.orders.length
              : 0
          }
        : null,
      order,
      report
    };
  }

  chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
    if (!mtAuthorized(sender)) {
      sendResponse({ ok: false, error: "UNAUTHORIZED" });
      return true;
    }
    if (!msg || typeof msg.action !== "string") {
      sendResponse({ ok: false, error: "BAD_REQUEST" });
      return true;
    }

    (async () => {
      try {
        if (msg.action === "MT_PING") {
          const tab = await mtFindErpTab();
          sendResponse({
            ok: true,
            version: chrome.runtime.getManifest().version,
            hasErpTab: Boolean(tab)
          });
          return;
        }

        if (msg.action === "MT_ERP_START") {
          const rawTasks = Array.isArray(msg.tasks) ? msg.tasks : [msg.task];
          const tasks = rawTasks
            .slice(0, MT_MAX_TASKS)
            .map(mtSanitizeTask)
            .filter(Boolean);

          if (!tasks.length) {
            sendResponse({ ok: false, error: "NO_VALID_TASKS" });
            return;
          }

          const tab = await mtEnsureErpTab();
          if (!tab || !tab.id) {
            sendResponse({ ok: false, error: "NO_ERP_TAB" });
            return;
          }

          const erpResponse = await mtSendToErpTab(tab.id, {
            action: "START_QUEUE",
            tasks,
            tabId: tab.id,
            delay: 800
          });

          sendResponse({
            ok: true,
            tabId: tab.id,
            taskIds: tasks.map((t) => t.taskId),
            erp: erpResponse || null
          });
          return;
        }

        if (msg.action === "MT_ERP_STATUS") {
          sendResponse(await mtGetStatus(msg.orderId || null));
          return;
        }

        if (msg.action === "MT_ERP_STOP") {
          const tab = await mtFindErpTab();
          if (!tab || !tab.id) {
            sendResponse({ ok: false, error: "NO_ERP_TAB" });
            return;
          }
          const erpResponse = await mtSendToErpTab(tab.id, { action: "STOP_QUEUE" });
          sendResponse({ ok: true, tabId: tab.id, erp: erpResponse || null });
          return;
        }

        sendResponse({ ok: false, error: "UNKNOWN_ACTION" });
      } catch (error) {
        sendResponse({
          ok: false,
          error: String(error && error.message ? error.message : error)
        });
      }
    })();

    return true;
  });
})();
