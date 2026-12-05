/* ============================================================================
   MY TEAM — Bridge extension (mediator only)
   - Polls the office for bridge jobs.
   - Sends ERP jobs to ElArabyDev (it does the actual injection).
   - Relays maintenance-app requests/results.
   - Receives Messenger captures from the content script.
   ============================================================================ */

const DEFAULT_OFFICE_URL = "http://localhost:3000";
const ALLOWED_OFFICE_ORIGINS = new Set([new URL(DEFAULT_OFFICE_URL).origin]);

function normalizeOfficeUrl(value) {
  let parsed;
  try {
    parsed = new URL(String(value || DEFAULT_OFFICE_URL));
  } catch (_) {
    throw new Error("INVALID_OFFICE_URL");
  }
  if (
    !ALLOWED_OFFICE_ORIGINS.has(parsed.origin) ||
    parsed.username || parsed.password ||
    (parsed.pathname !== "/" && parsed.pathname !== "") ||
    parsed.search || parsed.hash
  ) {
    throw new Error("OFFICE_ORIGIN_NOT_ALLOWED");
  }
  return parsed.origin;
}
const POLL_ALARM = "mt-office-poll";
const POLL_PERIOD_MINUTES = 1;
const ERP_STATUS_INTERVAL_MS = 2000;
const ERP_TIMEOUT_MS = 4 * 60 * 1000;
const MAINTENANCE_TIMEOUT_MS = 3 * 60 * 1000;
const FETCH_TIMEOUT_MS = 90000; // 90 second timeout for office API calls (large images)

let polling = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Fetch with timeout to prevent hanging - returns response or throws FETCH_TIMEOUT
async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(); // abort without reason to avoid "signal is aborted without reason" message
  }, timeoutMs);
  
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return response;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("FETCH_TIMEOUT");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function getConfig() {
  const stored = await chrome.storage.local.get({
    officeUrl: DEFAULT_OFFICE_URL,
    bridgeToken: "",
    elarabyExtensionId: "",
  });

  try {
    stored.officeUrl = normalizeOfficeUrl(stored.officeUrl);
  } catch (_) {
    stored.officeUrl = DEFAULT_OFFICE_URL;
    await chrome.storage.local.set({ officeUrl: stored.officeUrl });
  }

  if (stored.bridgeToken && stored.elarabyExtensionId) return stored;

  try {
    const response = await fetch(`${stored.officeUrl}/api/bridge/config`, {
      cache: "no-store",
    });
    if (!response.ok) return stored;
    const data = await response.json();
    if (!data || data.ok !== true) return stored;

    const next = {
      officeUrl: stored.officeUrl,
      bridgeToken: data.token || stored.bridgeToken,
      elarabyExtensionId: data.elarabyExtensionId || stored.elarabyExtensionId,
    };
    await chrome.storage.local.set(next);
    return next;
  } catch (_) {
    return stored;
  }
}

