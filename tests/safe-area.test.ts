import { expect, it } from "vitest";
import { applyEditorOperations } from "../packages/core/operations.js";
import { clipSchema, emptyTimeline, timelineSchema } from "../packages/core/schema.js";
import { checkTimeline } from "../packages/core/check.js";
import { resolveLayoutOptions } from "../packages/core/layout.js";
import { resolveSafeArea, safeAreaProfileSchema } from "../packages/core/safe-area.js";

it("preserves v1 pixels and clip data while saving, replacing and clearing a versioned guide", () => {
  const original = timelineSchema.parse({ ...emptyTimeline(), width: 1080, height: 1920, clips: [clipSchema.parse({ id: "caption", kind: "text", trackId: "titles", start: 0, duration: 2, text: "Власне відео", fontSize: 38, x: .1, y: .75, width: .8, height: .1 })] });
  expect(original.version).toBe(1);
  expect(timelineSchema.safeParse({ ...original, safeAreaProfile: { id: "spec-portrait-1080", version: 1 } }).success).toBe(false);
  const saved = applyEditorOperations(original, [{ type: "set_safe_area_profile", profile: { id: "spec-portrait-1080", version: 1 } }]);
  expect(saved.version).toBe(2); expect(saved.clips).toEqual(original.clips);
  expect(checkTimeline(original).issues.some(i => i.code === "SAFE_AREA")).toBe(false);
  expect(checkTimeline(saved).issues.some(i => i.code === "SAFE_AREA")).toBe(true);
  const styled = applyEditorOperations(saved, [{ type: "apply_style", styleId: "paper-notes" }]);
  expect(styled.safeAreaProfile).toEqual(saved.safeAreaProfile);
  const cleared = applyEditorOperations(saved, [{ type: "set_safe_area_profile", profile: null }]);
  expect(cleared).toEqual({ ...original, version: 2 });
  expect(safeAreaProfileSchema.safeParse({ id: "spec-portrait-1080", version: 2 }).success).toBe(false);
});

it("scales the explicit specification band, reports a changed format, and keeps inspection overrides transient", () => {
  const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 540, height: 960, safeAreaProfile: { id: "spec-portrait-1080", version: 1 } });
  const profile = resolveSafeArea(timeline);
  expect(profile.aspectMatches).toBe(true); expect(profile.safeArea.top * timeline.height).toBe(84);
  expect((1 - profile.safeArea.bottom) * timeline.height).toBeCloseTo(665, 8);
  expect(resolveSafeArea({ ...timeline, width: 1920, height: 1080 }).aspectMatches).toBe(false);
  expect(checkTimeline({ ...timeline, width: 1920, height: 1080 }).issues).toContainEqual(expect.objectContaining({ code: "SAFE_AREA_ASPECT", severity: "P1" }));
  const overridden = resolveLayoutOptions(timeline, { safeArea: { left: 0, right: 0, top: 0, bottom: 0 }, minFontSize: 40 });
  expect(overridden.minFontSize).toBe(40); expect(overridden.safeArea.top).toBe(0);
  expect(resolveLayoutOptions(timeline).safeArea.top).toBe(168 / 1920); expect(resolveLayoutOptions(timeline).minFontSize).toBe(28);
  expect(() => safeAreaProfileSchema.parse({ id: "custom", version: 1, name: "", destination: "Feed", reference: { width: 1080, height: 1350 }, safeArea: {}, minFontSize: 28 })).toThrow();
});
