import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { getStartedGuide, nextSuggestions, actionPriceSchema, type GuideEnvironment } from "../packages/core/agent-guide.js";
import { createLocalMcpServer } from "../packages/mcp-local/server.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { runProcess } from "../packages/local/process.js";

const environment: GuideEnvironment = { kind: "local", renderReady: true, projectCount: 0, captureAvailable: true, phoneUploadAvailable: false, paidAnalysisAvailable: false, credits: null, galleryRecipeIds: ["ui-explainer"] };
let root: string;
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), "ovk-guide-")); });
afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("keeps three starting paths truthful about capabilities, examples, existing context and unknown prices", () => {
  for (const start of ["product", "reference", "recording"] as const) {
    const guide = getStartedGuide({ path: start, language: "uk", product_type: "app" }, environment);
    expect(guide.path).toBe(start); expect(guide.firstVisit).toBe(true); expect(guide.questions).toHaveLength(2);
    expect(guide.concepts).toHaveLength(3); expect(guide.environment.credits).toBeNull();
    expect(guide.concepts.filter(c => c.preview).every(c => environment.galleryRecipeIds.includes(c.id))).toBe(true);
    expect(guide.prices.find(p => p.action === "voice-or-generated-media")?.price).toEqual({ kind: "quote_required" });
    expect(guide.prices.some(p => p.action === "deep-reference-analysis")).toBe(false);
  }
  const hosted = getStartedGuide({}, { ...environment, kind: "hosted", credits: 42, phoneUploadAvailable: true, paidAnalysisAvailable: true, projectCount: 1 });
  expect(hosted.firstVisit).toBe(false); expect(hosted.environment.credits).toBe(42);
  expect(hosted.prices.find(p => p.action === "deep-reference-analysis")?.price).toEqual({ kind: "quote_required" });
  expect(actionPriceSchema.safeParse({ kind: "quote_required", credits: 5 }).success).toBe(false);
  expect(actionPriceSchema.safeParse({ kind: "free", credits: -1 }).success).toBe(false);
  for (const stage of ["start", "assembled", "exported", "hooks"] as const) {
    const suggestions = nextSuggestions(stage); expect(suggestions.length).toBeGreaterThanOrEqual(2); expect(suggestions.length).toBeLessThanOrEqual(3);
    expect(suggestions.every(s => s.requiresUserChoice && s.price.kind === "free" && s.price.credits === 0)).toBe(true);
  }
});

it("runs real readiness checks through CLI and exposes discoverable MCP prompts and priced next actions", async () => {
  const cli = await runProcess(process.execPath, ["dist/cli/index.js", "start", "--root", root, "--kind", "app", "--source-type", "recording", "--language", "uk", "--json"]);
  const started = JSON.parse(cli.stdout);
  expect(started).toMatchObject({ path: "recording", firstVisit: true, environment: { kind: "local", credits: null, renderReady: true } });
  expect(started.checks.some((c: { name: string; ok: boolean }) => c.name === "Chromium" && c.ok)).toBe(true);
  const store = new ProjectStore(root), server = createLocalMcpServer(store), client = new Client({ name: "guide-contract", version: "1" });
  const [transport, peer] = InMemoryTransport.createLinkedPair(); await server.connect(transport); await client.connect(peer);
  try {
    expect((await client.listPrompts()).prompts.map(p => p.name)).toEqual(expect.arrayContaining(["make-video", "remix", "hooks", "improve"]));
    const begun = await client.callTool({ name: "begin_video_guide", arguments: { run_id: "first-guide", request: "Make an original fixture film", path: "product", language: "en" } });
    expect(begun.isError).not.toBe(true); expect(begun.structuredContent).toMatchObject({ guide: { reviewRound: 1, maxReviewRounds: 3 } });
    const repeated = await client.callTool({ name: "begin_video_guide", arguments: { run_id: "first-guide", request: "Make an original fixture film", path: "product", language: "en" } });
    expect(repeated.structuredContent).toEqual(begun.structuredContent);
    const metrics = await client.callTool({ name: "get_video_guide_metrics", arguments: {} });
    expect(metrics.structuredContent).toMatchObject({ started: 1, exported: 0, unit: "guided-runs" });
    const prompt = await client.getPrompt({ name: "remix", arguments: { brief: "Promote my own app" } });
    expect(prompt.messages).toHaveLength(1); expect(prompt.messages[0].role).toBe("user");
    const created = await client.callTool({ name: "create_editor_project", arguments: {} });
    expect(created.isError).not.toBe(true);
    const data = created.structuredContent as { id: string; next_suggestions: unknown[] };
    expect(data.next_suggestions).toHaveLength(2); expect((await store.get(data.id)).timeline.clips).toHaveLength(0);
    const next = await client.callTool({ name: "get_started", arguments: { path: "reference", language: "en" } });
    expect(next.isError).not.toBe(true); expect(next.structuredContent).toMatchObject({ firstVisit: false, projectCount: 1, path: "reference" });
  } finally { await client.close(); await server.close(); }
}, 60000);
