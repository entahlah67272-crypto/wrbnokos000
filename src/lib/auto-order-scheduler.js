/**
 * Automatic background schedulers for orders and topups.
 * Runs directly in-process so notifications can still fire even when no page is open.
 */

let autoCheckInterval = null;
let autoCancelInterval = null;
let autoTopupCheckInterval = null;
let autoCheckRunning = false;
let autoCancelRunning = false;
let autoTopupCheckRunning = false;

const AUTO_CHECK_INTERVAL_MS = 5 * 1000;
const AUTO_CANCEL_INTERVAL_MS = 120 * 1000;
const AUTO_TOPUP_CHECK_INTERVAL_MS = 15 * 1000;
const AUTO_CHECK_TIMEOUT_MS = 90 * 1000;
const AUTO_CANCEL_TIMEOUT_MS = 90 * 1000;
const AUTO_TOPUP_TIMEOUT_MS = 90 * 1000;

async function withLongRunWarning(promise, timeoutMs, label) {
  let isFinished = false;
  const timeoutId = setTimeout(() => {
    if (!isFinished) {
      console.warn(`[AUTO-OPS] ${label} is still running after ${timeoutMs}ms.`);
    }
  }, timeoutMs);

  try {
    return await promise;
  } finally {
    isFinished = true;
    clearTimeout(timeoutId);
  }
}

async function ensureTelegramBotReady(reason) {
  try {
    const { ensureTelegramBotStarted } = await import("@/lib/telegram-bot");
    ensureTelegramBotStarted({ reason });
  } catch (error) {
    console.error("[AUTO-OPS] Failed to initialize Telegram bot:", error?.message || String(error));
  }
}

async function triggerAutoCheck() {
  if (autoCheckRunning) {
    console.warn("[AUTO-OPS] Auto-check skipped because previous run is still in progress.");
    return false;
  }

  autoCheckRunning = true;
  try {
    await ensureTelegramBotReady("scheduler-auto-check");
    const { autoCheckOtpStatus } = await import("@/lib/auto-order-check");
    const result = await withLongRunWarning(autoCheckOtpStatus(), AUTO_CHECK_TIMEOUT_MS, "Auto-check");
    if (Number(result?.checkedCount || 0) > 0 || Number(result?.updatedCount || 0) > 0 || Number(result?.notificationCount || 0) > 0) {
      console.log("[AUTO-OPS] Auto-check completed:", result);
    }
    return true;
  } catch (error) {
    console.error("[AUTO-OPS] Error running auto-check:", error?.message || String(error));
    return false;
  } finally {
    autoCheckRunning = false;
  }
}

async function triggerAutoCancel() {
  if (autoCancelRunning) {
    console.warn("[AUTO-OPS] Auto-cancel skipped because previous run is still in progress.");
    return false;
  }

  autoCancelRunning = true;
  try {
    const { autoCancelExpiredOrders } = await import("@/lib/auto-order-check");
    const result = await withLongRunWarning(autoCancelExpiredOrders(), AUTO_CANCEL_TIMEOUT_MS, "Auto-cancel");
    if (Number(result?.canceledCount || 0) > 0 || Number(result?.refundedTotal || 0) > 0) {
      console.log("[AUTO-OPS] Auto-cancel completed:", result);
    }
    return true;
  } catch (error) {
    console.error("[AUTO-OPS] Error running auto-cancel:", error?.message || String(error));
    return false;
  } finally {
    autoCancelRunning = false;
  }
}

async function triggerAutoTopupCheck() {
  if (autoTopupCheckRunning) {
    console.warn("[AUTO-OPS] Auto-topup check skipped because previous run is still in progress.");
    return false;
  }

  autoTopupCheckRunning = true;
  try {
    await ensureTelegramBotReady("scheduler-auto-topup");
    const { autoCheckPendingTopups } = await import("@/lib/auto-topup-check");
    const result = await withLongRunWarning(autoCheckPendingTopups(), AUTO_TOPUP_TIMEOUT_MS, "Auto-topup check");
    if (Number(result?.checkedCount || 0) > 0 || Number(result?.updatedCount || 0) > 0 || Number(result?.creditedCount || 0) > 0 || Number(result?.notificationCount || 0) > 0) {
      console.log("[AUTO-OPS] Auto-topup check completed:", result);
    }
    return true;
  } catch (error) {
    console.error("[AUTO-OPS] Error running auto-topup check:", error?.message || String(error));
    return false;
  } finally {
    autoTopupCheckRunning = false;
  }
}

function runSoon(label, task, delayMs) {
  setTimeout(() => {
    task().catch((error) => {
      console.error(`[AUTO-OPS] ${label} startup run failed:`, error?.message || String(error));
    });
  }, delayMs);
}

export function startAutoOrderScheduler() {
  if (typeof window !== "undefined") {
    return;
  }

  console.log("[AUTO-OPS] Starting automatic schedulers...");
  ensureTelegramBotReady("scheduler-startup").catch(() => null);

  if (!autoCheckInterval) {
    autoCheckInterval = setInterval(() => {
      triggerAutoCheck().catch((error) => {
        console.error("[AUTO-OPS] Auto-check interval error:", error);
      });
    }, AUTO_CHECK_INTERVAL_MS);
    console.log(`[AUTO-OPS] Auto-check scheduled every ${AUTO_CHECK_INTERVAL_MS / 1000}s`);
    runSoon("Auto-check", triggerAutoCheck, 2_000);
  }

  if (!autoCancelInterval) {
    autoCancelInterval = setInterval(() => {
      triggerAutoCancel().catch((error) => {
        console.error("[AUTO-OPS] Auto-cancel interval error:", error);
      });
    }, AUTO_CANCEL_INTERVAL_MS);
    console.log(`[AUTO-OPS] Auto-cancel scheduled every ${AUTO_CANCEL_INTERVAL_MS / 1000}s`);
    runSoon("Auto-cancel", triggerAutoCancel, 5_000);
  }

  if (!autoTopupCheckInterval) {
    autoTopupCheckInterval = setInterval(() => {
      triggerAutoTopupCheck().catch((error) => {
        console.error("[AUTO-OPS] Auto-topup interval error:", error);
      });
    }, AUTO_TOPUP_CHECK_INTERVAL_MS);
    console.log(`[AUTO-OPS] Auto-topup check scheduled every ${AUTO_TOPUP_CHECK_INTERVAL_MS / 1000}s`);
    runSoon("Auto-topup", triggerAutoTopupCheck, 3_500);
  }
}

export function stopAutoOrderScheduler() {
  if (autoCheckInterval) {
    clearInterval(autoCheckInterval);
    autoCheckInterval = null;
    console.log("[AUTO-OPS] Auto-check scheduler stopped");
  }

  if (autoCancelInterval) {
    clearInterval(autoCancelInterval);
    autoCancelInterval = null;
    console.log("[AUTO-OPS] Auto-cancel scheduler stopped");
  }

  if (autoTopupCheckInterval) {
    clearInterval(autoTopupCheckInterval);
    autoTopupCheckInterval = null;
    console.log("[AUTO-OPS] Auto-topup scheduler stopped");
  }
}

export function isAutoOrderSchedulerRunning() {
  return Boolean(autoCheckInterval && autoCancelInterval && autoTopupCheckInterval);
}
