import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { contrastRatio } from "../packages/core/color.js";
import { libraryScenePlanSchema, planLibraryScene } from "../packages/core/library-scene-plan.js";
import { reframeTimeline } from "../packages/core/project-versions.js";
import { emptyTimeline } from "../packages/core/schema.js";
import { openFrameSession } from "../packages/local/render-host.js";
import { ProjectStore } from "../packages/local/project-store.js";
import type { z } from "zod";

type DrawTrace = { text: { value: string; x: number; y: number; color: string; size: number; inkCenter: number }[]; images: { sx: number; sy: number; sw: number; sh: number; x: number; y: number; w: number; h: number }[] };

it("renders the reviewed scenes with visible text, readable crops and responsive layout", async () => {
  const region = [.03, .49, .94, .08] as const;
  type Props = z.input<typeof libraryScenePlanSchema>["props"];
  const scenes: (Props & { sample?: number })[] = [
    { recipeId: "editorial-photo", title: "Bookmatched stone", subtitle: 'Bookmatched · 117" × 73"', assetIds: ["slab"], editorial: { camera: { hold: true }, dimensions: [
      { from: [.08, .43], to: [.08, .92], label: '134"', counter: { to: 134, suffix: '"' } },
      { from: [.52, .07], to: [.64, .07], label: 'Thickness {value}', counter: { to: 3, suffix: " cm" } },
    ] } },
    { recipeId: "kinetic-words", title: "Marble bright", assetIds: ["slab"], background: "#efdfcd", foreground: "#ffffff", accent: "#d9a3a8", editorial: { words: { highlightWord: 1, position: "center" } } },
    { recipeId: "progress-marks", title: "Desktop details", assetIds: ["slab"] },
    { recipeId: "phone-feature", title: "A visible feature", assetIds: ["phone"], editorial: { detailCrop: [...region], marks: [{ kind: "ring", point: [.3, .37], color: "#00ff00" }] } },
    { recipeId: "media-cascade", title: "Made for every room", assetIds: ["slab", "phone", "right"], sample: .45 },
    { recipeId: "phone-rows", title: "Requests", assetIds: ["phone", "phone", "phone"], editorial: { windows: [{ crop: [...region] }, { crop: [...region] }] } },
    { recipeId: "paired-phones", title: "Together", items: ["First", "Second"], assetIds: ["phone", "right"] },
    { recipeId: "checked-cards", title: "Choices", items: ["Accept alliance", "Approved"], assetIds: ["phone", "right"], editorial: { windows: [{ crop: [...region] }] } },
    { recipeId: "crossed-grid", title: "Claims", items: ["Buy power", "Skip the grind", "Win by wallet"] },
    { recipeId: "kinetic-outro", title: "Try it", items: ["Download"] },
    { recipeId: "overview-lens", title: "One line\nTwo lines\nThree lines", subtitle: "Zoomed section", assetIds: ["slab"], editorial: { detailCrop: [.16, .18, .62, .48] } },
    { recipeId: "lesson-icons", title: "Lesson begins\nUse these icons", editorial: { icons: [{ icon: "spark", zone: "T", enter: "top" }] } },
    { recipeId: "spring-panels", title: "Six steps", items: ["First step", "Second step", "Third step", "Fourth step", "Fifth step", "Sixth step"], assetIds: ["phone"] },
    { recipeId: "depth-carousel", title: "Photo carousel", subtitle: "Products in context", assetIds: ["slab", "phone", "right"] },
    { recipeId: "kinetic-particles", title: "Particles", subtitle: "Readable secondary text" },
    { recipeId: "chart-chips", title: "Chart", items: ["42 users", "Delicate blue with gold", "95 percent"], assetIds: ["slab"] },
  ];
  const root = await mkdtemp(path.join(tmpdir(), "ovk-responsive-"));
  try {
    const store = new ProjectStore(root);
    let project = await store.create({ ...emptyTimeline(), version: 2, width: 360, height: 640, fps: 24, brand: { name: "Test brand", background: "#2b211e", foreground: "#fbf6ef" } });
    for (const [id, width, height, color] of [["slab", 480, 240, "#fafafa"], ["phone", 240, 480, "#422799"], ["right", 240, 480, "#315575"]] as const) {
      const file = path.join(root, id + ".svg");
      await writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${color}"/><path d="M0 ${height / 2}h${width}" stroke="#facb40" stroke-width="10"/></svg>`);
      project = (await store.addAsset(project.id, project.revision, file, { id })).project;
    }
    const media = store.view(project).media;
    for (const [index, { sample, ...props }] of scenes.entries()) {
      project = await store.edit(project.id, project.revision, planLibraryScene(project.timeline, {
        id: props.recipeId, start: index * 2, duration: 2, props,
      }, media).operations);
    }
    const snapshot = await store.snapshot(project.id, project.revision);
    for (const [width, height] of [[360, 640], [360, 360], [640, 360]]) {
      const result = reframeTimeline(project.timeline, { width, height }, media);
      expect(result.cannotFit.map(item => item.clipId).every(id => id === "editorial-photo")).toBe(true);
      const session = await openFrameSession(store, { ...snapshot, timeline: result.timeline });
      try {
        await session.page.evaluate(() => {
          const trace: DrawTrace = { text: [], images: [] };
          Object.assign(window, { editorialTrace: trace });
          const prototype = CanvasRenderingContext2D.prototype;
          const fill = prototype.fillText;
          prototype.fillText = function (value, x, y, maxWidth) {
            const matrix = this.getTransform(), metrics = this.measureText(value);
            trace.text.push({ value, x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f,
              color: String(this.fillStyle), size: Number(/([\d.]+)px/.exec(this.font)?.[1]),
              inkCenter: matrix.d * (y + (metrics.actualBoundingBoxDescent - metrics.actualBoundingBoxAscent) / 2) + matrix.f });
            if (maxWidth === undefined) fill.call(this, value, x, y);
            else fill.call(this, value, x, y, maxWidth);
          };
          const draw = prototype.drawImage;
          prototype.drawImage = function (source: CanvasImageSource, ...args: number[]) {
            if (args.length === 8 || args.length === 4) {
              const image = source as ImageBitmap;
              const [sx, sy, sw, sh, dx, dy, w, h] = args.length === 8 ? args : [0, 0, image.width, image.height, ...args];
              const matrix = this.getTransform();
              trace.images.push({ sx, sy, sw, sh, x: matrix.a * dx + matrix.c * dy + matrix.e, y: matrix.b * dx + matrix.d * dy + matrix.f, w, h });
            }
            Reflect.apply(draw, this, [source, ...args]);
          } as typeof draw;
        });
        for (const [index, scene] of scenes.entries()) {
          await session.page.evaluate(() => {
            const trace = (window as Window & { editorialTrace: DrawTrace }).editorialTrace;
            trace.text.length = 0;
            trace.images.length = 0;
          });
          const png = await session.frame(index * 2 + (scene.sample ?? 1.6));
          const evidence = process.env.V4V_EDITORIAL_RESPONSIVE_EVIDENCE;
          if (evidence) {
            await mkdir(evidence, { recursive: true });
            await writeFile(path.join(evidence, `${width}x${height}-${scene.recipeId}.png`), png);
          }
          const { text, images } = await session.page.evaluate(() => (window as Window & { editorialTrace: DrawTrace }).editorialTrace);
          const values = text.map(mark => mark.value).join(" ");
          if (scene.recipeId === "editorial-photo" || scene.recipeId === "kinetic-words") {
            const sample = await session.page.evaluate(({ x, y }) =>
              Array.from(document.querySelector("canvas")!.getContext("2d")!.getImageData(x, y, 1, 1).data),
              { x: Math.round(width * .13), y: Math.round(height * (scene.recipeId === "editorial-photo" ? .075 : .39)) });
            expect(sample).toEqual(scene.recipeId === "editorial-photo" ? [43, 33, 30, 255] : [239, 223, 205, 255]);
          }
          if (scene.recipeId === "editorial-photo") {
            expect(values).toContain("Bookmatched ·");
            expect(values).toContain("Thickness 3 cm");
            if (width > height) {
              const pill = text.find(mark => mark.value === '134"');
              expect(pill?.x).toBeLessThan(width * .26);
              expect(values.match(/134"/g)).toHaveLength(1);
            }
          }
          if (scene.recipeId === "kinetic-words") {
            const highlight = text.find(mark => mark.value === "bright");
            expect(highlight).toBeDefined();
            expect(contrastRatio(highlight!.color, "#efdfcd")).toBeGreaterThanOrEqual(4.5);
          }
          if (scene.recipeId === "progress-marks") {
            const screenshot = images.findLast(image => image.w <= width);
            expect(screenshot!.w).toBeGreaterThan(width * (width > height ? .70 : .90));
            expect(screenshot!.y).toBeGreaterThan(Math.max(...text.map(mark => mark.y)));
          }
          if (scene.recipeId === "media-cascade") {
            expect(text.some(mark => mark.value === "Made" && mark.y < height * .25)).toBe(true);
          }
          if (scene.recipeId === "phone-feature") {
            expect(images.some(image => image.sy === 0 && image.sh / image.sw === 2), JSON.stringify(images)).toBe(true);
            expect(images.some(image => image.sy > 0 && image.sw / image.sh > 4)).toBe(true);
            if (width > height) {
              expect(images.find(image => image.sy === 0 && image.sh / image.sw === 2)?.x).toBeLessThan(width * .3);
              expect(images.find(image => image.sy > 0 && image.sw / image.sh > 4)?.x).toBeGreaterThan(width * .4);
            }
            const ring = await session.page.evaluate(() => {
              const canvas = document.querySelector("canvas")!;
              const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
              let count = 0;
              for (let i = 0; i < data.length; i += 4) if (data[i + 1] > 240 && data[i] < 30 && data[i + 2] < 30) count++;
              return count;
            });
            expect(ring).toBeGreaterThan(10);
          }
          if (scene.recipeId === "phone-rows" || scene.recipeId === "checked-cards") {
            const row = images.find(image => image.sy > 0 && image.sw / image.sh > 4);
            expect(row!.sw / row!.sh).toBeCloseTo(.94 / (.08 * 2));
            expect(row!.w / row!.h).toBeCloseTo(row!.sw / row!.sh);
            if (scene.recipeId === "checked-cards") {
              expect(values).not.toContain("Accept alliance");
              const slot = height * (.945 - .265) / 2;
              expect(text.find(mark => mark.value === "Approved")?.inkCenter).toBeCloseTo(height * .265 + slot * 1.43, 4);
            }
          }
          if (scene.recipeId === "paired-phones" && height > width) {
            expect(images.filter(image => image.sh / image.sw === 2 && image.w > width * .30)).toHaveLength(2);
          }
          if (scene.recipeId === "overview-lens") {
            expect(Math.max(...text.filter(mark => mark.value !== "Zoomed section").map(mark => mark.y))).toBeLessThan(images[0].y);
            if (width > height) expect(images.find(image => image.sx > 0)?.x).toBeGreaterThanOrEqual(width / 2);
          }
          if (scene.recipeId === "kinetic-outro") {
            expect(text.find(mark => mark.value === "Download")?.inkCenter).toBeCloseTo(height * .61 + Math.min(width, height) * .089 / 2, 4);
          }
          if (scene.recipeId === "chart-chips") {
            const chips = text.filter(mark => scene.items!.includes(mark.value));
            expect(chips).toHaveLength(3);
            expect(new Set(chips.map(chip => chip.size)).size).toBe(1);
            for (const chip of chips) expect(chip.inkCenter).toBeCloseTo(height * .73 + Math.min(width, height) * .089 / 2, 0);
          }
          if (scene.recipeId === "crossed-grid" || scene.recipeId === "spring-panels") {
            for (const item of scene.items!) expect(values).toContain(item);
            expect(Math.max(...text.map(mark => mark.y))).toBeLessThan(height * .96);
          }
          if (height > width) {
            const secondary = scene.recipeId === "depth-carousel" || scene.recipeId === "kinetic-particles" ? scene.subtitle
              : undefined;
            if (secondary) expect(text.find(mark => mark.value === secondary)?.size).toBeGreaterThanOrEqual(width * .043);
          }
        }
      } finally { await session.close(); }
    }
  } finally { await rm(root, { recursive: true, force: true }); }
}, 60_000);
