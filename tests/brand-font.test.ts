import { beforeAll, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { brandFontSchema, createBrandFont, validateBrandFont, type BrandFont } from "../packages/core/brand-font.js";
import fontManifest from "../packages/core/font-manifest.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";

let font: BrandFont, replacement: BrandFont;
beforeAll(async () => {
  const make = async (id: string) => {
    const face = fontManifest.find(f => f.id === id)!.faces.find(f => f.path.includes("latin."))!;
    return createBrandFont(await readFile(path.join(process.cwd(), "public", face.path)), { family: id, source: "Bundled test font", license: "OFL-1.1" });
  };
  font = await make("oswald"); replacement = await make("inter");
});
it("embeds real fonts with verified hashes and rejects corrupt data and unsupported files", async () => {
  expect(await validateBrandFont(font)).toEqual(font);
  await expect(validateBrandFont({ ...font, faces: [{ ...font.faces[0], sha256: "0".repeat(64) }] })).rejects.toThrow("integrity");
  await expect(createBrandFont(new TextEncoder().encode("<script>invalid font</script>"), { family: "Invalid", source: "test" })).rejects.toThrow("supported font");
  expect(brandFontSchema.safeParse({ ...font, faces: [{ ...font.faces[0], weight: "400; src:url(https://example.com)" }] }).success).toBe(false);
});
it("keeps one project font for ordinary text, and preserves locked scene/text fonts on brand changes", () => {
  const timeline = { ...emptyTimeline(), version: 2 as const, clips: [
    ...Array.from({ length: 10 }, (_, i) => clipSchema.parse({ id: `text-${i}`, kind: "text", trackId: "titles", start: i, duration: 1, text: "Original caption" })),
    clipSchema.parse({ id: "scene", kind: "motion", trackId: "visual", start: 0, duration: 1, motion: { blockId: "title", htmlPackageId: "hf-type-reveal", props: { title: "Original scene" } } }),
  ] };
  const branded = applyEditorOperations(timeline, [{ type: "set_brand", brand: { customFont: font } }]);
  expect(branded.clips[0].useBrandFont).toBe(true);
  expect(JSON.stringify(branded).split(font.faces[0].data)).toHaveLength(2);
  branded.clips[0].styleLocked = true; branded.clips[10].styleLocked = true;
  const updated = applyEditorOperations(branded, [{ type: "set_brand", brand: { customFont: replacement } }]);
  expect(updated.brand!.customFont).toEqual(replacement);
  expect(updated.clips[0].customFont).toEqual(font); expect(updated.clips[0].useBrandFont).toBeUndefined();
  expect(updated.clips[10].motion!.styleOverrides!.customFont).toEqual(font);
  expect(updated.clips[1].useBrandFont).toBe(true);
  const recolored = applyEditorOperations(updated, [{ type: "set_brand", brand: { accent: "#e97893" } }]);
  expect(recolored.brand).toMatchObject({ accent: "#e97893", customFont: replacement });
  expect(recolored.clips[1].useBrandFont).toBe(true);
  const cleared = applyEditorOperations(recolored, [{ type: "set_brand", brand: { font: "inter", customFont: null } }]);
  expect(cleared.clips[1].useBrandFont).toBeUndefined(); expect(cleared.clips[0].customFont).toEqual(font);
});
it("pins a locked bundled-font scene when the project imports its first custom font", () => {
  const timeline = { ...emptyTimeline(), version: 2 as const, clips: [clipSchema.parse({ id: "locked", kind: "motion", trackId: "visual", start: 0, duration: 1, styleLocked: true, motion: { blockId: "title", htmlPackageId: "hf-type-reveal", props: { title: "Keep this look" } } })] };
  const updated = applyEditorOperations(timeline, [{ type: "set_brand", brand: { customFont: font } }]);
  expect(updated.clips[0].motion!.styleOverrides!.customFont).toBeNull();
});