async function officeFetch(path, options = {}, retried = false) {
  const cfg = await getConfig();
  if (!cfg.bridgeToken) throw new Error("OFFICE_NOT_CONFIGURED");

  const response = await fetchWithTimeout(`${cfg.officeUrl}${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      "x-bridge-token": cfg.bridgeToken,
      ...(options.headers || {}),
    },
  });

  if (response.status === 401 && !retried) {
    await chrome.storage.local.remove(["bridgeToken"]);
    return officeFetch(path, options, true);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `OFFICE_${response.status}`);
  }
  return data;
}

function buildLine(payload) {
  const parts = [
    ["OrderID", payload.orderId],
    ["Brand", payload.brand],
    ["Product", payload.product || payload.deviceType],
    ["Model", payload.model],
    ["Serial", payload.serial],
    ["Serial2", payload.serial2],
    ["Date", payload.warrantyDate || payload.date],
    ["Status", payload.status],
    ["Notes", payload.notes],
    ["Technician", payload.technician],
    ["ProblemCode", payload.problemCode],
    ["FaultCode", payload.faultCode],
  ];

  return parts
    .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== "")
    .map(([key, value]) => `${key}: ${String(value).trim()}`)
    .join(" | ");
}

function buildTask(job) {
  const payload = job.payload || {};
  return {
    taskId: `mt-${job.id}`,
    orderId: String(payload.orderId || "").trim(),
    line: buildLine(payload),
    data: {
      brand: payload.brand || "",
      product: payload.product || payload.deviceType || "",
      model: payload.model || "",
      serial: payload.serial || "",
      serial2: payload.serial2 || "",
      date: payload.date || "",
      warrantyDate: payload.warrantyDate || payload.date || "",
      status: payload.status || "",
      notes: payload.notes || "",
      technician: payload.technician || "",
      problemCode: payload.problemCode || "",
      faultCode: payload.faultCode || "",
    },
  };
}

function mapErpResult(status, payload) {
  if (!status || status.ok === false) {
    return {
      success: false,
      error: status?.error || "ERP_STATUS_FAILED",
      readback: { internalOrderId: payload.internalOrderId || null },
    };
  }

  const order = status.order;
  const saveOk = order?.saveResult?.ok === true;
  const skipped = order?.status === "skipped";
  const notFound = order?.status === "not-found";
  const saveFailed =
    order?.status === "save-failed" || status.lastStatus?.status === "save-failed";
  const success = Boolean(saveOk || skipped);

  const readback = {
    internalOrderId: payload.internalOrderId || null,
    orderId: payload.orderId || null,
    serial:
      order?.fieldResults?.serial?.value ??
      order?.existingPortalData?.serial ??
      null,
    brand:
      order?.fieldResults?.brand?.selected ??
      order?.existingPortalData?.brand ??
      null,
    model:
      order?.fieldResults?.model?.selected ??
      order?.existingPortalData?.model ??
      null,
  };

  return {
    success,
    readback,
    error: success
      ? null
      : notFound
        ? "ORDER_NOT_FOUND_IN_ERP"
        : saveFailed
          ? "ERP_SAVE_FAILED"
          : status.lastStatus?.message || "ERP_NOT_VERIFIED",
    status: order?.status || status.lastStatus?.status || "unknown",
    report: order || null,
  };
}

async function postResult(jobId, result) {
  try {
    await officeFetch(`/api/bridge/jobs/${encodeURIComponent(jobId)}/result`, {
      method: "POST",
      body: JSON.stringify({
        result,
        error: result.success ? null : result.error || "FAILED",
      }),
    });
  } catch (error) {
    console.warn("[MY TEAM] postResult failed:", error);
  }
}

async function waitForErpResult(extensionId, orderId) {
  const started = Date.now();
  let last = null;

  while (Date.now() - started < ERP_TIMEOUT_MS) {
    try {
      const status = await chrome.runtime.sendMessage(extensionId, {
        action: "MT_ERP_STATUS",
        orderId,
      });

      if (status?.ok) {
        last = status;
        const order = status.order;
        if (
          order &&
          ["done", "save-failed", "not-found", "skipped"].includes(order.status)
        ) {
          return status;
        }
        if (
          !status.current &&
          status.queueLength === 0 &&
          status.lastStatus?.status === "batch-done"
        ) {
          return status;
        }
      }
    } catch (_) {
      // ElArabyDev may be reloading; keep polling.
    }

    await sleep(ERP_STATUS_INTERVAL_MS);
  }

  return last || { ok: false, error: "ERP_TIMEOUT" };
}

async function runErpJob(job) {
  const cfg = await getConfig();
  if (!cfg.elarabyExtensionId) {
    await postResult(job.id, { success: false, error: "ELARABY_ID_NOT_CONFIGURED" });
    return;
  }

  let claimed;
  try {
    const claim = await officeFetch(
      `/api/bridge/jobs/${encodeURIComponent(job.id)}/claim`,
      { method: "POST", body: "{}" },
    );
    claimed = claim.job || job;
  } catch (error) {
    console.warn("[MY TEAM] claim failed:", error);
    return;
  }

  const payload = claimed.payload || {};
  const task = buildTask(claimed);
  if (!task.orderId) {
    await postResult(claimed.id, { success: false, error: "MISSING_ERP_ORDER_ID" });
    return;
  }

  let start;
  try {
    start = await chrome.runtime.sendMessage(cfg.elarabyExtensionId, {
      action: "MT_ERP_START",
      tasks: [task],
    });
  } catch (error) {
    await postResult(claimed.id, {
      success: false,
      error: `ELARABY_UNAVAILABLE: ${error instanceof Error ? error.message : String(error)}`,
    });
    return;
  }

  if (!start || start.ok !== true) {
    await postResult(claimed.id, {
      success: false,
      error: start?.error || "ERP_START_FAILED",
    });
    return;
  }

  const finalStatus = await waitForErpResult(cfg.elarabyExtensionId, task.orderId);
  await postResult(claimed.id, mapErpResult(finalStatus, payload));
}

async function dispatchMaintenanceJob(job) {
  let claimed;
  try {
    const claim = await officeFetch(
      `/api/bridge/jobs/${encodeURIComponent(job.id)}/claim`,
      { method: "POST", body: "{}" },
    );
    claimed = claim.job || job;
  } catch (error) {
    console.warn("[MY TEAM] maintenance claim failed:", error);
    return;
  }

  const tabs = await chrome.tabs.query({
    url: [
      "https://ais-dev-mzbf7e5b2he2srmacrw3oo-4854267627.europe-west2.run.app/*",
      "https://ai.studio/*",
    ],
  });
  const tab = tabs.find((item) => item.active) || tabs[0];

  if (!tab || !tab.id) {
    await postResult(claimed.id, { success: false, error: "MAINTENANCE_APP_NOT_OPEN" });
    return;
  }

  try {
    await chrome.tabs.sendMessage(tab.id, {
      action: "MT_MAINTENANCE_JOB",
      job: { id: claimed.id, payload: claimed.payload },
      timeoutMs: MAINTENANCE_TIMEOUT_MS,
    });
  } catch (error) {
    await postResult(claimed.id, {
      success: false,
      error: `MAINTENANCE_DISPATCH_FAILED: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }
}

