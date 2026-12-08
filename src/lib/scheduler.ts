import { processQueue, recoverStuckPosts } from "./publisher";

declare global {
  var __shotexScheduler: ReturnType<typeof setInterval> | undefined;
}

/** Runs the post queue every minute. Started once from instrumentation.ts. */
export function startScheduler() {
  if (globalThis.__shotexScheduler) return;
  try {
    recoverStuckPosts();
  } catch (err) {
    console.error("[shotex] could not recover stuck posts:", err instanceof Error ? err.message : err);
  }
  const tick = async () => {
    try {
      const r = await processQueue();
      if (r.published || r.failed) console.log(`[shotex] queue: ${r.published} published, ${r.failed} failed`);
    } catch (err) {
      console.error("[shotex] queue run failed:", err instanceof Error ? err.message : err);
    }
  };
  globalThis.__shotexScheduler = setInterval(tick, 60_000);
  setTimeout(tick, 5_000);
}
