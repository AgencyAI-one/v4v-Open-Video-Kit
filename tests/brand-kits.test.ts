import { afterAll, beforeAll, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { BrandKitStore } from "../packages/local/brand-kits.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { emptyTimeline, clipSchema } from "../packages/core/schema.js";
import { createBrandFont } from "../packages/core/brand-font.js";
import { validateBrandKit } from "../packages/core/brand-kit.js";
import { exportProjectArchive, importProjectArchive } from "../packages/local/bundle.js";
import { runProcess } from "../packages/local/process.js";
import { hashBytes } from "../packages/local/files.js";

let root: string;
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), "ovk-brand-kit-")); });
afterAll(async () => { await rm(root, { recursive: true, force: true }); });

it("transfers owned logo and font bytes to a new workspace with an atomic, revisioned brand proposal", async () => {
  const first = new ProjectStore(path.join(root, "first")), sourceKits = new BrandKitStore(first), second = new ProjectStore(path.join(root, "second")), destinationKits = new BrandKitStore(second);
  const logo = path.join(root, "logo.png");
  await runProcess("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0xed2340:s=96x96", "-frames:v", "1", "-threads", "1", logo]);
  const customFont = await createBrandFont(await readFile("public/fonts/editor/inter-latin-ext.woff2"), { family: "Owned fixture", source: "Bundled Inter test fixture", license: "OFL-1.1" });
  let source = await first.create({ ...emptyTimeline(), version: 2, title: "Fixture brand" });
  source = (await first.addAsset(source.id, source.revision, logo, { id: "my-logo", provenance: { source: "Authored test logo", license: "Apache-2.0" } })).project;
  source = await first.edit(source.id, source.revision, [{ type: "set_brand", brand: { name: "Fixture", background: "#10131d", foreground: "#ffffff", accent: "#ed2340", customFont, logoAssetId: "my-logo" } }]);
  const kit = await sourceKits.save(source.id, source.revision, "fixture");
  expect(await sourceKits.save(source.id, source.revision, "fixture")).toEqual(kit);
  await destinationKits.import(JSON.parse(JSON.stringify(kit)));
  expect(await destinationKits.list()).toMatchObject([{ id: "fixture", hasLogo: true, font: "Owned fixture" }]);
  let destination = await second.create({ ...emptyTimeline(), version: 2, title: "Second film", clips: [clipSchema.parse({ id: "locked-copy", trackId: "titles", kind: "text", start: 0, duration: 2, text: "Preserve my edit", styleLocked: true, color: "#14763c" })] });
  const before = structuredClone(destination);
  const proposal = await destinationKits.apply("fixture", destination.id, destination.revision);
  expect(proposal.dryRun).toBe(true); expect(proposal.assetsToImport).toHaveLength(1); expect(await second.get(destination.id)).toEqual(before);
  const applied = await destinationKits.apply("fixture", destination.id, destination.revision, false);
  expect(applied.project?.revision).toBe(destination.revision + 1);
  destination = await second.get(destination.id);
  expect(destination.timeline.clips).toEqual(before.timeline.clips);
  expect(destination.timeline.brand?.customFont).toEqual(customFont);
  expect(destination.timeline.brand?.logoAssetId).not.toBe("my-logo");
  expect(hashBytes(await readFile(await second.assetPath(destination, destination.timeline.brand!.logoAssetId!, true)))).toBe(kit.logo!.sha256);
  await expect(destinationKits.apply("fixture", destination.id, before.revision, false)).rejects.toThrow(/current project/);
  const restored = await importProjectArchive(second, await exportProjectArchive(second, destination.id, destination.revision));
  expect(restored.timeline.brand).toEqual(destination.timeline.brand);
});

it("rejects corrupted font/logo bytes and conflicting kit identities before replacing saved settings", async () => {
  const kits = new BrandKitStore(new ProjectStore(path.join(root, "first"))), kit = await kits.get("fixture");
  const badLogo = structuredClone(kit); badLogo.logo!.sha256 = "0".repeat(64);
  await expect(validateBrandKit(badLogo)).rejects.toThrow(/integrity/);
  const badFont = structuredClone(kit); badFont.brand.customFont!.faces[0].sha256 = "0".repeat(64);
  await expect(kits.import(badFont)).rejects.toThrow(/integrity/);
  await expect(kits.import({ ...kit, name: "A different brand" })).rejects.toThrow(/different settings/);
  const incomplete = structuredClone(kit); delete incomplete.logo;
  await expect(validateBrandKit(incomplete)).rejects.toThrow(/include exactly/);
  expect(await kits.get("fixture")).toEqual(kit);
});
