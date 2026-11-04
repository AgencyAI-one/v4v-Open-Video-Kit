// Reproducible authored examples. No model calls, downloaded imagery, or purchased assets.
import path from "node:path";
import { mkdir, writeFile, readFile, copyFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { z, CREATIVE_STYLES, EDITOR_FONT_CATALOG, ENGINE_VERSION, styleGuidance, styleDefinitionSchema, styleExampleTimeline, motionPropsSchemas } from "../dist/core/index.js";
import { ProjectStore, renderProject, snapshotProject, hashBytes, jsonBytes } from "../dist/local/index.js";

const { values } = parseArgs({ options: { ids: { type: "string" }, output: { type: "string", default: "library/styles" }, render: { type: "boolean", default: false } } });
const styles = values.ids ? values.ids.split(",").map(id => { const style = CREATIVE_STYLES.find(s => s.id === id); if (!style) throw new Error(`Unknown style ${id}`); return style; }) : CREATIVE_STYLES;
const output = path.resolve(values.output), workspace = path.resolve(".cache/style-build", randomUUID()), store = new ProjectStore(workspace);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: process.getuid?.() === 0 ? ["--no-sandbox"] : [] });
try {
  const pending = [...styles];
  async function worker() {
    while (pending.length) {
      const style = pending.shift(), guide = styleGuidance(style.id), dir = path.join(output, style.id), files = [];
      const fontLicense = EDITOR_FONT_CATALOG.find(font => font.id === style.tokens.font).license === "Apache License 2.0" ? "Apache-2.0" : "OFL-1.1";
      await mkdir(path.join(dir, "assets"), { recursive: true }); await mkdir(path.join(dir, "blocks"), { recursive: true });
      const save = async (file, value) => { await writeFile(path.join(dir, file), typeof value === "string" ? value : jsonBytes(value)); files.push(file); };
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      try {
        // Original vector-like Canvas illustration. All type uses browser sans-serif;
        // this raster is a clearly labelled fictional UI, not an actual captured product.
        const png = await page.evaluate(({ tokens: t }) => {
          const canvas = document.createElement("canvas"); canvas.width = 1280; canvas.height = 800;
          const c = canvas.getContext("2d"); c.fillStyle = t.background; c.fillRect(0, 0, 1280, 800);
          c.fillStyle = t.foreground; c.font = "bold 40px sans-serif"; c.fillText("МАЙСТЕРНЯ ІДЕЙ", 64, 88);
          c.font = "24px sans-serif"; c.fillText("Авторська ілюстрація · вигаданий інтерфейс", 64, 136);
          c.fillStyle = t.accent; c.fillRect(64, 174, 1152, 3);
          ["Задум", "Послідовність", "Історія"].forEach((text, i) => {
            const x = 64 + i * 392; c.strokeStyle = t.foreground; c.lineWidth = 2; c.strokeRect(x, 225, 368, 420);
            c.fillStyle = t.accent; c.beginPath(); c.arc(x + 64, 295, 22, 0, Math.PI * 2); c.fill();
            c.fillStyle = t.foreground; c.font = "bold 32px sans-serif"; c.fillText(text, x + 28, 390);
            c.globalAlpha = .5; for (let j = 0; j < 3; j++) c.fillRect(x + 28, 440 + j * 40, 260 - j * 36, 6); c.globalAlpha = 1;
          });
          c.fillStyle = t.foreground; c.font = "22px sans-serif"; c.fillText("Навчальний матеріал Open Video Kit", 64, 736);
          return canvas.toDataURL("image/png").split(",")[1];
        }, style);
        await writeFile(path.join(dir, "assets/illustration.png"), Buffer.from(png, "base64")); files.push("assets/illustration.png");
      } finally { await page.close(); }
      const full = styleExampleTimeline(style.id), timeline = { ...full, width: 540, height: 960 };
      await save("style.json", styleDefinitionSchema.parse(style)); await save("example.json", timeline);
      for (const clip of timeline.clips) await save(`blocks/${clip.motion.blockId}.json`, { ...clip, id: clip.motion.blockId, start: 0 });
      await save("blocks/transition.json", { kind: style.tokens.transition, duration: .36, easing: "ease-in-out", handles: "hold" });
      await save("props.schema.json", Object.fromEntries(timeline.clips.map(c => [c.motion.blockId, z.toJSONSchema(motionPropsSchemas[c.motion.blockId], { io: "input", target: "draft-7" })])));
      const ease = style.tokens.motion === "spring" ? "back-out" : "ease-out";
      await save("STYLE.md", `# ${style.nameUk} / ${style.name}\n\n${guide.descriptionUk}\n\n${style.description}\n\n## Палітра / Palette\n\nBackground ${style.tokens.background}; foreground ${style.tokens.foreground}; accent ${style.tokens.accent}; muted ${style.tokens.muted}. Font: ${style.tokens.font}, bundled ${fontLicense}. Layout: ${style.tokens.layout}; motif: ${style.tokens.motif}.\n\n## Рух / Motion\n\nПоява native-блоку: 0,65 с, ${ease}; для cut — одразу. Ритм прикладу: 5 сцен по 2,4 с. Перехід ${style.tokens.transition}: 0,36 с, ease-in-out, held handles; монтаж та звук не зміщуються. Caption preset: ${style.tokens.caption}. Приклади без звуку; для озвучки подовжуйте сцени під справжній запис.\n\n## Матеріали / Sources\n\n${guide.sourcesUk}\n\nПриклад містить власний навчальний макет, а не справжній продукт, відгук чи ціну. Число 3 означає три пункти сценарію. No performance, sales or user claims are made.\n\n## BANNED\n\n${guide.avoidUk}\n\nУ всіх форматах: не обрізайте текст; не накривайте факти декором; не переносіть сторонні кадри, шрифти чи музику без права. Do not invent quotations, prices, scarcity or statistics.\n\n## Редагування / Editing\n\nblocks/ містить незалежні параметризовані native-сцени: title, list, browser з mediaAssetId, counter і end-card; transition.json задає стик. Схеми props — у props.schema.json. Тексти, seed, медіа, тривалість, palette/font overrides редагуються в Studio або MCP. example.json — повний таймлайн із явним motion.layout та профілем spec-portrait-1080: смуга 168–1330 px на 1080×1920, мінімум 28 px на коротку сторону 1080 px. Зміна профілю не пересуває вміст; для іншого формату створіть відповідний шаблон або застосуйте перевірену пропозицію компонування. 9:16, 16:9, 1:1, 4:5; 24/25/30/60 fps.\n`);
      await save("prompt.md", `# Авторський production brief / Original production brief\n\nСтворити 12-секундний вертикальний навчальний ролик «${style.nameUk}» у стилі ${style.id}. Заголовок: «${guide.example.headline}». Пояснення: «${guide.example.supporting}». Три пункти: ${guide.example.items.join("; ")}. Показати власний вигаданий екран майстерні з явним підписом ілюстрації. Лічильник 3 повторює кількість пунктів. Фінал: «${guide.example.cta}». Звук відсутній; не синтезувати голос і не вигадувати продукт.\n\nThis brief is implemented deterministically by scripts/build-library.mjs and styleExampleTimeline, not sent to an AI model. Change the editable JSON/props for your project.\n\nРецепт відтворення:\n\n\`\`\`sh\nnpm run build\nnode scripts/build-library.mjs --ids ${style.id} --render\n\`\`\`\n`);
      await save("rubric.md", `# Перевірка / Review\n\n- P0: читабельний український текст у всіх п'яти сценах; немає пропущеного asset або шрифту. / All five scenes retain readable Ukrainian text, fonts and media.\n- P0: назви, цифри й кадри відповідають джерелам; навчальний екран позначено. / Claims match sources; illustration is labelled.\n- P0: немає обрізання тексту, випадкового чорного кадру чи зміни тривалості на переході. / No clipped text, accidental black frame or transition retiming.\n- P1: ${guide.avoidUk}\n- P1: текст має час для читання; довга озвучка потребує довших сцен. / Reading time fits; extend scenes for narration.\n- P1: ${style.tokens.font}, ${style.tokens.motif} та ${style.tokens.transition} формують узгоджений стиль. / Font, motif and transitions remain coherent.\n\n12 с; 360 кадрів; 540×960; 30 fps; звук навмисно відсутній. Автоматичні schema/hash/probe перевірки доповнюють перегляд реальних кадрів; вони не доводять якість озвучки.\n`);
      let project = await store.create(timeline, style.id);
      project = (await store.addAsset(project.id, project.revision, path.join(dir, "assets/illustration.png"), { id: "style-illustration", name: "Original workshop illustration", provenance: { source: "Original Canvas illustration in scripts/build-library.mjs", license: "Apache-2.0" } })).project;
      let report;
      if (values.render) { report = await renderProject(store, project.id, project.revision, path.join(workspace, `${style.id}.mp4`)); await copyFile(report.output, path.join(dir, "preview.mp4")); }
      else { try { await readFile(path.join(dir, "preview.mp4")); } catch { throw new Error(`${style.id}: --render is required for a new pack.`); } }
      files.push("preview.mp4");
      const frames = await snapshotProject(store, project.id, project.revision, path.join(workspace, `${style.id}-frames`), { times: [1.2, 3.6, 6, 8.4, 10.8] });
      await copyFile(frames.frames[0].path, path.join(dir, "poster.png")); files.push("poster.png");
      await copyFile(frames.contactSheet, path.join(dir, "contact-sheet.png")); files.push("contact-sheet.png");
      await save("review.json", { status: "candidate", reviewer: null, schema: "passed", render: report ? { frames: report.frames, duration: report.duration, width: report.width, height: report.height, hasAudio: report.hasAudio, sha256: report.sha256, browserVersion: report.browserVersion } : { status: "existing preview; rerender before release" }, frameEvidence: frames.frames.map(f => ({ time: f.time, sha256: f.sha256 })), visual: "Pending review of actual scene contact sheets; automatic checks do not assert visual quality.", audio: "Intentionally silent; no voice-quality claim." });
      const manifest = { formatVersion: 1, kind: "style", id: style.id, version: style.version, status: "candidate", compatibility: { timelineVersions: [2], fps: [24, 25, 30, 60], aspects: ["9:16", "16:9", "1:1", "4:5"], runtime: "reviewed-native-blocks" }, attribution: "V4V Open Video Kit contributors. Original code, text and illustrative media.", license: "Apache-2.0", dependencies: { font: style.tokens.font, fontLicense, blocks: ["title", "list", "counter", "browser", "end-card"] }, example: "example.json", preview: "preview.mp4", poster: "poster.png", previewInfo: { width: 540, height: 960, fps: 30, duration: 12, audio: "silent" }, assets: [{ id: "style-illustration", file: "assets/illustration.png", source: "Original Canvas illustration in scripts/build-library.mjs; fictional workshop interface, not a captured product", license: "Apache-2.0", sha256: hashBytes(await readFile(path.join(dir, "assets/illustration.png"))) }], files: await Promise.all(files.sort().map(async file => { const bytes = await readFile(path.join(dir, file)); return { path: file, sha256: hashBytes(bytes), bytes: bytes.length }; })), verification: { review: "review.json", rendererVersion: ENGINE_VERSION, rendererSha256: hashBytes(await readFile(path.resolve("dist/browser/renderer.js"))), source: "original editable fixture; no AI generation or third-party media" } };
      await writeFile(path.join(dir, "manifest.json"), jsonBytes(manifest));
      process.stdout.write(JSON.stringify({ id: style.id, frames: frames.frames.map(f => f.path), contactSheet: frames.contactSheet, elapsedMs: report?.elapsedMs }) + "\n");
    }
  }
  await Promise.all([worker(), worker()]);
} finally { await browser.close(); }
