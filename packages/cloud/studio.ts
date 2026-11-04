import { z } from "zod";
import { V4VCloudClient } from "./client.js";
import { CloudAttempts } from "./attempts.js";
import { cloudCredits, cloudOperationId, generationRequestSchema, shotSubmissionSchema } from "./schema.js";
import type { ProjectStore, DiskProject } from "../local/project-store.js";

/** Called only after Studio's session, Host and mutation-Origin checks. No browser credentials. */
export function studioCloud(store: ProjectStore, projectView: (project: DiskProject) => unknown, injectedClient?: V4VCloudClient) {
  const configured = Boolean(injectedClient || process.env.V4V_API_KEY);
  let connection: V4VCloudClient | undefined = injectedClient;
  const client = () => connection ||= V4VCloudClient.fromEnvironment();
  return {
    configured,
    async handle(route: string, method: string, url: URL, input: () => Promise<unknown>): Promise<{ data: unknown; status?: number } | undefined> {
      if (!route.startsWith("/api/kit/cloud/")) return;
      const remote = client(), attempts = new CloudAttempts(store, remote);
      if (route === "/api/kit/cloud/models" && method === "GET") return { data: await remote.models(url.searchParams.get("model") || undefined) };
      if (route === "/api/kit/cloud/balance" && method === "GET") return { data: await remote.balance() };
      if (route === "/api/kit/cloud/quote" && method === "POST") return { data: await remote.quote(generationRequestSchema.parse(await input())) };
      if (route === "/api/kit/cloud/budgets" && method === "POST") {
        const data = z.object({ name: z.string().trim().min(1).max(200), max_credits: cloudCredits, operation_id: cloudOperationId }).strict().parse(await input());
        return { data: await remote.createBudget(data.name, data.max_credits, data.operation_id), status: 201 };
      }
      let match = route.match(/^\/api\/kit\/cloud\/budgets\/(budget_[a-f\d]{24})(?:\/(close))?$/);
      if (match && !match[2] && method === "GET") return { data: await remote.budget(match[1]) };
      if (match && match[2] === "close" && method === "POST") { z.object({}).strict().parse(await input()); return { data: await remote.closeBudget(match[1]) }; }
      if (route === "/api/kit/cloud/shots" && method === "POST") return { data: await attempts.submit(shotSubmissionSchema.parse(await input())), status: 202 };
      if (route === "/api/kit/cloud/shots" && method === "GET") return { data: { attempts: await attempts.forProject(z.string().min(1).max(100).parse(url.searchParams.get("project"))) } };
      match = route.match(/^\/api\/kit\/cloud\/shots\/([a-zA-Z0-9_-]+)(?:\/(retry|resolve))?$/);
      if (match && !match[2] && method === "GET") return { data: await attempts.get(match[1], url.searchParams.get("refresh") === "1") };
      if (match && match[2] === "retry" && method === "POST") { z.object({}).strict().parse(await input()); return { data: await attempts.retry(match[1]), status: 202 }; }
      if (match && match[2] === "resolve" && method === "POST") {
        const data = z.object({ revision: z.number().int().positive(), file_id: z.string().regex(/^[a-f\d]{24}$/).optional() }).strict().parse(await input());
        const result = await attempts.resolve(match[1], data.revision, data.file_id);
        return { data: { attempt: result.attempt, project: projectView(await store.get(result.project.id)) } };
      }
    },
  };
}