async function pollOffice() {
  if (polling) return;
  polling = true;

  try {
    const cfg = await getConfig();
    const data = await officeFetch("/api/bridge/jobs?status=pending");
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];

    for (const job of jobs) {
      if (job.type === "erp_inject") {
        // ERP jobs wait until ElArabyDev's ID is configured; maintenance jobs don't need it.
        if (!cfg.elarabyExtensionId) continue;
        await runErpJob(job);
      } else if (job.type === "maintenance_analyze") {
        await dispatchMaintenanceJob(job);
      }
    }
  } catch (error) {
    console.warn("[MY TEAM] poll failed:", error);
  } finally {
    polling = false;
  }
}

async function captureMessages(payload) {
  const text = String(payload?.text || "").trim();
  const rawAttachments = Array.isArray(payload?.attachments) ? payload.attachments : [];
  const structured = Array.isArray(payload?.structured) ? payload.structured : [];
  const bestSerialImage = payload?.bestSerialImage ?? null; // New: best image for serial extraction

  if (!text && rawAttachments.length === 0) throw new Error("EMPTY_CAPTURE");

  const attachments = rawAttachments.map((item) => {
    if (typeof item === "string") {
      return { name: "capture.jpg", mime: "image/jpeg", url: item };
    }
    // Content script now sends { url, dataUrl, mime, name } — pass through
    return {
      name: item.name ?? "capture.jpg",
      mime: item.mime ?? "image/jpeg",
      dataUrl: item.dataUrl ?? undefined,
      url: item.url ?? undefined,
      // Mark if this is the best serial candidate
      serialCandidate: item.serialCandidate === true,
      score: item.score ?? undefined,
    };
  });

  try {
    return await officeFetch("/api/inbox", {
      method: "POST",
      body: JSON.stringify({
        source: "capture",
        rawText: text,
        attachments,
        structured, // Khalifa's extracted fields
        bestSerialImage, // Pass through best serial image info
      }),
    });
  } catch (error) {
    console.error("[MY TEAM] captureMessages failed:", error);
    throw error;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_PERIOD_MINUTES });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_PERIOD_MINUTES });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL_ALARM) pollOffice();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.action !== "string") return;

  if (msg.action === "MT_CAPTURE_MESSAGES") {
    captureMessages(msg.payload)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
    return true;
  }

  if (msg.action === "MT_MAINTENANCE_RESULT") {
    postResult(msg.jobId, msg.result)
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
    return true;
  }

  if (msg.action === "MT_GET_STATUS") {
    getConfig()
      .then((cfg) =>
        sendResponse({
          ok: true,
          configured: Boolean(cfg.bridgeToken && cfg.elarabyExtensionId),
          officeUrl: cfg.officeUrl,
          elarabyExtensionId: cfg.elarabyExtensionId,
        }),
      )
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  return;
});

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  const origin = sender?.origin || "";
  if (origin !== new URL(DEFAULT_OFFICE_URL).origin) {
    sendResponse({ ok: false, error: "UNAUTHORIZED" });
    return true;
  }

  if (msg?.action === "MT_PING") {
    sendResponse({
      ok: true,
      version: chrome.runtime.getManifest().version,
      id: chrome.runtime.id,
    });
    return true;
  }

  if (msg?.action === "MT_CONFIGURE") {
    chrome.storage.local
      .set({
        officeUrl: normalizeOfficeUrl(msg.officeUrl || DEFAULT_OFFICE_URL),
        bridgeToken: msg.bridgeToken || "",
        elarabyExtensionId: msg.elarabyExtensionId || "",
      })
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
    return true;
  }

  if (msg?.action === "MT_REFRESH_CONFIG") {
    chrome.storage.local
      .remove(["bridgeToken", "elarabyExtensionId"])
      .then(() => getConfig())
      .then((cfg) =>
        sendResponse({
          ok: true,
          configured: Boolean(cfg.bridgeToken && cfg.elarabyExtensionId),
          elarabyExtensionId: cfg.elarabyExtensionId,
        }),
      )
      .catch((error) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
    return true;
  }

  if (msg?.action === "MT_POLL_NOW") {
    pollOffice()
      .then(() => sendResponse({ ok: true }))
      .catch((error) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
    return true;
  }

  sendResponse({ ok: false, error: "UNKNOWN_ACTION" });
  return true;
});

// Wake up once when the service worker starts.
pollOffice().catch(() => {});
