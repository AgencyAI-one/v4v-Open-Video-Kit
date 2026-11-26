import { timelineSchema, timelineDuration, timelineMediaIds, type Timeline } from "./schema.js";
import { creativeStyle } from "./library.js";
import { htmlMotionPackage } from "./html-motion.js";
import { resolveSafeArea } from "./safe-area.js";

export type CheckIssue = { severity: "P0" | "P1"; code: string; message: string; clipId?: string; time?: number; path?: string };
export type CheckReport = { ok: boolean; issues: CheckIssue[]; duration: number; frameCount: number; version: number; checkedAt?: string };
export function checkTimeline(raw: unknown, assets?: Iterable<string>): CheckReport {
  const result = timelineSchema.safeParse(raw);
  if (!result.success) return { ok: false, issues: result.error.issues.map(issue => ({ severity: "P0", code: "INVALID_TIMELINE", message: issue.message, path: issue.path.join(".") })), duration: 0, frameCount: 0, version: 0 };
  const timeline = result.data, issues: CheckIssue[] = [], duration = timelineDuration(timeline);
  const profile = resolveSafeArea(timeline), area = profile.safeArea;
  if (!profile.aspectMatches) issues.push({ severity: "P1", code: "SAFE_AREA_ASPECT", message: "The saved safe-area profile uses a different aspect ratio. Select a matching profile or define a custom destination guide." });
  const known = assets ? new Set(assets) : undefined;
  if (known) for (const id of timelineMediaIds(timeline)) if (!known.has(id)) issues.push({ severity: "P0", code: "MISSING_ASSET", message: `Missing media ${id}.`, path: id });
  if (!duration) issues.push({ severity: "P0", code: "EMPTY_TIMELINE", message: "Add a clip before rendering." });
  const styles = new Set([timeline.style?.id, ...timeline.clips.map(c => c.motion?.styleId)].filter((id): id is string => Boolean(id)));
  for (const id of styles) { try { creativeStyle(id, timeline.styleProfiles); } catch { issues.push({ severity: "P0", code: "UNKNOWN_STYLE", message: `Style ${id} is not installed.` }); } }
  for (const clip of timeline.clips) {
    if (timeline.tracks.find(t => t.id === clip.trackId)?.hidden) continue;
    const at = { clipId: clip.id, time: clip.start };
    if (clip.motion?.htmlPackageId) {
      const installed = htmlMotionPackage(clip.motion.htmlPackageId);
      if (!installed || installed.blockId !== clip.motion.blockId) issues.push({ ...at, severity: "P0", code: "HTML_PACKAGE_UNAVAILABLE", message: "This HTML package is not installed or does not match the motion block." });
    }
    if (clip.motion?.htmlPackageId === "hf-screen-focus" && Array.isArray(clip.motion.props.backgroundCrop)) {
      const props = clip.motion.props;
      const [x, y, width, height] = (props.backgroundCrop as number[]);
      const cards = [[props.cropX ?? .15, props.cropY ?? .2, props.cropWidth ?? .7, props.cropHeight ?? .35], props.card2Crop, props.card3Crop];
      const outside = cards.some(card => {
        if (!Array.isArray(card)) return false;
        const [left, top, w, h] = card.map(Number);
        return left < x - .0001 || top < y - .0001 || left + w > x + width + .0001 || top + h > y + height + .0001;
      });
      if (outside) issues.push({ ...at, severity: "P1", code: "SCENE_CROP_OUTSIDE_SCREEN", message: "A detail crop extends beyond the chosen screen rectangle. Check for included device surround or marketing art." });
    }
    if (clip.motion && ["product", "callout"].includes(clip.motion.blockId) && !clip.motion.mediaAssetId) issues.push({ ...at, severity: "P1", code: "MOTION_MISSING_MEDIA", message: "This block needs a product image or capture. Its media area is currently empty." });
    if (clip.motion?.blockId === "chart" && !(Array.isArray(clip.motion.props.values) && clip.motion.props.values.length)) issues.push({ ...at, severity: "P1", code: "CHART_MISSING_DATA", message: "Add verified chart values and their source; default statistics are not invented." });
    if (clip.kind === "shot" && !(clip.assetId || clip.shot?.resultAssetId)) issues.push({ ...at, severity: "P1", code: "SHOT_PLACEHOLDER", message: "This shot is a labelled placeholder. Generate it or replace it with your own video." });
    if (clip.kind === "text") {
      if (!clip.text.trim()) issues.push({ ...at, severity: "P1", code: "EMPTY_TEXT", message: "This text clip has no visible text." });
      if (clip.fontSize / Math.min(timeline.width, timeline.height) * 1080 < profile.minFontSize) issues.push({ ...at, severity: "P1", code: "SMALL_TEXT", message: `Base font size is below ${profile.minFontSize} px per 1080-pixel short edge. Measure text layout for actual scaled size.` });
      // Partial box overlap says nothing about the ink. The renderer measures
      // text, fitted backgrounds and animated geometry in the text layout check.
      const staticBox = !clip.rotation && !clip.animations?.length && clip.textAnimation === "none";
      const right = clip.x + clip.width, bottom = clip.y + clip.height;
      const outside = right <= area.left || clip.x >= 1 - area.right || bottom <= area.top || clip.y >= 1 - area.bottom;
      const fullPanel = clip.textBackground && clip.backgroundOpacity > 0 && clip.backgroundFit === "box";
      const panelCrossesSide = fullPanel && (clip.x < area.left || right > 1 - area.right);
      if (clip.text.trim() && staticBox && (outside || panelCrossesSide)) issues.push({ ...at, severity: "P1", code: "SAFE_AREA", message: "Text or its full-width background may extend beyond the editorial safe area. Measure actual text layout." });
      if (clip.wordTimings.some(w => w.end > clip.duration + 0.001)) issues.push({ ...at, severity: "P0", code: "WORD_TIMING", message: "Caption words extend beyond the clip." });
      if (clip.wordTimings.length && clip.wordTimings.map(w => w.text).join(" ") !== clip.text.trim().replace(/\s+/g, " ")) issues.push({ ...at, severity: "P1", code: "CAPTION_TEXT_CHANGED", message: "Words no longer match the caption. Word highlighting will be disabled." });
    }
  }
  const visible = timeline.clips.filter(c => c.kind !== "audio" && !timeline.tracks.find(t => t.id === c.trackId)?.hidden).sort((a, b) => a.start - b.start);
  let end = 0;
  for (const clip of visible) {
    if (clip.start > end + 1 / timeline.fps) issues.push({ severity: "P1", code: "VISUAL_GAP", message: `Only the background is visible from ${end.toFixed(2)} to ${clip.start.toFixed(2)} seconds.`, time: end });
    end = Math.max(end, clip.start + clip.duration);
  }
  if (end < duration - 1 / timeline.fps) issues.push({ severity: "P1", code: "VISUAL_GAP", message: "Audio continues after the last visible clip.", time: end });
  return { ok: !issues.some(i => i.severity === "P0"), issues, duration, frameCount: Math.ceil(duration * timeline.fps), version: timeline.version };
}

