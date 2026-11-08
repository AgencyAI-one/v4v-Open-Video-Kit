import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getReviewedLibraryGuide, searchReviewedReferences, getLibraryReference } from "../core/reviewed-libraries.js";
import { libraryScenePlanSchema, planLibraryScene } from "../core/library-scene-plan.js";
import type { ProjectStore } from "../local/project-store.js";
import { errorResult, KitError } from "../local/errors.js";
const read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
async function result(action:()=>Promise<unknown>|unknown) {
  try { const data=await action();return {content:[{type:"text" as const,text:JSON.stringify(data)}],structuredContent:data as Record<string,unknown>}; }
  catch(error){return {isError:true,content:[{type:"text" as const,text:JSON.stringify(errorResult(error))}]};}
}
export function registerReviewedLibraryTools(server:McpServer,store:ProjectStore) {
  server.registerTool("get_reviewed_library_guide",{description:"Discover reviewed native compositions, original equivalents, static shader transitions, source/license provenance and safe agent workflow. No upstream code is executed.",inputSchema:{},annotations:read},()=>result(getReviewedLibraryGuide));
  server.registerTool("search_library_references",{description:"Search the pinned reference inventory. Entries are metadata, not installed executable templates. Use bounded native layers for an original equivalent.",inputSchema:{query:z.string().max(500).default(""),offset:z.number().int().min(0).max(10000).default(0),limit:z.number().int().min(1).max(100).default(30)},annotations:read},args=>result(()=>searchReviewedReferences(args.query,args.offset,args.limit)));
  server.registerTool("get_library_reference",{description:"Read one reference's metadata and native construction workflow. No upstream scripts or assets are downloaded or executed.",inputSchema:{id:z.string().regex(/^[a-z0-9-]{1,100}$/)},annotations:read},args=>result(()=>getLibraryReference(args.id)));
  server.registerTool("plan_library_scene",{description:"Plan a native composition or bounded custom layers using actual project media. Read-only: apply returned operations through edit_editor_project at the same revision, then inspect frames. No uploads, paid work or arbitrary code.",inputSchema:{project_id:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),revision:z.number().int().nonnegative(),...libraryScenePlanSchema.shape},annotations:read},args=>result(async()=>{
    const project=await store.get(args.project_id);if(project.revision!==args.revision)throw new KitError("CONFLICT","Read the current project revision before planning.");
    const {project_id,revision,...input}=args;return {project_id,revision,...planLibraryScene(project.timeline,input,store.view(project).media)};
  }));
  server.registerResource("reviewed-libraries","v4v://reviewed-libraries",{title:"Reviewed creative libraries",mimeType:"application/json"},async uri=>({contents:[{uri:uri.href,mimeType:"application/json",text:JSON.stringify(getReviewedLibraryGuide())}]}));
}
