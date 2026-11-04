import { z } from "zod";

/** Normalized editorial insets. These are not changing platform UI specifications. */
export const safeAreaSchema = z.object({
  left: z.number().finite().min(0).max(0.45).default(0.04),
  right: z.number().finite().min(0).max(0.45).default(0.04),
  top: z.number().finite().min(0).max(0.45).default(0.06),
  bottom: z.number().finite().min(0).max(0.45).default(0.08),
}).strict();
export type SafeArea = z.infer<typeof safeAreaSchema>;
const referenceSchema = z.object({ width: z.number().int().min(128).max(7680), height: z.number().int().min(128).max(7680) }).strict();
const minimumSchema = z.number().finite().min(12).max(120);
const editorial = safeAreaSchema.parse({});
export const SAFE_AREA_PROFILES = [
  { id: "editorial-portrait", version: 1, name: "Portrait · editorial", nameUk: "Вертикальний · редакційний", destination: "9:16", reference: { width: 1080, height: 1920 }, safeArea: editorial, minFontSize: 28, basis: "Editorial margins; review the destination's overlays." },
  { id: "editorial-landscape", version: 1, name: "Landscape · editorial", nameUk: "Горизонтальний · редакційний", destination: "16:9", reference: { width: 1920, height: 1080 }, safeArea: editorial, minFontSize: 28, basis: "Editorial margins; review the destination's overlays." },
  { id: "editorial-square", version: 1, name: "Square · editorial", nameUk: "Квадрат · редакційний", destination: "1:1", reference: { width: 1080, height: 1080 }, safeArea: editorial, minFontSize: 28, basis: "Editorial margins; review the destination's overlays." },
  { id: "editorial-feed", version: 1, name: "Feed portrait · editorial", nameUk: "Портрет для стрічки · редакційний", destination: "4:5", reference: { width: 1080, height: 1350 }, safeArea: editorial, minFontSize: 28, basis: "Editorial margins; review the destination's overlays." },
  { id: "spec-portrait-1080", version: 1, name: "Specification · 168–1330 px", nameUk: "ТЗ · 168–1330 px", destination: "9:16 · project specification", reference: { width: 1080, height: 1920 }, safeArea: { left: 0.04, right: 0.04, top: 168 / 1920, bottom: (1920 - 1330) / 1920 }, minFontSize: 28, basis: "Project specification interpreted on a 1080×1920 canvas. Vertical text band 168–1330 px; 4% side insets are editorial. Not an official social-platform guarantee." },
] as const;
export const SAFE_AREA_PROFILE_IDS = ["editorial-portrait", "editorial-landscape", "editorial-square", "editorial-feed", "spec-portrait-1080"] as const;
export const safeAreaProfileSchema = z.discriminatedUnion("id", [
  z.object({ id: z.enum(SAFE_AREA_PROFILE_IDS), version: z.literal(1) }).strict(),
  z.object({ id: z.literal("custom"), version: z.literal(1), name: z.string().trim().min(1).max(100), destination: z.string().trim().min(1).max(100), reference: referenceSchema, safeArea: safeAreaSchema, minFontSize: minimumSchema }).strict(),
]);
export type SafeAreaProfileBinding = z.infer<typeof safeAreaProfileSchema>;
export type SafeAreaTimeline = { width: number; height: number; safeAreaProfile?: SafeAreaProfileBinding };

export function resolveSafeArea(timeline: SafeAreaTimeline) {
  const binding = timeline.safeAreaProfile && safeAreaProfileSchema.parse(timeline.safeAreaProfile);
  const profile = binding?.id === "custom" ? { ...binding, basis: "Project-defined destination guide." }
    : binding ? SAFE_AREA_PROFILES.find(p => p.id === binding.id && p.version === binding.version)!
    : { id: "legacy", version: 1, name: "Default editorial margins", destination: "Current canvas", reference: { width: timeline.width, height: timeline.height }, safeArea: editorial, minFontSize: 28, basis: "Unchanged defaults for projects without a saved profile." };
  // Allow one output-pixel rounding when codecs require even dimensions.
  const aspectMatches = Math.abs(timeline.width * profile.reference.height - timeline.height * profile.reference.width) <= Math.max(profile.reference.width, profile.reference.height);
  return { ...profile, safeArea: { ...profile.safeArea }, reference: { ...profile.reference }, aspectMatches };
}

export function getSafeAreaGuide() {
  return { version: 1, minimumFontUnits: "pixels per 1080-pixel short edge", profiles: SAFE_AREA_PROFILES, bindingSchema: z.toJSONSchema(safeAreaProfileSchema),
    workflow: ["Discover a profile, or define a custom named destination with its reference canvas and normalized insets.", "Save it through set_safe_area_profile at the current revision. This changes review guides only, never clip timing, geometry, text or rendered pixels.", "To reflow a motion/HTML scene, request propose_editor_scene_layout, check applicable and its measured report, then explicitly apply set_scene_layout at the same revision. Inspect the complete timeline afterward. Changing guides never refits existing content.", "Inspect text at the saved revision. Per-call safeArea/minFontSize options override the profile for that inspection only.", "When changing aspect ratio, select a matching profile. A mismatched reference is reported; it is not silently reinterpreted as a valid platform guide.", "Inspect actual motion/HTML and media frames before release. Text inside images/video and platform UI are not inferred."] };
}
