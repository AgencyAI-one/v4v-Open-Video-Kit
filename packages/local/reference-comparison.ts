import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ProductRecipeStore } from "./product-recipes.js";
import type { ProjectStore } from "./project-store.js";
import { openFrameSession } from "./render-host.js";
import { atomicWrite, hashBytes, jsonBytes, inside } from "./files.js";
import { readReferenceBytes } from "./reference-style.js";
import { KitError } from "./errors.js";

export const referenceComparisonInputSchema = z.object({ clipIds: z.array(z.string().min(1).max(100)).min(2).max(40), language: z.enum(["en", "uk"]).default("en") }).strict();

/** Private beat-by-beat evidence, using explicit result clip IDs rather than guessed keyword times. */
export async function compareReferenceRecipe(projects: ProjectStore, referenceId: string, recipeId: string, projectId: string, revision: number, raw: z.input<typeof referenceComparisonInputSchema>, destination: string, signal?: AbortSignal) {
  const input = referenceComparisonInputSchema.parse(raw), recipes = new ProductRecipeStore(projects.root);
  const recipe = await recipes.get(recipeId, referenceId), source = await recipes.references.get(referenceId), snapshot = await projects.snapshot(projectId, revision);
  if (input.clipIds.length !== recipe.beats.length || new Set(input.clipIds).size !== input.clipIds.length) throw new KitError("INVALID_INPUT", "Supply one distinct result clip ID for every recipe beat, in beat order.");
  const clips = input.clipIds.map(id => snapshot.timeline.clips.find(c => c.id === id));
  if (clips.some((clip, index) => !clip || clip.kind !== "motion" || snapshot.timeline.tracks.find(t => t.id === clip.trackId)?.hidden || index > 0 && clip.start < clips[index - 1]!.start)) throw new KitError("INVALID_INPUT", "Choose visible result scenes in chronological beat order.");
  const referenceDirectory = await recipes.references.directory(referenceId);
  if (hashBytes(await readReferenceBytes(await inside(referenceDirectory, "source.bin"))) !== source.analysis.source.sha256) throw new KitError("INVALID_INPUT", "The reference source changed after analysis.");
  const output = await inside(projects.root, path.relative(projects.root, path.resolve(destination)));
  await mkdir(path.dirname(output), { recursive: true }); await mkdir(output, { recursive: false });
  let session: Awaited<ReturnType<typeof openFrameSession>> | undefined;
  try {
    session = await openFrameSession(projects, snapshot, signal);
    const count = Math.min(6, recipe.beats.length), indices = [...new Set(Array.from({ length: count }, (_, i) => Math.round(i * (recipe.beats.length - 1) / (count - 1))))];
    const pairs = [];
    for (const index of indices) {
      signal?.throwIfAborted();
      const beat = recipe.beats[index], clip = clips[index]!;
      const referenceTime = (beat.start + beat.end) / 2 * source.analysis.source.duration;
      const resultTime = Math.max(clip.start, Math.min(clip.start + clip.duration - 1 / snapshot.timeline.fps, clip.start + clip.duration / 2));
      const original = await recipes.references.frame(referenceId, referenceTime, signal), own = await session.frame(resultTime);
      const reference = await readFile(await inside(referenceDirectory, original.file)), referenceFile = path.join(output, `reference-${index}.png`), resultFile = path.join(output, `result-${index}.png`);
      await atomicWrite(referenceFile, reference); await atomicWrite(resultFile, own);
      pairs.push({ beatId: beat.id, role: beat.role, reference: { time: referenceTime, file: referenceFile, sha256: original.sha256 }, result: { clipId: clip.id, time: resultTime, file: resultFile, sha256: hashBytes(own) },
        referenceData: reference.toString("base64"), resultData: own.toString("base64") });
    }
    const png = await session.page.evaluate(async ({ pairs, uk }) => {
      const cellWidth = 320, cellHeight = 568, gap = 16, top = 58, rowHeight = cellHeight + 40;
      const canvas = document.createElement("canvas"); canvas.width = cellWidth * 2 + gap * 3; canvas.height = top + pairs.length * rowHeight + gap;
      const context = canvas.getContext("2d")!; context.fillStyle = "#10151d"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#f1f4f8"; context.font = "600 20px Arial"; context.fillText(uk ? "Референс" : "Reference", gap, 34); context.fillText(uk ? "Наш ролик" : "Your film", gap * 2 + cellWidth, 34);
      for (const [row, pair] of pairs.entries()) {
        for (const [column, bytes] of [pair.referenceData, pair.resultData].entries()) {
          const picture = new Image(); picture.src = `data:image/png;base64,${bytes}`; await picture.decode();
          const scale = Math.min(cellWidth / picture.width, cellHeight / picture.height), width = picture.width * scale, height = picture.height * scale;
          const x = gap + column * (cellWidth + gap), y = top + row * rowHeight;
          context.fillStyle = "#080b10"; context.fillRect(x, y, cellWidth, cellHeight);
          context.drawImage(picture, x + (cellWidth - width) / 2, y + (cellHeight - height) / 2, width, height);
          context.fillStyle = "#d6dce5"; context.font = "16px Arial"; context.fillText(`${row + 1} · ${pair.role} · ${(column ? pair.result.time : pair.reference.time).toFixed(2)}s`, x, y + cellHeight + 24);
        }
      }
      return canvas.toDataURL("image/png").split(",")[1];
    }, { pairs, uk: input.language === "uk" });
    const contactSheet = path.join(output, "comparison.png"); await atomicWrite(contactSheet, Buffer.from(png, "base64"));
    const report = { referenceId, recipeId, projectId, revision, snapshotId: snapshot.id, timelineHash: snapshot.timelineHash, visibility: "private", contactSheet, contactSheetSha256: hashBytes(Buffer.from(png, "base64")),
      pairs: pairs.map(({ referenceData: _reference, resultData: _result, ...pair }) => pair),
      limitations: ["Explicit beat-to-clip mapping; each pair samples its actual scene midpoint. A still sheet does not evaluate motion, narration or music.", "Reference pixels are only in this private comparison. They are not inserted into the portable recipe or result project."] };
    await atomicWrite(path.join(output, "comparison.json"), jsonBytes(report)); return report;
  } catch (error) { await rm(output, { recursive: true, force: true }); throw error; }
  finally { await session?.close(); }
}
