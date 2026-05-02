export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { startAutoOrderScheduler } = await import("@/lib/auto-order-scheduler");
      startAutoOrderScheduler();
      console.log("[INSTRUMENTATION] Auto-order scheduler initialized successfully.");
    } catch (error) {
      console.error("[INSTRUMENTATION] Failed to initialize auto-order scheduler:", error);
    }
  }
}
