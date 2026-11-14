import { KitError } from "./errors.js";

const MINIMUM_MS = 30 * 60 * 1000;
const MAXIMUM_MS = 24 * 60 * 60 * 1000;
export const FRAME_STALL_MS = 5 * 60 * 1000;

/** Rendering is offline: allow one second per frame plus preparation, up to a day.
 * An explicit operator/CLI timeout remains a hard deadline. */
export function renderTimeoutMs(frames: number, explicit?: number) {
  if (!Number.isFinite(frames) || frames <= 0) throw new KitError("INVALID_INPUT", "Render must contain frames.");
  if (explicit !== undefined) {
    if (!Number.isFinite(explicit) || explicit < 1 || explicit > MAXIMUM_MS) throw new KitError("INVALID_INPUT", "Render timeout must be between 1 ms and 24 hours.");
    return Math.ceil(explicit);
  }
  return Math.min(MAXIMUM_MS, Math.max(MINIMUM_MS, 5 * 60 * 1000 + Math.ceil(frames) * 1000));
}

/** A wall deadline and a separate watchdog for stalled browser/encoder frames.
 * FFmpeg audio/mux stages retain their own process deadlines. */
export function createRenderBudget(frames: number, explicit?: number, parent?: AbortSignal) {
  const timeoutMs = renderTimeoutMs(frames, explicit), controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(new KitError("RENDER_TIMEOUT", "Render exceeded its time limit.", 503)), timeoutMs);
  deadline.unref();
  let stall: ReturnType<typeof setTimeout> | undefined;
  const signal = parent ? AbortSignal.any([controller.signal, parent]) : controller.signal;
  const pause = () => { clearTimeout(stall); stall = undefined; };
  const progress = () => {
    if (signal.aborted) return;
    if (stall) stall.refresh();
    else {
      stall = setTimeout(() => controller.abort(new KitError("RENDER_TIMEOUT", "Render stopped making frame progress for five minutes.", 503)), FRAME_STALL_MS);
      stall.unref();
    }
  };
  const error = () => controller.signal.aborted ? controller.signal.reason as KitError : new KitError("CANCELLED", "Render cancelled.", 499);
  return { signal, timeoutMs, progress, pause, error, dispose: () => { clearTimeout(deadline); pause(); } };
}
