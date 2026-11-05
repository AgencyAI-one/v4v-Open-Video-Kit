import { it, expect } from "vitest";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { startStudio } from "../packages/local/studio-server.js";
import { clipSchema, emptyTimeline } from "../packages/core/schema.js";

it("reports a blocked preview without claiming that available runtime assets are missing", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-hf-blocked-")), studio = await startStudio(root, { port: 0 });
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  try {
    const project = await studio.store.create({ ...emptyTimeline(), version: 2, width: 540, height: 960, clips: [clipSchema.parse({
      id: "blocked-preview", kind: "motion", trackId: "visual", start: 0, duration: 3,
      motion: { blockId: "title", htmlPackageId: "hf-type-reveal", props: { title: "Own scene" } },
    })] });
    const page = await browser.newPage(), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const file of ["runner.html", "runner.js", "runtime.js"]) expect((await page.request.get(`${studio.url}/hyperframes/${file}`)).status()).toBe(200);
    // The response exists, but the browser refuses to embed it under this policy.
    await page.route("**/hyperframes/runner.html", async route => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": "frame-ancestors 'none'" } });
    });
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    const message = page.getByText(/^HyperFrames preview did not start\./);
    await message.waitFor({ state: "visible", timeout: 25000 });
    expect(await message.textContent()).toContain("browser may be blocking the embedded preview");
    expect(await message.textContent()).not.toMatch(/assets are unavailable|rebuild\/install/i);
    expect(errors).toEqual([]);
  } finally { await browser.close(); await studio.close(); await rm(root, { recursive: true, force: true }); }
}, 45000);

it("shares editable HyperFrames scenes between Studio and actual MCP, including undo, reload and saved previews", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-hf-studio-")), studio = await startStudio(root, { port: 0 });
  const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
  const client = new Client({ name: "hf-studio-test", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.resolve("dist/cli/index.js"), "mcp", "--root", root], stderr: "pipe" }));
    const capabilities = await client.callTool({ name: "get_editor_capabilities", arguments: {} });
    expect(capabilities.structuredContent).toMatchObject({ hyperframes: { version: "0.9.13", bundledOnly: true } });
    const guide = await client.callTool({ name: "get_hyperframes_guide", arguments: {} }); expect(guide.isError).not.toBe(true);
    const resource = await client.readResource({ uri: "v4v://hyperframes" }); expect(JSON.parse(String(resource.contents[0].text))).toEqual(guide.structuredContent);
    const project = await studio.store.create({ ...emptyTimeline(), width: 540, height: 960 }, "hyperframes-ui");
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${studio.url}/video-editor?project=${project.id}`);
    await page.getByRole("button", { name: "Design", exact: true }).click();
    await page.getByRole("tab", { name: "Scenes", exact: true }).click();
    await page.getByRole("button", { name: /^Kinetic headline · HyperFrames/ }).click();
    const form = page.getByRole("form", { name: "Create your scene" });
    await form.getByLabel("Heading", { exact: true }).fill("Створено у редакторі");
    await page.getByRole("button", { name: "Add scene", exact: true }).click();
    await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(1);
    await expect.poll(async () => page.frames().filter(frame => frame.url().endsWith("/hyperframes/runner.html")).length, { timeout: 15000 }).toBeGreaterThan(0);
    let saved = await studio.store.get(project.id); expect(saved.assets).toEqual([]);
    expect(saved.timeline.clips[0].motion).toMatchObject({ htmlPackageId: "hf-type-reveal", props: { title: "Створено у редакторі" } });
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(0);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips.length, { timeout: 10000 }).toBe(1);
    saved = await studio.store.get(project.id);
    const changed = await client.callTool({ name: "edit_editor_project", arguments: { project_id: saved.id, revision: saved.revision, operations: [{ type: "update_clip", clipId: saved.timeline.clips[0].id, changes: { motion: { ...saved.timeline.clips[0].motion, props: { title: "Оновлено через MCP" } } } }] } });
    expect(changed.isError).not.toBe(true);
    await page.reload();
    await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].motion?.props.title).toBe("Оновлено через MCP");
    await page.getByRole("button", { name: /^Kinetic headline · HyperFrames, / }).press("Enter");
    // Blurring an untouched optional field must not consume the next Undo.
    await page.getByLabel("Heading", { exact: true }).fill("Змінено вручну");
    await page.getByLabel("Heading", { exact: true }).press("Tab");
    await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].motion?.props.title, { timeout: 10000 }).toBe("Змінено вручну");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => (await studio.store.get(project.id)).timeline.clips[0].motion?.props.title, { timeout: 10000 }).toBe("Оновлено через MCP");
    const seek = page.getByRole("slider", { name: "Seek video", exact: true }); await seek.press("End"); await seek.press("ArrowLeft");
    await expect.poll(async () => {
      const frame = page.frames().find(frame => frame.url().endsWith("/hyperframes/runner.html"));
      return frame ? frame.evaluate(() => getComputedStyle(document.getElementById("hf-title")!).opacity) : "0";
    }, { timeout: 10000 }).toBe("1");
    saved = await studio.store.get(project.id);
    const preview = await client.callTool({ name: "preview_editor_project", arguments: { project_id: saved.id, revision: saved.revision, times: [.8] } });
    expect(preview.isError, JSON.stringify(preview.structuredContent)).not.toBe(true);
    expect((preview.content as { type: string }[]).some(item => item.type === "image")).toBe(true);
    if (process.env.HYPERFRAMES_EVIDENCE) { await mkdir(process.env.HYPERFRAMES_EVIDENCE, { recursive: true }); await page.screenshot({ path: path.join(process.env.HYPERFRAMES_EVIDENCE, "studio.png") }); }
    // Cancellation on state changes is handled by the editor, without escaping as a page error.
    expect(errors).toEqual([]);
  } finally { await client.close(); await browser.close(); await studio.close(); await rm(root, { recursive: true, force: true }); }
}, 90000);
