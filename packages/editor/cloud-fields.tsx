"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import s from "./editor.module.css";

export type CloudField = {
  type: string; description?: string; required?: boolean; default?: unknown; allowed?: unknown[];
  minimum?: number; maximum?: number; maxLength?: number; media_type?: string;
  properties?: Record<string, CloudField>; allowed_by_variant?: Record<string, unknown[]>;
  required_when?: { field: string; equals?: unknown; notEquals?: unknown; truthy?: boolean };
  visible_when?: { field: string; equals?: unknown; notEquals?: unknown; truthy?: boolean };
};
export type CloudModel = { id: string; name?: string; type: string; enabled: boolean; input_schema: Record<string, CloudField>; parameters_schema: Record<string, CloudField> };
function matches(condition: CloudField["visible_when"], values: Record<string, unknown>) {
  if (!condition) return true;
  const value = values[condition.field === "provider" ? "variant" : condition.field];
  if ("equals" in condition) return value === condition.equals;
  if ("notEquals" in condition) return value !== condition.notEquals;
  return typeof condition.truthy === "boolean" ? Boolean(value) === condition.truthy : true;
}
export function cloudDefaults(fields: Record<string, CloudField>) {
  return Object.fromEntries(Object.entries(fields).filter(([, f]) => f.default !== undefined).map(([key, f]) => [key, f.default]));
}
export function CloudFields({ fields, values, allValues, onChange, disabled }: { fields: Record<string, CloudField>; values: Record<string, unknown>; allValues: Record<string, unknown>; onChange: (key: string, value: unknown) => void; disabled: boolean }) {
  const uiT = useEditorTranslator();

  return <>{Object.entries(fields).filter(([key, field]) => {
    if (key === "prompt") return false;
    return matches(field.visible_when, allValues);
  }).map(([key, field]) => {
    const value = values[key], label = key.replace(/([A-Z])/g, " $1").replaceAll("_", " "), allowed = field.allowed_by_variant?.[String(allValues.variant)] || field.allowed;
    const required = Boolean(field.required || (field.required_when && matches(field.required_when, allValues)));
    const title = `${label[0].toUpperCase()}${label.slice(1)}${required ? " *" : ""}`;
    if (field.type === "boolean") return <label key={key} className={s.field}><span>{<EditorMessage text={title} />}</span><input aria-label={uiT(title)} type="checkbox" checked={Boolean(value)} disabled={disabled} onChange={event => onChange(key, event.target.checked)} /></label>;
    if (allowed?.length) return <label key={key} className={s.field}><span>{<EditorMessage text={title} />}</span><select required={required} aria-label={uiT(title)} value={value === undefined ? "" : String(value)} disabled={disabled} onChange={event => onChange(key, allowed.find(option => String(option) === event.target.value))}><option value="">{uiT("Use model default")}</option>{allowed.map(option => <option key={String(option)} value={String(option)}>{String(option)}</option>)}</select></label>;
    if (field.type === "number") return <label key={key} className={s.field}><span>{<EditorMessage text={title} />}</span><input required={required} aria-label={uiT(title)} type="number" step="any" min={field.minimum} max={field.maximum} value={typeof value === "number" ? value : ""} disabled={disabled} onChange={event => onChange(key, event.target.value === "" ? undefined : Number(event.target.value))} /></label>;
    if (field.type === "object" && field.properties) return <details key={key}><summary>{<EditorMessage text={title} />}</summary><CloudFields fields={field.properties} values={value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}} allValues={allValues} disabled={disabled} onChange={(child, next) => onChange(key, { ...(value && typeof value === "object" ? value : {}), [child]: next })} /></details>;
    if (field.type === "array" && field.media_type) return <label key={key} className={s.field}><span>{<EditorMessage text={title} />}{" "}<EditorMessage text={"· one URL or V4V file ID per line"} /></span><textarea required={required} aria-label={uiT(title)} rows={3} value={Array.isArray(value) ? value.join("\n") : ""} disabled={disabled} onChange={event => onChange(key, event.target.value.split("\n").map(line => line.trim()).filter(Boolean))} /></label>;
    if (field.type === "array" || field.type === "object") return <details key={key}><summary>{<EditorMessage text={title} />}{" "}<EditorMessage text={"· advanced references"} /></summary><p className={s.mutedHint}>{<EditorMessage text={field.description} />}{" "}<EditorMessage text={"Supply the model's structured JSON format."} /></p><textarea required={required} aria-label={uiT("{p0} JSON", {p0: String(title)})} rows={4} disabled={disabled} defaultValue={value === undefined ? "" : JSON.stringify(value, null, 2)} onChange={event => { try { const next = event.target.value.trim() ? JSON.parse(event.target.value) : undefined; onChange(key, next); event.target.setCustomValidity(""); } catch { onChange(key, undefined); event.target.setCustomValidity("Enter valid JSON for this model field."); } }} /></details>;
    return <label key={key} className={s.field}><span>{<EditorMessage text={title} />}{field.type === "media" ? uiT(" · public URL or V4V file ID") : ""}</span><input required={required} aria-label={uiT(title)} value={typeof value === "string" ? value : ""} maxLength={field.maxLength || 30000} disabled={disabled} onChange={event => onChange(key, event.target.value || undefined)} /></label>;
  })}</>;
}
