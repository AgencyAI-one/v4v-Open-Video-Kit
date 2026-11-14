import { afterEach, expect, it, vi } from "vitest";
import { createRenderBudget, renderTimeoutMs, FRAME_STALL_MS } from "../packages/local/render-budget.js";

afterEach(() => vi.useRealTimers());
it("scales the deadline for 5, 30 and 60 minute exports and preserves explicit limits", () => {
  expect(renderTimeoutMs(30)).toBe(1800000);
  for (const seconds of [300, 1800, 3600]) expect(renderTimeoutMs(seconds * 30)).toBe(Math.min(86400000, 300000 + seconds * 30 * 1000));
  expect(renderTimeoutMs(3600 * 60)).toBe(86400000);
  expect(renderTimeoutMs(108000, 1000)).toBe(1000);
  for (const value of [0, -1, NaN, Infinity, 86400001]) expect(() => renderTimeoutMs(30, value)).toThrow();
});
it("keeps a progressing long render alive beyond the old 30 minute cutoff", () => {
  vi.useFakeTimers(); const budget = createRenderBudget(9000);
  try {
    for (let i = 0; i < 37; i++) { budget.progress(); vi.advanceTimersByTime(60000); }
    expect(budget.signal.aborted).toBe(false);
    budget.pause(); vi.advanceTimersByTime(10 * 60000); expect(budget.signal.aborted).toBe(false);
  } finally { budget.dispose(); }
});
it("stops a hung frame, enforces explicit deadlines and releases timers", () => {
  vi.useFakeTimers(); const stalled = createRenderBudget(108000); stalled.progress();
  vi.advanceTimersByTime(FRAME_STALL_MS); expect(stalled.error()).toMatchObject({ code: "RENDER_TIMEOUT", message: expect.stringContaining("frame progress") }); stalled.dispose();
  const limited = createRenderBudget(108000, 1000); vi.advanceTimersByTime(1000);
  expect(limited.signal.aborted).toBe(true); expect(limited.error()).toMatchObject({ code: "RENDER_TIMEOUT" }); limited.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("preserves cancellation separately from render timeouts", () => {
  vi.useFakeTimers(); const parent = new AbortController(), budget = createRenderBudget(108000, undefined, parent.signal);
  parent.abort(); expect(budget.signal.aborted).toBe(true); expect(budget.error()).toMatchObject({ code: "CANCELLED" }); budget.dispose();
});
