import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EditorHostProvider } from "../packages/editor/host.js";
import { EditorMessage, normalizeEditorMessage } from "../packages/editor/i18n.js";
import VideoEditor from "../packages/editor/VideoEditor.js";
import { EditorInspector } from "../packages/editor/EditorInspector.js";
import { emptyTimeline } from "../packages/core/schema.js";

describe("host interface translations", () => {
  it("keeps English and safe interpolation without a host translator", () => {
    expect(renderToStaticMarkup(createElement(EditorMessage, { text: "Saved {count} files", values: { count: 3 } }))).toBe("Saved 3 files");
  });
  it("uses the host language while preserving the project data", () => {
    const timeline = emptyTimeline(); timeline.title = "My original Ukrainian project";
    const dictionary: Record<string,string> = { "Project": "Проєкт", "Select a clip to edit its settings.": "Виберіть кліп, щоб змінити його налаштування." };
    const messages: string[] = [];
    const output = renderToStaticMarkup(createElement(EditorHostProvider, { value: { locale: "uk", translate: message => { messages.push(message); return dictionary[message] || message; } }, children: createElement(EditorInspector, { timeline, onChange() {}, onTimeline() {}, onReplace() {}, onGenerate() {}, onCaptions() {} }) }));
    expect(messages.length).toBeGreaterThan(10);
    expect(output).toContain("Проєкт");
    expect(timeline.title).toBe("My original Ukrainian project");
  });
  it("translates the editor navigation as well as inspector fields", () => {
    const messages: Record<string,string> = { Media: "Медіафайли", Design: "Оформлення", Generate: "Генерація", "Untitled film": "Фільм без назви" };
    const html = renderToStaticMarkup(createElement(VideoEditor, { userId: null, host: { translate: message => messages[message] || message } }));
    expect(html).toContain("Фільм без назви"); expect(html).toContain("Медіафайли"); expect(html).toContain("Оформлення"); expect(html).not.toContain(">Design<");
  });
  it("normalizes variable UI summaries without rewriting their values", () => {
    expect(normalizeEditorMessage("План: 4 кліпів, 2 переходів. Заблоковано: 1; медіа без автоматичного перефарбування: 3. Текст, джерела, монтаж і звук зберігаються. Бренд і ручні перевизначення мають пріоритет.")).toBe("Plan: 4 clips, 2 transitions. Blocked: 1; media without automatic recoloring: 3. Text, sources, editing, and sound are preserved. Brand and manual overrides take priority.");
  });
  it("normalizes legacy Ukrainian teaching labels to English before translation", () => {
    const seen: string[] = [];
    renderToStaticMarkup(createElement(EditorHostProvider, { value: { translate: message => { seen.push(message); return message; } }, children: createElement(EditorMessage, { text: "Скопійовано" }) }));
    expect(seen).toEqual(["Copied"]);
  });
});

describe("filmmaking source terminology", () => {
  it("keeps continuous takes distinct from wide framing", () => {
    expect(normalizeEditorMessage("Довгий план")).toBe("Long take");
    expect(normalizeEditorMessage("Деталь-вставка")).toBe("Insert shot");
    expect(normalizeEditorMessage("Наїзд")).toBe("Push-in");
    expect(normalizeEditorMessage("Склейка по дії")).toBe("Match on action");
    expect(normalizeEditorMessage("Світлові контури й повільний рух для атмосферного вступу.")).toContain("slow movement");
  });
});
