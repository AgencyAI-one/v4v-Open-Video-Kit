import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { contrastRatio } from "../packages/core/color.js";
import { formatCounterValue } from "../packages/core/motion-blocks.js";
import { CREATIVE_STYLES } from "../packages/core/library.js";
import { clipSchema, emptyTimeline, type Timeline } from "../packages/core/schema.js";
import { colorCardSurface, legibleInk, resolveMotionStyle } from "../packages/core/product-style.js";
import { planStyleApplication } from "../packages/core/style-pack.js";
import { ProjectStore } from "../packages/local/project-store.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { inspectProjectText } from "../packages/local/text-layout.js";
import { previewProjectStyle } from "../packages/local/style-preview.js";

const referenceStyles = ["honest-review", "interface-tour", "night-current", "street-journal", "blueprint-lines", "broadcast-pulse"];
const hardIssues = new Set(["TEXT_OVERLAP", "TEXT_WORD_BREAK", "TEXT_SAFE_AREA", "TEXT_LOW_CONTRAST", "TEXT_OFF_CANVAS", "TEXT_BOX_OVERFLOW"]);
const screen = '<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960"><rect width="540" height="960" fill="#344656"/><rect x="32" y="70" width="476" height="820" rx="24" fill="#b9c8d1"/><path d="M85 175h370v125H85zM85 330h370v125H85zM85 485h370v125H85z" fill="#eaeff2"/><circle cx="138" cy="237" r="30" fill="#757fc1"/><path d="M201 220h188v16H201zM201 250h138v16H201z" fill="#54708a"/></svg>';

function productFilm(language: "en" | "uk"): Timeline {
  const titles = language === "en" ? ["YOUR NEXT STEP", "See the detail", "Find the right option", "CUSTOMER RATING", "MAKE IT YOURS"] :
    ["ВАШ НАСТУПНИЙ КРОК", "Деталі під рукою", "Знайдіть свій варіант", "ОЦІНКА КЛІЄНТІВ", "СТВОРІТЬ СВОЄ"];
  const kinds = [["hf-media-hook", "title"], ["hf-screen-focus", "product"], ["hf-image-camera", "product"], ["hf-color-card", "title"], ["hf-brand-outro", "end-card"]];
  const clips = kinds.map(([htmlPackageId, blockId], index) => clipSchema.parse({
    id: `scene-${index}`, kind: "motion", trackId: "visual", start: index * 2, duration: 2,
    motion: { blockId, htmlPackageId, mediaAssetId: index < 3 ? "screen" : undefined, props: {
      title: titles[index], ...(index === 3 ? { counterTo: 4.5, counterDecimals: 1, counterDuration: 0 } : {}),
      ...(index === 4 ? { cta: language === "en" ? "Get started" : "Почати" } : {}),
    } },
  }));
  const transitions = clips.slice(1).map((clip, index) => ({
    id: `join-${index}`, kind: "dissolve" as const, easing: "ease-in-out" as const, handles: "hold" as const, fromClipId: clips[index].id, toClipId: clip.id, duration: .2,
  }));
  return { ...emptyTimeline(), version: 2, language, width: 540, height: 960, clips, transitions, brand: { name: "QA fixture", background: "#252433", foreground: "#ffffff", accent: "#fb735b", font: "inter" } };
}

it("preserves content, locks and brand settings and explains visually ineffective choices", () => {
  const start = productFilm("en");
  start.clips[1].styleLocked = true;
  const saved = structuredClone(start);
  const { timeline, visibleChanges } = planStyleApplication(start, "blueprint-lines", { colors: "style" });
  expect(start).toEqual(saved);
  expect(timeline.brand).toEqual(start.brand);
  expect(timeline.clips.map(c => [c.start, c.duration, c.motion?.mediaAssetId, c.motion?.props, c.effects, c.volume])).toEqual(start.clips.map(c => [c.start, c.duration, c.motion?.mediaAssetId, c.motion?.props, c.effects, c.volume]));
  expect(visibleChanges.map(change => change.clipId)).not.toContain(start.clips[1].id);
  expect(resolveMotionStyle(timeline.clips[1].motion!, timeline).brand.background).toBe("#252433");
  expect(resolveMotionStyle(timeline.clips[0].motion!, timeline).style.tokens.font).toBe("jetbrains-mono");
  expect(timeline.background).toBe("#112c46");
  expect(planStyleApplication(timeline, "blueprint-lines", { colors: "brand" }).timeline.background).toBe("#252433");
  expect(planStyleApplication(timeline, "blueprint-lines", { colors: "style" }).warnings[0].code).toBe("STYLE_NO_VISIBLE_EFFECT");
  expect(timeline.transitions?.[0].kind).toBe("dissolve");
  expect(timeline.transitions?.[1].kind).toBe("wipe-right");
});

