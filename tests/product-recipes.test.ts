import { describe, expect, it } from "vitest";
import { productRecipeSchema, recipeRequiredCopy } from "../packages/core/product-recipe.js";
import { PRODUCT_RECIPES, getProductRecipe } from "../packages/core/product-recipes.js";
import { planRecipeRemix, productRecipeHash, type RecipeRemixInput } from "../packages/core/recipe-remix.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { applyEditorOperations } from "../packages/core/operations.js";

const values = { product: "Own notes", audience: "Independent makers", problem: "Finding a note takes too long", action: "Find your note", benefit: "See the next action", proof: "4.8 / 5", cta: "Try your own project", before: "An unsorted list", after: "A grouped list", price: "$12 per month" };
const input = (): RecipeRemixInput => ({ values, facts: [{ key: "proof", value: values.proof, source: "Owner-approved test brief", verified: true }, { key: "price", value: values.price, source: "Owner-approved test price", verified: true }], defaultMediaAssetId: "own-video" });
const media = [{ id: "own-video", kind: "video" as const, duration: 60, hasAudio: true }, { id: "own-image", kind: "image" as const, duration: 0 }, { id: "voice", kind: "audio" as const, duration: 30, hasAudio: true }];

describe("portable product recipes", () => {
  it("has twelve original structures that compile to editable scenes in all declared formats", async () => {
    expect(PRODUCT_RECIPES).toHaveLength(12); expect(new Set(PRODUCT_RECIPES.map(r => r.id)).size).toBe(12);
    for (const recipe of PRODUCT_RECIPES) {
      expect(recipe.origin).toMatchObject({ kind: "original-library", license: "Apache-2.0" });
      expect(recipeRequiredCopy(recipe).every(key => key in values)).toBe(true);
      for (const [width, height] of [[1080, 1920], [1920, 1080], [1080, 1080], [1080, 1350]]) {
        const timeline = { ...emptyTimeline(), width, height }, before = structuredClone(timeline), plan = await planRecipeRemix(timeline, recipe, input(), media);
        const edited = applyEditorOperations(timeline, plan.operations);
        expect(timeline).toEqual(before); expect(edited.clips).toHaveLength(recipe.beats.length);
        expect(edited.clips.at(-1)!.start + edited.clips.at(-1)!.duration).toBe(recipe.durationSeconds);
        expect(edited.clips.every(c => c.motion?.htmlPackageId && c.motion.styleId === edited.styleProfiles![0].id)).toBe(true);
        expect(plan.timing).toContain("no speech synchronization"); expect(plan.reviewRequired).toBe(true);
      }
    }
  });
  it("rejects source content, arbitrary text templates, malformed cuts and impossible scene controls", () => {
    const recipe = getProductRecipe("ui-explainer");
    for (const extra of [{ transcript: "reference script" }, { sourceUrl: "https://example.com/source.mp4" }, { media: "data:video/mp4;base64,AAAA" }, { frames: ["frame.png"] }]) expect(productRecipeSchema.safeParse({ ...recipe, ...extra }).success).toBe(false);
    for (const change of [{ textTemplate: "COPY THE REFERENCE" }, { start: .2 }, { end: 0 }, { presentation: { crop: [0, 0, 1, 1] } }]) expect(productRecipeSchema.safeParse({ ...recipe, beats: [{ ...recipe.beats[0], ...change }, ...recipe.beats.slice(1)] }).success).toBe(false);
    expect(productRecipeSchema.safeParse({ ...recipe, beats: [recipe.beats[0], { ...recipe.beats[1], id: recipe.beats[0].id }, ...recipe.beats.slice(2)] }).success).toBe(false);
  });
  it("requires supplied verified claims and rejects missing/short or wrong-kind media", async () => {
    const recipe = getProductRecipe("result-first");
    await expect(planRecipeRemix(emptyTimeline(), recipe, { ...input(), facts: [] }, media)).rejects.toThrow("Verify the exact proof");
    await expect(planRecipeRemix(emptyTimeline(), recipe, { ...input(), values: { ...values, proof: "9.9 / 5" } }, media)).rejects.toThrow("Verify the exact proof");
    await expect(planRecipeRemix(emptyTimeline(), recipe, { ...input(), beats: [{ beatId: recipe.beats[0].id, headline: "An unsupported score" }] }, media)).rejects.toThrow("retain its verified value");
    await expect(planRecipeRemix(emptyTimeline(), recipe, { ...input(), defaultMediaAssetId: "missing" }, media)).rejects.toThrow("owned image/video");
    await expect(planRecipeRemix(emptyTimeline(), recipe, input(), media.map(a => ({ ...a, duration: .1 })))).rejects.toThrow("too short");
    await expect(planRecipeRemix(emptyTimeline(), getProductRecipe("founder-demo"), { ...input(), defaultMediaAssetId: "own-image" }, media)).rejects.toThrow("actual video");
  });
  it("aligns to real retained words with narration trim and speed without changing the original clip", async () => {
    const narration = clipSchema.parse({ id: "narration", kind: "audio", trackId: "voice", assetId: "voice", start: 2, trimStart: 1, speed: 2, duration: 5, wordTimings: Array.from({ length: 10 }, (_, i) => ({ text: `word${i}`, start: i + 1, end: i + 1.4 })) });
    const timeline = { ...emptyTimeline(), clips: [narration] }, before = structuredClone(timeline), recipe = getProductRecipe("ui-explainer");
    const plan = await planRecipeRemix(timeline, recipe, { ...input(), voiceClipId: narration.id }, media), edited = applyEditorOperations(timeline, plan.operations);
    expect(edited.clips[0]).toEqual(narration); expect(timeline).toEqual(before);
    const scenes = edited.clips.slice(1);
    expect(scenes[0].start).toBe(2); expect(scenes.at(-1)!.start + scenes.at(-1)!.duration).toBe(7);
    expect(scenes.every(c => narration.wordTimings.some(w => 2 + (w.start - 1) / 2 === c.start))).toBe(true);
    expect(plan.timing).toContain("source word seconds");
    await expect(planRecipeRemix(timeline, recipe, { ...input(), voiceClipId: narration.id, duration: 6 }, media)).rejects.toThrow("saved start/trim/speed/duration");
    await expect(planRecipeRemix({ ...timeline, clips: [{ ...narration, wordTimings: [] }] }, recipe, { ...input(), voiceClipId: narration.id }, media)).rejects.toThrow("genuine retained");
  });
  it("preserves manual edits and brand assets; recipe copies and style identities are stable", async () => {
    const recipe = getProductRecipe("ui-explainer"), original = getProductRecipe("ui-explainer"); recipe.beats[0].start = .2;
    expect(getProductRecipe("ui-explainer")).toEqual(original);
    expect(await productRecipeHash(original)).toBe(await productRecipeHash(getProductRecipe("ui-explainer")));
    const timeline = { ...emptyTimeline(), brand: { name: "Owned brand", accent: "#123456", logoAssetId: "own-image" }, clips: [clipSchema.parse({ id: "manual", kind: "image", trackId: "visual", assetId: "own-image", start: 0, duration: 1 })] };
    await expect(planRecipeRemix(timeline, original, input(), media)).rejects.toThrow("overlap");
    const plan = await planRecipeRemix(timeline, original, { ...input(), start: 2 }, media), edited = applyEditorOperations(timeline, plan.operations);
    expect(edited.brand).toEqual(timeline.brand); expect(edited.clips[0]).toEqual(timeline.clips[0]);
    expect(edited.clips.at(-1)!.motion!.mediaAssetId).toBe("own-image");
    const locked = structuredClone(timeline); locked.tracks.find(t => t.id === "visual")!.locked = true;
    await expect(planRecipeRemix(locked, original, { ...input(), start: 2 }, media)).rejects.toThrow("unlocked");
  });
});
