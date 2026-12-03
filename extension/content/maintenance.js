/* ============================================================================
   MY TEAM — Maintenance app bridge (content script)
   يعمل على صفحة تطبيق «مساعد الصيانة الذكي».
   العقد:
     المكتب → التطبيق: { source: "MYTEAM_OFFICE", type: "MT_ANALYZE_REQUEST", jobId, payload }
     التطبيق → المكتب: { source: "MAINTENANCE_APP", type: "MT_ACCEPTED", jobId }
     التطبيق → المكتب: { source: "MAINTENANCE_APP", type: "MT_ANALYZE_RESULT", jobId, ok, result?, error? }
   ============================================================================ */
(() => {
  if (window.__mtMaintenanceBridgeLoaded) return;
  window.__mtMaintenanceBridgeLoaded = true;

  const ACK_TIMEOUT_MS = 5000;
  const RESULT_TIMEOUT_MS = 3 * 60 * 1000;
  const pending = new Map();
  let appReady = false;

  function postToApp(message) {
    window.postMessage(message, "*");
  }

  function hello() {
    postToApp({ source: "MYTEAM_OFFICE", type: "MT_HELLO" });
  }

  hello();
  setTimeout(hello, 1500);

  function finish(jobId, result) {
    const entry = pending.get(jobId);
    if (!entry) return;
    pending.delete(jobId);
    clearTimeout(entry.ackTimer);
    clearTimeout(entry.resultTimer);
    chrome.runtime
      .sendMessage({ action: "MT_MAINTENANCE_RESULT", jobId, result })
      .catch(() => {});
  }

  function fail(jobId, error) {
    finish(jobId, { success: false, error });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== "MAINTENANCE_APP") return;

    if (data.type === "MT_READY") {
      appReady = true;
      return;
    }

    if (data.type === "MT_ACCEPTED") {
      const entry = pending.get(data.jobId);
      if (entry) {
        clearTimeout(entry.ackTimer);
        entry.accepted = true;
      }
      return;
    }

    if (data.type === "MT_ANALYZE_RESULT") {
      const entry = pending.get(data.jobId);
      if (!entry) return;

      if (data.ok === false) {
        fail(data.jobId, data.error || "MAINTENANCE_FAILED");
        return;
      }

      const result = data.result && typeof data.result === "object" ? data.result : {};
      finish(data.jobId, {
        success: true,
        orderId: entry.orderId,
        serialNumber: result.serialNumber ?? null,
        brand: result.brand ?? null,
        model: result.model ?? null,
        productType: result.productType ?? null,
        productionDate: result.productionDate ?? null,
        warrantyStatus: result.warrantyStatus ?? null,
        confidence:
          typeof result.confidence === "number" ? result.confidence : null,
        source: result.source ?? null,
        raw: result.raw ?? result,
      });
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.action !== "MT_MAINTENANCE_JOB") return;

    const jobId = msg.job?.id;
    const payload = msg.job?.payload || {};
    if (!jobId) {
      sendResponse({ ok: false, error: "MISSING_JOB_ID" });
      return true;
    }

    if (pending.has(jobId)) {
      sendResponse({ ok: true, duplicate: true });
      return true;
    }

    const orderId = payload.orderId || null;
    const entry = {
      orderId,
      accepted: false,
      ackTimer: null,
      resultTimer: null,
    };

    entry.ackTimer = setTimeout(() => {
      if (!entry.accepted) {
        fail(jobId, appReady ? "MAINTENANCE_NO_ACK" : "MAINTENANCE_APP_NOT_READY");
      }
    }, ACK_TIMEOUT_MS);

    entry.resultTimer = setTimeout(() => {
      fail(jobId, "MAINTENANCE_TIMEOUT");
    }, RESULT_TIMEOUT_MS);

    pending.set(jobId, entry);

    postToApp({
      source: "MYTEAM_OFFICE",
      type: "MT_ANALYZE_REQUEST",
      jobId,
      payload,
    });

    sendResponse({ ok: true });
    return true;
  });
})();
