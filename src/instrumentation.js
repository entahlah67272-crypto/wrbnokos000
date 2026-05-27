export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Prevent crashes on transient network or aborted socket errors
    process.on("uncaughtException", (error) => {
      const code = error?.code || error?.error?.code;
      const message = error?.message || String(error);
      if (code === "ECONNRESET" || message.includes("aborted")) {
        console.warn("[SYSTEM] Uncaught transient network/abort error ignored:", message);
        return;
      }
      console.error("[SYSTEM] Uncaught Exception:", error);
      process.exit(1);
    });

    process.on("unhandledRejection", (reason) => {
      const code = reason?.code || reason?.error?.code;
      const message = reason?.message || String(reason);
      if (code === "ECONNRESET" || message.includes("aborted")) {
        console.warn("[SYSTEM] Unhandled transient network/abort rejection ignored:", message);
        return;
      }
      console.error("[SYSTEM] Unhandled Rejection:", reason);
    });

    try {
      const { installColoredConsole } = await import("@/lib/colored-console");
      installColoredConsole();

      const { startAutoOrderScheduler } = await import("@/lib/auto-order-scheduler");
      startAutoOrderScheduler();
      console.log("[INSTRUMENTATION] Auto-order scheduler initialized successfully.");

      const { startWABot } = await import("@/lib/wa-bot");
      startWABot().catch(err => {
        console.warn("[INSTRUMENTATION] WhatsApp bot auto-start skipped or failed:", err?.message || err);
      });
    } catch (error) {
      console.error("[INSTRUMENTATION] Initialization error:", error);
    }
  }
}