for (const language of ["en", "uk"] as const) it(`renders six distinct ${language} styles and checks the displayed product text`, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ovk-style-acceptance-"));
  try {
    const store = new ProjectStore(path.join(directory, "projects"));
    const file = path.join(directory, "screen.svg");
    await writeFile(file, screen);
    const timeline = productFilm(language);
    let saved = await store.create({ ...timeline, clips: [], transitions: [] }, language);
    saved = (await store.addAsset(saved.id, saved.revision, file, { id: "screen" })).project;
    saved = await store.update(saved.id, saved.revision, timeline);
    const clock = [1.1, 3.1, 5.1, 7.1, 9.1];
    const raw = await store.snapshot(saved.id, saved.revision);
    const host = await openFrameSession(store, raw);
    const encode = (frames: Buffer[]) => frames.map(frame => frame.toString("base64"));
    try {
      const baseline = await host.batch(clock);
      for (const id of referenceStyles) {
        const proposed = planStyleApplication(timeline, id, { colors: "style" }).timeline;
        const styled = await openFrameSession(store, { ...raw, timeline: proposed });
        try {
          const frames = await styled.batch(clock);
          const differences = await host.page.evaluate(async ({ original, updated }) => {
            const canvas = document.createElement("canvas"); canvas.width = 135; canvas.height = 240;
            const context = canvas.getContext("2d", { willReadFrequently: true })!;
            async function pixels(encoded: string) {
              const image = new Image(); image.src = `data:image/png;base64,${encoded}`; await image.decode();
              context.drawImage(image, 0, 0, canvas.width, canvas.height);
              return context.getImageData(0, 0, canvas.width, canvas.height).data;
            }
            const output = [];
            for (let j = 0; j < original.length; j++) {
              const a = await pixels(original[j]), b = await pixels(updated[j]);
              let changed = 0;
              for (let i = 0; i < a.length; i += 4) {
                if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) >= 24) changed++;
              }
              output.push(changed / (a.length / 4));
            }
            return output;
          }, { original: encode(baseline), updated: encode(frames) });
          expect(differences.filter(ratio => ratio >= .12).length / clock.length, `${id}: ${differences.join(", ")}`).toBeGreaterThanOrEqual(.7);
          const evidence = process.env.V4V_STYLE_PRODUCT_EVIDENCE;
          if (evidence) {
            const folder = path.join(evidence, language, id);
            await mkdir(folder, { recursive: true });
            for (const [index, frame] of frames.entries()) await writeFile(path.join(folder, `scene-${index}.png`), frame);
            await writeFile(path.join(folder, "diff.json"), JSON.stringify(differences));
          }
          expect(await styled.frame(clock[0])).toEqual(frames[0]);
        } finally { await styled.close(); }
        const review = await store.update(saved.id, saved.revision, { ...proposed, width: 1080, height: 1920 });
        const report = await inspectProjectText(store, review.id, review.revision);
        expect(report.issues.filter(issue => hardIssues.has(issue.code)), JSON.stringify({ id, language, issues: report.issues })).toEqual([]);
        saved = review;
      }
      const beforePreview = await store.get(saved.id);
      const preview = await previewProjectStyle(store, saved.id, saved.revision, "blueprint-lines");
      expect(preview.frames).toHaveLength(4);
      expect(preview.frames.every(frame => frame.png.subarray(0, 4).equals(Buffer.from([137, 80, 78, 71])))).toBe(true);
      expect(await store.get(saved.id)).toEqual(beforePreview);
    } finally { await host.close(); }
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 300000);

it("chooses readable colour-card and CTA text across the installed styles", () => {
  expect(formatCounterValue(4.5, 1, "uk")).toBe("4,5");
  expect(formatCounterValue(49_000, 0, "uk").replace(/\s/g, " ")).toBe("49 000");
  expect(CREATIVE_STYLES.length).toBeGreaterThanOrEqual(30);
  for (const { tokens } of CREATIVE_STYLES) for (const surface of [undefined, "accent", "background"]) {
    const color = colorCardSurface(surface, tokens.accent, tokens.background, tokens.foreground, true);
    if (surface) expect(color).toBe(tokens[surface]);
    expect(contrastRatio(color, legibleInk(color, tokens.foreground))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokens.accent, legibleInk(tokens.accent, tokens.foreground))).toBeGreaterThanOrEqual(4.5);
  }
});