export function snapshotTimes(timeline: Timeline, limit = 12) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("Snapshot limit must be a positive integer.");
  const duration = timelineDuration(timeline);
  if (!duration) return [];
  const candidates = new Set([0, ...timeline.clips.filter(c => c.kind !== "audio").flatMap(c => [c.start + Math.min(c.duration / 2, 0.5), c.start + c.duration / 2]), Math.max(0, duration - 1 / timeline.fps)]);
  const times = [...candidates].filter(t => t < duration).sort((a, b) => a - b);
  if (limit === 1) return [times[Math.floor(times.length / 2)]];
  return times.length <= limit ? times : Array.from({ length: limit }, (_, i) => times[Math.round(i * (times.length - 1) / (limit - 1))]);
}

export function sceneMidpointTimes(timeline: Timeline, limit = 12) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("Snapshot limit must be a positive integer.");
  const tracks = new Set(timeline.tracks.filter(track => track.kind === "visual" && !track.hidden).map(track => track.id));
  const clips = timeline.clips.filter(clip => tracks.has(clip.trackId));
  const duration = timelineDuration(timeline);
  if (!duration || !clips.length) return snapshotTimes(timeline, limit);
  const last = Math.max(0, Math.ceil(duration * timeline.fps - 1e-8) - 1);
  const midpoint = (time: number) => Math.min(last, Math.floor(time * timeline.fps + 1e-8)) / timeline.fps;
  const boundaries = [...new Set(clips.map(clip => clip.start))].sort((a, b) => a - b);
  const times = boundaries.map((start, index) => midpoint((start + (boundaries[index + 1] ?? duration)) / 2));
  const sample = new Set([0, ...times, last / timeline.fps]);
  for (const index of Array.from({ length: limit }, (_, i) => i)) {
    if (sample.size >= Math.min(8, limit) || limit === 1) break;
    sample.add(Math.round(last * index / (limit - 1)) / timeline.fps);
  }
  const frames = [...sample].sort((a, b) => a - b);
  if (limit === 1) return [frames[Math.floor(frames.length / 2)]];
  if (frames.length <= limit) return frames;
  return Array.from({ length: limit }, (_, i) => frames[Math.round(i * (frames.length - 1) / (limit - 1))]);
}
