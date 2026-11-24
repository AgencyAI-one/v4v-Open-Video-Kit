import { expect, it } from "vitest";
import { LIBRARY_RECIPES, REVIEWED_SOURCES, REVIEWED_SHADER_IDS, getReviewedLibraryGuide, getLibraryReference, creativeAgentPrompt, searchReviewedReferences } from "../packages/core/reviewed-libraries.js";
import { libraryScenePropsSchema, libraryNodeSchema, PAINTED_EMOTIONS } from "../packages/core/library-scene-props.js";
import { errorResult } from "../packages/local/errors.js";
import { planLibraryScene } from "../packages/core/library-scene-plan.js";
import { applyEditorOperations } from "../packages/core/operations.js";
import { emptyTimeline, timelineMediaIds, remapTimelineMedia, timelineSchema } from "../packages/core/schema.js";
import { getCreativeItem } from "../packages/core/creative-item.js";
import { samplePaintedExpression } from "../packages/renderer/vendor/painted-expressions.js";

const media = [{ id: "owned-one", kind: "image" }, { id: "owned-two", kind: "image" }];
it("plans all installed recipes as validated editable native operations without replacing existing material", () => {
  for (const recipe of LIBRARY_RECIPES) {
    const portrait = emptyTimeline();
    const before = "requiredAspect" in recipe ? { ...portrait, width: 1920, height: 1080 } : portrait;
    const props = { recipeId: recipe.id, title: "Our actual story", items: ["One", "Two"], assetIds: media.slice(0,recipe.minMedia).map(item=>item.id), ...(recipe.id === "data-story" ? { values: [2,4], source: "Illustrative authored test data" } : {}) };
    if ("requiredAspect" in recipe) {
      try { planLibraryScene(portrait, { id: "scene", start: 0, duration: 2, props }, media); }
      catch (cause) {
        expect(errorResult(cause).error).toMatchObject({ code: "INVALID_INPUT", message: expect.stringContaining("requires a 16:9 canvas") });
      }
      expect(() => planLibraryScene(portrait, { id: "scene", start: 0, duration: 2, props }, media)).toThrow();
    }
    const result = planLibraryScene(before, { id: "scene", start: 0, duration: 2, props }, media);
    const next = applyEditorOperations(before,result.operations);
    expect(next.clips[0].motion?.blockId).toBe("library"); expect(next.clips[0].motion?.props.recipeId).toBe(recipe.id);
    expect(timelineSchema.safeParse(next).success).toBe(true); expect(before.clips).toEqual([]);
    expect(getCreativeItem("block",recipe.id)).toHaveProperty("operation","plan_library_scene");
  }
});
it("rejects executable payloads, URL/path media references, unbounded work and missing data sources", () => {
  for (const extra of [{script:"alert(1)"},{html:"<iframe>"},{shader:"void main(){}"},{nodes:[{kind:"script"}]},{nodes:Array.from({length:65},()=>({kind:"rect"}))},{intensity:Infinity},{nodes:Array.from({length:9},(_,i)=>({kind:"image",assetId:"owned-"+i}))},{assetIds:["https://example.test/a.png"]},{assetIds:["../../secret"]}])
    expect(libraryScenePropsSchema.safeParse({recipeId:"custom-layers",...extra}).success).toBe(false);
  expect(libraryNodeSchema.safeParse({kind:"image",assetId:"file:///secret"}).success).toBe(false);
  expect(libraryNodeSchema.safeParse({kind:"rect",motion:"fetch"}).success).toBe(false);
  expect(libraryScenePropsSchema.safeParse({recipeId:"data-story",values:[1,2]}).success).toBe(false);
  expect(libraryScenePropsSchema.safeParse({recipeId:"custom-layers",title:"<script>alert(1)</script>"}).success).toBe(true);
});
it("enforces project media membership and preserves nested asset references across bundle remapping", () => {
  const props={recipeId:"custom-layers" as const,title:"Owned picture",nodes:[{kind:"image" as const,assetId:"owned-one"}]};
  expect(()=>planLibraryScene(emptyTimeline(),{id:"one",start:0,duration:2,props},[])).toThrow("actual image/video IDs");
  const result=planLibraryScene(emptyTimeline(),{id:"one",start:0,duration:2,props},media),timeline=applyEditorOperations(emptyTimeline(),result.operations);
  expect(timelineMediaIds(timeline)).toEqual(["owned-one"]);
  const moved=remapTimelineMedia(timeline,new Map([["owned-one","imported-one"]]));
  expect(timelineMediaIds(moved)).toEqual(["imported-one"]);
  expect(()=>planLibraryScene(emptyTimeline(),{id:"pair",start:0,duration:2,props:{recipeId:"paired-screens",assetIds:["owned-one"]}},media)).toThrow("2–2");
});
it("pins all sources and distinguishes native implementations from the 456 non-executable references", () => {
  expect(REVIEWED_SOURCES).toHaveLength(10);expect(LIBRARY_RECIPES).toHaveLength(41);expect(REVIEWED_SHADER_IDS).toHaveLength(13);
  expect(REVIEWED_SOURCES.every(source=>/^[a-f0-9]{40}$/.test(source.commit))).toBe(true);
  expect(REVIEWED_SOURCES.filter(source=>source.integration==="independent")).toHaveLength(4);
  expect(searchReviewedReferences("",0,100).total).toBe(456);
  expect(searchReviewedReferences("",0,100).items.every(item=>item.execution==="reference-inventory")).toBe(true);
  expect(getLibraryReference("aurora")).toHaveProperty("nativeRecipe","custom-layers");
  expect(()=>getLibraryReference("../../file")).toThrow("Unknown");
  expect(creativeAgentPrompt("recipe","editorial-collage","uk")).toContain("Уточни");
  expect(getReviewedLibraryGuide().runtime).toContain("No upstream installer");
});
it("samples all 31 MIT expressions deterministically without a stateful animation runtime", () => {
  expect(PAINTED_EMOTIONS).toHaveLength(31);
  for(const emotion of PAINTED_EMOTIONS){const a=samplePaintedExpression(emotion,.75,108);samplePaintedExpression(emotion,3,108);expect(samplePaintedExpression(emotion,.75,108)).toEqual(a);expect(a.eyes).toBeTruthy();}
});