it("audits verified camera text rectangles at title and frame edges", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "ovk-camera-text-"));
  try {
    const store = new ProjectStore(directory);
    const source = productFilm("en");
    const camera = source.clips[2], motion = camera.motion!;
    // Keep the camera fixed so the source rectangle projections are predictable.
    const props = { title: "CAMERA TITLE", titleY: .5, zoom: 1.25, fromZoom: 1.25, uiTextAspect: .5625, uiTextRegions: [.25, .48, .5, .08, .08, .2, .18, .04] };
    let project = await store.create({ ...source, clips: [{ ...camera, start: 0, motion: { ...motion, mediaAssetId: undefined, props } }], transitions: [] });
    const measured = await inspectProjectText(store, project.id, project.revision);
    expect(measured.issues.map(issue => issue.code)).toEqual(expect.arrayContaining(["SCENE_TITLE_COVERS_UI_TEXT", "SCENE_UI_TEXT_CLIPPED"]));
    project = await store.update(project.id, project.revision, { ...project.timeline, clips: [{ ...project.timeline.clips[0], motion: { ...motion, mediaAssetId: undefined, props: { ...props, titleY: .75, zoom: 1, fromZoom: 1 } } }] });
    expect((await inspectProjectText(store, project.id, project.revision)).issues.map(issue => issue.code)).not.toEqual(expect.arrayContaining(["SCENE_TITLE_COVERS_UI_TEXT", "SCENE_UI_TEXT_CLIPPED"]));
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 45000);

it("keeps plain text readable on a photo without boxing separate titles", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ovk-photo-text-"));
  try {
    const store = new ProjectStore(root);
    const photo = path.join(root, "marble.svg");
    await writeFile(photo, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#343434"/><path d="M0 40h400m0 50H0m0 70h400" stroke="#cccccc" stroke-width="19"/></svg>');
    let project = await store.create({ ...emptyTimeline(), width: 540, height: 960 });
    project = (await store.addAsset(project.id, project.revision, photo, { id: "photo" })).project;
    const label = clipSchema.parse({ id: "label", trackId: "titles", kind: "text", text: "Marble", color: "#ffffff", textBackground: false,
      start: 0, duration: 2, x: .15, y: .39, width: .7, height: .22, fontSize: 48 });
    const image = clipSchema.parse({ id: "image", trackId: "visual", kind: "image", fit: "cover", assetId: "photo", start: 0, duration: 2 });
    const source = { ...project.timeline, clips: [image, label, { ...label, id: "later", start: 2 },
      { ...label, id: "locked", start: 0, y: .65, styleLocked: true }] };
    const planned = planStyleApplication(source, "editorial-halftone", { colors: "style" });
    const [styledImage, styledLabel, later, locked] = planned.timeline.clips;
    expect(styledLabel).toMatchObject({ text: label.text, x: label.x, y: label.y, start: label.start,
      duration: label.duration, fontSize: label.fontSize, textBackground: true, backgroundFit: "text", backgroundOpacity: 1 });
    expect(contrastRatio(styledLabel.backgroundColor, styledLabel.color)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(styledLabel.backgroundColor, styledLabel.accentColor)).toBeGreaterThanOrEqual(4.5);
    expect(later.textBackground).toBe(false);
    expect(locked).toEqual(source.clips[3]);
    expect(styledImage).toEqual(image);
    expect(planned.visibleChanges.find(entry => entry.clipId === label.id)?.changes).toContain("textBackground");
    project = await store.update(project.id, project.revision, planned.timeline);
    const session = await openFrameSession(store, await store.snapshot(project.id, project.revision));
    try {
      await session.frame(1);
      const colors = await session.page.evaluate(({ background, foreground }) => {
        const canvas = document.querySelector("canvas")!;
        const rgba = canvas.getContext("2d")!.getImageData(170, 410, 200, 140).data;
        return [background, foreground].map(color => {
          const hex = parseInt(color.slice(1), 16);
          let count = 0;
          for (let i = 0; i < rgba.length; i += 4) {
            if (rgba[i] === (hex >> 16) && rgba[i + 1] === ((hex >> 8) & 255) && rgba[i + 2] === (hex & 255)) count++;
          }
          return count;
        });
      }, { background: styledLabel.backgroundColor, foreground: styledLabel.color });
      expect(colors[0]).toBeGreaterThan(100);
      expect(colors[1]).toBeGreaterThan(50);
    } finally { await session.close(); }
  } finally { await rm(root, { recursive: true, force: true }); }
}, 30000);
