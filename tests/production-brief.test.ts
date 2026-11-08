import { expect, it } from "vitest";
import { getStartedGuide, agentPrompt, type GuideEnvironment } from "../packages/core/agent-guide.js";
import { creativeBriefQuestions, VIDEO_BRIEF_POLICY } from "../packages/core/production-brief.js";
import { getFactoryGuide } from "../packages/core/factory-guide.js";
import { LOCAL_EDITOR_GUIDE, createLocalMcpServer } from "../packages/mcp-local/server.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ProjectStore } from "../packages/local/project-store.js";
import { runProcess } from "../packages/local/process.js";

const env: GuideEnvironment = { kind: "local", renderReady: true, projectCount: 1, captureAvailable: false, phoneUploadAvailable: false, paidAnalysisAvailable: false, credits: null, galleryRecipeIds: [] };
it("asks about consequential omissions in a creative re-edit without inferring languages or new media", () => {
  const guide = getStartedGuide({ path: "recording", request_kind: "creative_edit", video_type: "podcast", aspect_ratio: "16:9", language: "uk", creative_brief: { goal: "Explain the actual conversation", audience: "Existing viewers", media: "Owned recording", treatment: "Dynamic frames", captions: true, narration: "source", soundtrack: "none" } }, env);
  expect(guide.videoBrief.questions).toEqual([]);
  expect(guide.videoBrief.productionQuestions.map(q => q.key)).toEqual(["duration", "visuals", "text_language"]);
  expect(guide.videoBrief.readyForProduction).toBe(false);
  expect(guide.questions).toEqual([]);
  expect(guide.videoBrief.known.soundtrack).toBe("none");
});
it("keeps explicit negative choices and completed brief answers without repeating them", () => {
  const guide = getStartedGuide({ video_type: "presentation", aspect_ratio: "1:1", creative_brief: { goal: "Explain the supplied idea", audience: "Colleagues", duration: "Keep full recording", treatment: "Let the agent choose", visuals: "supplied", captions: false, narration: "none", text_language: "none", soundtrack: "none" } }, env);
  expect(guide.videoBrief.productionQuestions).toEqual([]);
  expect(guide.videoBrief.readyForProduction).toBe(true);
  expect(creativeBriefQuestions({ narration: "generated", text_language: "en" }).map(q => q.key)).toContain("narration_language");
  expect(creativeBriefQuestions({ captions: true, text_language: "none" }).map(q => q.key)).toContain("text_language");
});
it("does not reopen a full production brief for a precise trim or correction", () => {
  const guide = getStartedGuide({ request_kind: "targeted_edit", path: "recording" }, env);
  expect(guide.questions).toEqual([]);
  expect(guide.videoBrief.questions).toEqual([]);
  expect(guide.videoBrief.productionQuestions).toEqual([]);
  expect(guide.videoBrief.readyForProduction).toBe(true);
});
it("exposes the clarification rule consistently in prompts and guides", () => {
  for (const name of ["make-video", "remix", "hooks", "improve"] as const) expect(agentPrompt(name)).toContain(VIDEO_BRIEF_POLICY);
  expect(getFactoryGuide().guide).toContain(VIDEO_BRIEF_POLICY);
  expect(LOCAL_EDITOR_GUIDE).toContain(VIDEO_BRIEF_POLICY);
});
it("publishes known choices and request scope in the actual MCP tool schema", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-brief-"));
  const server = createLocalMcpServer(new ProjectStore(root));
  const client = new Client({ name: "brief-check", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const tool = (await client.listTools()).tools.find(t => t.name === "get_started");
    expect(tool?.inputSchema.properties).toHaveProperty("creative_brief");
    expect(tool?.inputSchema.properties).toHaveProperty("request_kind");
    expect(client.getInstructions()).toContain(VIDEO_BRIEF_POLICY);
  } finally { await client.close(); await server.close(); await rm(root, { recursive: true, force: true }); }
});
it("carries explicit choices through CLI start rather than reopening the questionnaire", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-brief-cli-"));
  try {
    const known = { goal: "Explain the supplied talk", audience: "Colleagues", media: "Owned recording", duration: "Keep full recording", treatment: "Clean", visuals: "supplied", captions: false, narration: "source", text_language: "none", soundtrack: "none", viewer_action: "No CTA" };
    const { stdout } = await runProcess(process.execPath, ["dist/cli/index.js", "start", "--root", root, "--request-kind", "creative_edit", "--video-type", "podcast", "--aspect", "16:9", "--creative-brief", JSON.stringify(known), "--json"]);
    const guide = JSON.parse(stdout);
    expect(guide.videoBrief.requestKind).toBe("creative_edit");
    expect(guide.videoBrief.known.captions).toBe(false);
    expect(guide.videoBrief.productionQuestions).toEqual([]);
    expect(guide.videoBrief.readyForProduction).toBe(true);
  } finally { await rm(root, { recursive: true, force: true }); }
});
