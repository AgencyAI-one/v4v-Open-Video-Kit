import { expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { addCaptions, emptyTimeline } from "../packages/core/schema.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";

it("preserves the actual relative size and line wrapping of new captions at 1080p and 540p", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "v4v-text-scale-")), store = new ProjectStore(directory);
  const cue = { start: 0, end: 2, text: "Українська майстерня відео", words: [{ text: "Українська", start: 0, end: .6 }, { text: "майстерня", start: .6, end: 1.2 }, { text: "відео", start: 1.2, end: 2 }] };
  const base = { ...emptyTimeline(), version: 2 as const, width: 1080, height: 1920 }, p = await store.create(addCaptions(base, [cue]), "scale"), session = await openFrameSession(store, await store.snapshot(p.id, p.revision));
  const bounds = async (png: Buffer) => session.page.evaluate(async source => {
    const bytes = Uint8Array.from(atob(source), c => c.charCodeAt(0)), bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height; const ctx = canvas.getContext("2d")!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data; let left = canvas.width, top = canvas.height, right = 0, bottom = 0;
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) { const i = (y * canvas.width + x) * 4; if (Math.max(Math.abs(pixels[i] - 16), Math.abs(pixels[i + 1] - 16), Math.abs(pixels[i + 2] - 20)) > 30) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); } }
    return { left: left / canvas.width, right: right / canvas.width, top: top / canvas.height, bottom: bottom / canvas.height, height: (bottom - top) / canvas.height };
  }, png.toString("base64"));
  try {
    for (const preset of ["word-pop", "caption-marker", "editorial"] as const) {
      const large = addCaptions(base, [cue], undefined, preset), small = addCaptions({ ...base, width: 540, height: 960 }, [cue], undefined, preset);
      await session.page.evaluate(async timeline => window.__v4vKit.prepare(timeline, []), large); const expected = await bounds(await session.frame(.8));
      await session.page.evaluate(async timeline => window.__v4vKit.prepare(timeline, []), small); const actual = await bounds(await session.frame(.8));
      for (const edge of ["left", "right", "top", "bottom"] as const) expect(Math.abs(actual[edge] - expected[edge]), `${preset} ${edge}`).toBeLessThan(.008);
      expect(actual.left).toBeGreaterThan(.04); expect(actual.right).toBeLessThan(.96);
      const oversized = { ...small, clips: small.clips.map(clip => ({ ...clip, fontSize: clip.fontSize * 2 })) };
      await session.page.evaluate(async timeline => window.__v4vKit.prepare(timeline, []), oversized); const broken = await bounds(await session.frame(.8));
      expect(broken.height).toBeGreaterThan(actual.height * 1.5);
    }
  } finally { await session.close(); await rm(directory, { recursive: true, force: true }); }
}, 40000);
