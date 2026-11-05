import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { agentPrompt, getStartedInputSchema } from "../core/agent-guide.js";
import { getLocalStarted } from "../local/agent-guide.js";
import type { ProjectStore } from "../local/project-store.js";
import { errorResult } from "../local/errors.js";

export function registerAgentTools(server: McpServer, store: ProjectStore) {
  server.registerTool("get_started", {
    description: "Start from a product, reference video or owned recording. Check actual local rendering capabilities, show available examples and three original directions, ask only missing questions, and explain free vs quoted steps. No generation or credits.",
    inputSchema: getStartedInputSchema.shape,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async args => {
    try { const data = await getLocalStarted(store, args); return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
    catch (error) { const data = errorResult(error); return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data }; }
  });
  for (const name of ["make-video", "remix", "hooks", "improve"] as const) server.registerPrompt(name, {
    title: { "make-video": "Make your first product film", remix: "Make an original film from a reference structure", hooks: "Compare three hook openings", improve: "Review and improve your film" }[name],
    argsSchema: { brief: z.string().max(10000).optional() },
  }, args => ({ messages: [{ role: "user", content: { type: "text", text: agentPrompt(name, args.brief) } }] }));
}
