import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";
import { getProductRecipe } from "../packages/core/product-recipes.js";
import { referenceVideoReviewSchema, type ReferenceVideoReview } from "../packages/core/reference-video.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { ProductRecipeStore } from "../packages/local/product-recipes.js";
import { renderProject } from "../packages/local/render.js";
import { runProcess } from "../packages/local/process.js";
import { createLocalMcpServer } from "../packages/mcp-local/server.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";

let root: string, projects: ProjectStore, recipes: ProductRecipeStore, review: ReferenceVideoReview, recipeId: string;
const copy = ["PRIVATE REFERENCE HOOK", "PRIVATE REFERENCE DEMO", "PRIVATE REFERENCE END"];
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), "ovk-reference-video-")); projects = new ProjectStore(root); recipes = new ProductRecipeStore(root);
  const reference = await projects.create({ ...emptyTimeline(), version: 2, width: 320, height: 568, clips: copy.map((title, i) => clipSchema.parse({ id: `reference-${i}`, kind: "motion", trackId: "visual", start: i * 1.2, duration: (i + 1) * 1.2 - i * 1.2, motion: { blockId: "title", htmlPackageId: "hf-color-card", props: { title }, styleOverrides: { accent: ["#234674", "#57324e", "#284a3e"][i] } } })) });
  await renderProject(projects, reference.id, reference.revision, path.join(root, "reference.mp4"));
  const analyzed = await recipes.analyze("owned-reference", { type: "file", file: path.join(root, "reference.mp4") }, undefined, undefined, "https://www.instagram.com/reel/owned-fixture/");
  expect(analyzed.provenance?.sourceUrl).toBe("https://www.instagram.com/reel/owned-fixture/");
  expect(analyzed.status).toBe("needs_review");
  const shotFrames = await Promise.all([.6, 1.8, 3].map(time => recipes.references.frame("owned-reference", time)));
  const inspectedFrames = [...analyzed.analysis.frames, ...shotFrames].map(({ time, sha256 }) => ({ time, sha256 }));
  review = referenceVideoReviewSchema.parse({ reviewer: "Original deterministic test fixture", name: { en: "Three original beats", uk: "Три власні такти" },
    shots: copy.map((onScreen, i) => ({ id: `beat-${i + 1}`, start: i * 1.2, end: i === 2 ? analyzed.analysis.source.duration : (i + 1) * 1.2, role: ["hook", "demo", "cta"][i], visual: "slogan", sceneId: "hf-color-card", textTemplate: ["{{problem}}", "{{action}}", "{{cta}}"][i], onScreenText: [onScreen], captionStyle: { unit: "none", position: "center", treatment: "plain" }, evidenceFrames: [{ time: shotFrames[i].time, sha256: shotFrames[i].sha256 }], confidence: "high" })),
    speech: { status: "none", text: "", evidence: "The authored reference has no audio stream." }, music: { energy: "steady", bpm: null, confidence: "unknown", evidence: "Silent fixture; no tempo inference." }, style: getProductRecipe("ui-explainer").style, hookCategory: "pain", inspectedFrames, limitations: ["Authored synthetic reference; does not establish model understanding or real campaign quality."] });
}, 90000);
afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("analyzes a short MP4 whose audio outlasts the last video frame and can retrieve evidence at the tail", async () => {
  const file = path.join(root, "audio-tail.mp4");
  await runProcess("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=1", "-f", "lavfi", "-i", "sine=r=48000:d=1.02",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", file]);
  const result = await recipes.analyze("short-audio-tail", { type: "file", file });
  expect(result).toMatchObject({ status: "needs_review", analysis: { source: { kind: "video", width: 320, height: 180 } } });
  expect(result.analysis.source.duration).toBeCloseTo(1.02, 2);
  expect(result.analysis.frames).toHaveLength(5);
  expect(result.analysis.frames.at(-1)!.time).toBeCloseTo(29 / 30, 5);
  const tail = await recipes.references.frame("short-audio-tail", 1.01);
  expect(tail.sha256).toBe(result.analysis.frames.at(-1)!.sha256);
  expect(Buffer.from(tail.data, "base64").subarray(1, 4).toString()).toBe("PNG");
  expect(result.next).toMatch(/three seconds/);
  const unreadable = path.join(root, "incomplete.mp4");
  await writeFile(unreadable, Buffer.from("Truncated fixture"));
  await expect(recipes.analyze("incomplete", { type: "file", file: unreadable })).rejects.toMatchObject({ code: "INVALID_INPUT", message: expect.stringContaining("container or codec") });
});

it("persists a reviewed recipe idempotently, keeps the private transcript/OCR separate and verifies its provenance", async () => {
  const recipe = await recipes.review("owned-reference", review); recipeId = recipe.id;
  expect(await recipes.review("owned-reference", review)).toEqual(recipe);
  expect(await recipes.get(recipe.id, "owned-reference")).toEqual(recipe);
  expect(recipe.beats.map(b => b.role)).toEqual(["hook", "demo", "cta"]);
  for (const privateText of copy) expect(JSON.stringify(recipe)).not.toContain(privateText);
  expect(JSON.stringify(recipe)).not.toContain("reference.mp4"); expect(recipe.origin.kind).toBe("reviewed-reference");
  const directory = await recipes.references.directory("owned-reference");
  expect((await readFile(path.join(directory, `recipes/review-${recipe.origin.kind === "reviewed-reference" ? recipe.origin.reviewSha256 : ""}.json`))).toString()).toContain(copy[0]);
  await expect(recipes.review("owned-reference", { ...review, inspectedFrames: review.inspectedFrames.slice(1) })).rejects.toThrow();
  const forged = structuredClone(review); forged.inspectedFrames[0].sha256 = "0".repeat(64);
  await expect(recipes.review("owned-reference", forged)).rejects.toThrow();
  const wrong = structuredClone(review); wrong.shots[1].evidenceFrames = wrong.shots[0].evidenceFrames;
  await expect(recipes.analyze("owned-reference", { type: "file", file: path.join(root, "reference.mp4") }, undefined, undefined, "https://www.instagram.com/reel/another/" )).rejects.toThrow(/different provenance/);
  expect(referenceVideoReviewSchema.safeParse(wrong).success).toBe(false);
});

it("uses actual local MCP and CLI for dry-run, revisioned apply, ZIP and a decoded original remix", async () => {
  const server = createLocalMcpServer(projects), client = new Client({ name: "recipe-fixture", version: "1" }), [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    expect((await client.listTools()).tools.map(t => t.name)).toEqual(expect.arrayContaining(["analyze_reference_video", "review_reference_video", "get_reference_recipe", "remix_from_recipe", "list_product_recipes"]));
    const target = await projects.create({ ...emptyTimeline(), width: 320, height: 568 });
    const input = { values: { problem: "YOUR OWN CHALLENGE", action: "YOUR OWN PRODUCT", cta: "YOUR OWN NEXT STEP" } };
    const dry = await client.callTool({ name: "remix_from_recipe", arguments: { recipe_id: recipeId, reference_id: "owned-reference", project_id: target.id, revision: target.revision, input } });
    expect(dry.isError, JSON.stringify(dry.structuredContent)).not.toBe(true); expect(dry.structuredContent).toMatchObject({ dryRun: true });
    expect((await projects.get(target.id)).revision).toBe(target.revision);
    const saved = await client.callTool({ name: "remix_from_recipe", arguments: { recipe_id: recipeId, reference_id: "owned-reference", project_id: target.id, revision: target.revision, input, dry_run: false } });
    expect(saved.isError, JSON.stringify(saved.structuredContent)).not.toBe(true);
    const edited = await projects.get(target.id); expect(edited.revision).toBe(target.revision + 1);
    expect(edited.timeline.clips.map(c => c.motion!.props.title)).toEqual(Object.values(input.values));
    expect(edited.assets).toEqual([]);
    const comparison = await client.callTool({ name: "compare_reference_recipe", arguments: { recipe_id: recipeId, reference_id: "owned-reference", project_id: edited.id, revision: edited.revision, input: { clipIds: edited.timeline.clips.map(c => c.id), language: "uk" } } });
    expect(comparison.isError, JSON.stringify(comparison.structuredContent)).not.toBe(true);
    const compared = comparison.structuredContent as { visibility: string; contactSheet: string; pairs: { reference: { time: number }; result: { clipId: string; time: number } }[] };
    expect(compared.visibility).toBe("private"); expect(compared.pairs).toHaveLength(3); expect(compared.pairs[1].reference.time).toBeCloseTo(1.8);
    expect(compared.pairs.map(p => p.result.clipId)).toEqual(edited.timeline.clips.map(c => c.id));
    expect((await readFile(compared.contactSheet)).subarray(1, 4).toString()).toBe("PNG");
    if (process.env.V4V_RECIPE_COMPARISON_EVIDENCE) await copyFile(compared.contactSheet, process.env.V4V_RECIPE_COMPARISON_EVIDENCE);
    expect((await projects.get(edited.id)).revision).toBe(edited.revision);
    const privateReview = await client.callTool({ name: "get_reference_video_review", arguments: { recipe_id: recipeId, reference_id: "owned-reference" } });
    expect(privateReview.structuredContent).toMatchObject({ visibility: "private", provenance: { sourceUrl: "https://www.instagram.com/reel/owned-fixture/" } });
    expect(JSON.stringify(await recipes.get(recipeId, "owned-reference"))).not.toContain("instagram.com");
    expect((await client.callTool({ name: "remix_from_recipe", arguments: { recipe_id: recipeId, reference_id: "owned-reference", project_id: target.id, revision: target.revision, input, dry_run: false } })).isError).toBe(true);
    const cli = await runProcess(process.execPath, ["dist/cli/index.js", "recipe", "get", recipeId, "--reference-id", "owned-reference", "--root", root, "--json"]);
    expect(JSON.parse(cli.stdout).id).toBe(recipeId);
    const bindings = path.join(root, "bindings.json"); await writeFile(bindings, JSON.stringify(input));
    const fresh = await projects.create({ ...emptyTimeline(), width: 320, height: 568 });
    const proposed = await runProcess(process.execPath, ["dist/cli/index.js", "remix", "--recipe", recipeId, "--reference-id", "owned-reference", "--project", fresh.id, "--revision", String(fresh.revision), "--file", bindings, "--root", root, "--json"]);
    expect(JSON.parse(proposed.stdout).dryRun).toBe(true); expect((await projects.get(fresh.id)).timeline.clips).toEqual([]);
    const restored = await importProjectArchive(projects, await exportProjectArchive(projects, edited.id, edited.revision));
    expect(restored.timeline).toEqual(edited.timeline);
    const output = path.join(root, "remix.mp4"), report = await renderProject(projects, restored.id, restored.revision, output);
    expect(report.frames).toBe(108); expect(report.checks.ok).toBe(true);
    await runProcess("ffmpeg", ["-v", "error", "-xerror", "-i", output, "-f", "null", "-"]);
    expect((await client.callTool({ name: "analyze_reference_video", arguments: { reference_id: "escape", source: { type: "file", file: "../outside.mp4" } } })).isError).toBe(true);
  } finally { await client.close(); await server.close(); }
}, 120000);

it("requires an uploaded social reference and refuses fabricated speech or incomplete shot ranges", async () => {
  await expect(recipes.analyze("social", { type: "video", url: "https://www.instagram.com/reel/owned-example/" })).rejects.toMatchObject({ code: "INVALID_INPUT", details: { nextAction: "upload_reference" } });
  await expect(recipes.analyze("owned-reference", { type: "file", file: path.join(root, "reference.mp4") }, undefined, undefined, "https://www.instagram.com/reel/another/" )).rejects.toThrow(/different provenance/);
  expect(referenceVideoReviewSchema.safeParse({ ...review, speech: { ...review.speech, text: "invented words" } }).success).toBe(false);
  const incomplete = structuredClone(review); incomplete.shots.at(-1)!.end -= .2;
  await expect(recipes.review("owned-reference", incomplete)).rejects.toThrow("complete measured");
});
