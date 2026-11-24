"use client";
import { EDITOR_SOURCE_MESSAGES } from "./source-messages.js";
import { useCallback } from "react";
import { useEditorHost } from "./host.js";
const sourceTemplates = Object.entries(EDITOR_SOURCE_MESSAGES).filter(([key]) => /\{\w+\}/.test(key)).map(([key, value]) => {
  const names: string[] = [];
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let pattern = "^", cursor = 0;
  for (const match of key.matchAll(/\{(\w+)\}/g)) {
    pattern += escape(key.slice(cursor, match.index)) + "([\\s\\S]*?)"; names.push(match[1]); cursor = match.index! + match[0].length;
  }
  return { regex: new RegExp(pattern + escape(key.slice(cursor)) + "$"), names, value };
});
export function normalizeEditorMessage(message: string) {
  if (Object.hasOwn(EDITOR_SOURCE_MESSAGES, message)) return EDITOR_SOURCE_MESSAGES[message];
  for (const template of sourceTemplates) {
    const match = template.regex.exec(message);
    if (match) return template.value.replace(/\{(\w+)\}/g, (token, name: string) => { const index = template.names.indexOf(name); return index < 0 ? token : match[index + 1]; });
  }
  return message;
}
export function useEditorTranslator() {
  const { translate } = useEditorHost();
  return useCallback((message: string | null | undefined, values?: Record<string, string | number>) => {
    if (message == null) return "";
    message = normalizeEditorMessage(message);
    if (translate) return translate(message, values);
    return message.replace(/\{(\w+)\}/g, (match, key: string) => values && Object.hasOwn(values, key) ? String(values[key]) : match);
  }, [translate]);
}
export function EditorMessage({ text, values }: { text?: string | null; values?: Record<string, string | number> }) {
  const t = useEditorTranslator();
  return <>{t(text, values)}</>;
}
