"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { techniqueExampleTimeline } from "../core/technique-example.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { LibraryPanel, type CreativeAgentChoice } from "./LibraryPanel.js";
import { CREATIVE_STYLES, profileCreativeStyle, type CreativeStyle } from "../core/library.js";
import { styleProfileSchema, type StyleProfile } from "../core/style-profile.js";
import { applyEditorOperations } from "../core/operations.js";
import { clipSchema, emptyTimeline, newId, timelineDuration, timelineSchema, type EditorMedia, type Timeline } from "../core/schema.js";
import { ANIMATION_PROPERTIES, EASING_IDS, EFFECT_IDS, TRANSITION_IDS, type ClipEffect, type ClipAnimation } from "../core/creative-schema.js";
import { MOTION_BLOCK_DEFINITIONS } from "../core/motion-blocks.js";
import { EDITOR_FONT_CATALOG } from "../core/fonts.js";
import { createBrandFont, loadBrandFont, MAX_BRAND_FONT_BYTES } from "../core/brand-font.js";
import { clipAtTime } from "../core/animation.js";
import { checkTimeline } from "../core/check.js";
import { HTML_MOTION_PACKAGES } from "../core/html-motion.js";
import type { StyleColors } from "../core/product-style.js";
import { ProjectStylePreview } from "./ProjectStylePreview.js";
import { planStyleApplication } from "../core/style-pack.js";
import { SceneComposer, type SceneChoice } from "./SceneComposer.js";
import { EDITORIAL_RECIPES } from "../core/editorial-scenes.js";
import { EditorialSceneComposer } from "./EditorialSceneComposer.js";
import { ClipMaskControls } from "./ClipMaskControls.js";
import { CreativeGallery } from "./CreativeGallery.js";
import { useEditorHost } from "./host.js";
import { TextLayoutPanel, type TextGuideControls } from "./TextLayoutPanel.js";
import { drawEditorFrame, EditorResources } from "../renderer/render.js";
import s from "./editor.module.css";
import c from "./creative.module.css";

function StylePreview({ style, profiles }: { style: CreativeStyle; profiles?: StyleProfile[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true; const resources = new EditorResources([]);
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      observer.disconnect();
      const timeline = timelineSchema.parse({ ...emptyTimeline(), version: 2, width: 320, height: 180, ...(profiles ? { styleProfiles: profiles } : {}), clips: [clipSchema.parse({ id: "preview", trackId: "visual", kind: "motion", start: 0, duration: 3, motion: { blockId: "title", styleId: style.id, props: { title: style.name, subtitle: "Aa · Бб · 0123" } } })] });
      if (alive && ref.current) void drawEditorFrame(ref.current, timeline, 1.2, resources).catch(() => { if (alive && ref.current) ref.current.setAttribute("aria-label", "Preview unavailable"); });
    });
    if (ref.current) observer.observe(ref.current);
    return () => { alive = false; observer.disconnect(); resources.dispose(); };
  }, [style.id, profiles]);
  return <canvas ref={ref} width={320} height={180} className={c.stylePreview} aria-hidden="true" />;
}
const effectRanges: Record<typeof EFFECT_IDS[number], [number, number, number, number]> = { brightness: [0, 2, 0.05, 1], contrast: [0, 3, 0.05, 1], saturation: [0, 3, 0.05, 1], grayscale: [0, 1, 0.05, 0], sepia: [0, 1, 0.05, 0], hue: [-360, 360, 1, 0], blur: [0, 40, 1, 0], vignette: [0, 1, 0.05, 0], grain: [0, 1, 0.05, 0], pixelate: [1, 80, 1, 1], halftone: [0,1,.05,0], "paper-texture": [0,1,.05,0], "rgb-split": [0,40,1,0], bloom: [0,1,.05,0], "ink-outline": [0,1,.05,0] };
const labels = { x: "Horizontal position", y: "Vertical position", width: "Width", height: "Height", rotation: "Rotation", opacity: "Opacity", scale: "Scale" };
export function CreativePanel({ timeline, selectedIds, media, time, onTimeline, onSelect, onError, onAgent, ...guides }: TextGuideControls & { timeline: Timeline; selectedIds: string[]; media: EditorMedia[]; time: number; onTimeline: (timeline: Timeline) => unknown; onSelect: (id: string) => void; onError: (message: string) => void; onAgent: (choice: CreativeAgentChoice) => Promise<string|undefined> }) {
  const uiT = useEditorTranslator();

  const host = useEditorHost(), [previewStyle, setPreviewStyle] = useState<string | null>(null), dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (previewStyle) dialog.current?.showModal(); }, [previewStyle]);
  const [tab, setTab] = useState<"libraries" | "styles" | "scenes" | "effects" | "animate" | "transitions" | "check">("styles");
  const [colors, setColors] = useState<StyleColors>("style");
  const [scope, setScope] = useState<"project" | "selection">("project"), [query, setQuery] = useState("");
  const [category, setCategory] = useState("all"), [property, setProperty] = useState<typeof ANIMATION_PROPERTIES[number]>("opacity");
  const [sceneChoice, setSceneChoice] = useState<SceneChoice | { recipe: typeof EDITORIAL_RECIPES[number] } | null>(null), [sceneStyle, setSceneStyle] = useState<string>();
  const [feedback, setFeedback] = useState("");
  const clip = selectedIds.length === 1 ? timeline.clips.find(c => c.id === selectedIds[0]) : undefined;
  const locked = clip && timeline.tracks.find(t => t.id === clip.trackId)?.locked, visual = clip && clip.kind !== "audio";
  const apply = (operations: unknown) => { try { const next = applyEditorOperations(timeline, operations); return onTimeline(next) === false ? undefined : next; } catch (error) { onError(error instanceof Error ? error.message : String(error)); return undefined; } };
  const showClip = (id: string, next: Timeline) => { const target = next.clips.find(item => item.id === id); if (target) { onSelect(id); guides.onSeek(target.start + Math.min(.8, target.duration / 2)); } };
  const styleOptions = useMemo(() => ({ colors, ...(scope === "selection" ? { clipIds: selectedIds } : {}) }), [colors, scope, selectedIds]);
  const plans = useMemo(() => new Map<string, ReturnType<typeof planStyleApplication>>(), [timeline, styleOptions]);
  const stylePlan = (id: string) => {
    const cached = plans.get(id);
    if (cached) return cached;
    const plan = planStyleApplication(timeline, id, styleOptions);
    plans.set(id, plan);
    return plan;
  };
  const applyStyle = (id: string) => {
    const plan = stylePlan(id), next = apply([{ type: "apply_style", styleId: id, ...styleOptions }]); if (!next) return;
    const visible = plan.visibleChanges[0]?.clipId;
    if (visible) showClip(visible, next);
    setFeedback(plan.visibleChanges.length || plan.transitions.length ? `${plan.style.name} applied: ${plan.visibleChanges.length} scenes or text clips, ${plan.transitions.length} transitions. Review the preview; Undo restores the previous look.` : scope === "project" ? `${plan.style.name} selected for new scenes. Add your content in Scenes. Existing photos and videos keep their appearance.` : "No visual changes. The selected clips may already use this style or have a locked appearance.");
    setPreviewStyle(null);
  };
  const startScene = (styleId?: string) => { setSceneStyle(styleId); setSceneChoice({ blockId: "title", name: "Opening title" }); setPreviewStyle(null); setTab("scenes"); };
  const addSceneOperations = (id: string, operations: unknown) => {
    const next = apply(operations);
    if (!next) return;
    showClip(id, next);
    setSceneChoice(null);
    setFeedback(`${next.clips.find(scene => scene.id === id)?.name} added. Edit Scene content in the inspector; press Play to review the motion.`);
  };
  const addScene = (scene: ReturnType<typeof clipSchema.parse>) => addSceneOperations(scene.id, [{ type: "add_clip", clip: scene }]);
  const animation = clip?.animations?.find(a => a.property === property), localTime = clip ? Math.max(0, Math.min(clip.duration, time - clip.start)) : 0;
  const updateAnimation = (next: ClipAnimation | undefined) => { if (!clip) return; apply([{ type: "set_animations", clipId: clip.id, animations: [...(clip.animations || []).filter(a => a.property !== property), ...(next ? [next] : [])] }]); };
  const setKey = () => {
    if (!clip) return;
    const keyTime = Math.round((localTime + (animation?.timeOffset || 0)) * timeline.fps) / timeline.fps;
    const value = clipAtTime(clip, localTime)[property];
    updateAnimation({ ...animation, property, keyframes: [...(animation?.keyframes || []).filter(k => Math.abs(k.time - keyTime) > 0.001), { time: keyTime, value, easing: "ease-in-out" as const }].sort((a, b) => a.time - b.time) });
  };
  const nextClip = clip && timeline.clips.find(candidate => candidate.trackId === clip.trackId && candidate.id !== clip.id && Math.abs(candidate.start - clip.start - clip.duration) < 0.001);
  const transition = clip && timeline.transitions?.find(t => t.fromClipId === clip.id);
  const report = tab === "check" ? checkTimeline(timeline, media.map(m => m.id)) : undefined;
  return <div className={c.panel}>
    <div className={s.panelHeading}><h2><EditorMessage text={"Design your film"} /></h2></div>
    {feedback ? <p role="status" className={c.feedback}>{feedback}</p> : null}
    <div className={c.tabs} role="tablist" aria-label={uiT("Creative tools")}>{(["libraries", "styles", "scenes", "effects", "animate", "transitions", "check"] as const).map(item => <button key={item} role="tab" aria-selected={tab === item} className={tab === item ? c.active : ""} onClick={() => setTab(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
    {tab === "libraries" ? <LibraryPanel timeline={timeline} media={media} time={time} onAgent={onAgent} onApply={operations=>{const next=apply(operations);if(!next)return false;const added=operations.find(operation=>operation.type==="add_clip");if(added?.type==="add_clip")showClip(added.clip.id,next);return true;}} /> : null}
    {tab === "styles" ? <>
      <label className={s.field}><span><EditorMessage text={"Apply to"} /></span><select value={scope} onChange={e => setScope(e.target.value as typeof scope)}><option value="project">{uiT("Entire project")}</option><option value="selection" disabled={!selectedIds.length}>{uiT("Selected clips (")}{selectedIds.length})</option></select></label>
      <p className={s.mutedHint}><EditorMessage text={"Styles format editable scenes and text. Add your content in Scenes; photos and videos keep their appearance."} /></p>
      <div className={c.styleActions}><button className={s.primaryButton} onClick={() => startScene()}><EditorMessage text={"Create your scene"} /></button>
      <button className={s.secondaryButton} onClick={() => setPreviewStyle("technique:dolly-in")}><EditorMessage text={"Learn: 150 techniques"} /></button></div>
      <label className={s.field}><span><EditorMessage text={"Find a style"} /></span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={uiT("Product, paper, cinematic…")} /></label>
      <div className={c.filters}>{["all", "motion", "product", "era"].map(item => <button key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</div>
      <div className={c.styles}>{CREATIVE_STYLES.filter(style => (category === "all" || style.category === category) && `${style.name} ${style.nameUk} ${style.descriptionUk} ${style.description}`.toLowerCase().includes(query.toLowerCase())).map(style => <button key={style.id} className={c.style} aria-label={uiT("Review {p0}", {p0: String(style.name)})} aria-pressed={timeline.style?.id === style.id} disabled={scope === "selection" && !selectedIds.length} title={uiT(style.description)} onClick={() => setPreviewStyle(style.id)}><StylePreview style={style} /><span>{<EditorMessage text={style.name} />}</span><small>{<EditorMessage text={style.category} />}</small></button>)}</div>
      {previewStyle ? <dialog ref={dialog} className={c.galleryDialog} aria-label={previewStyle.startsWith("technique:") ? uiT("Technique preview and application plan") : uiT("Style preview and application plan")} onCancel={() => setPreviewStyle(null)} onClose={() => setPreviewStyle(null)}><CreativeGallery initialId={previewStyle.startsWith("technique:") ? undefined : previewStyle} initialTechniqueId={previewStyle.startsWith("technique:") ? previewStyle.slice(10) : undefined} onAddStudy={techniqueId => {
        const track = timeline.tracks.find(track => track.kind === "visual" && !track.locked && !track.hidden); if (!track) { onError("Choose an unlocked visible visual layer."); return; }
        const id = newId(), study = techniqueExampleTimeline(techniqueId).clips[0];
        const next = apply([{ type: "add_clip", clip: { ...study, id, trackId: track.id, start: timelineDuration(timeline) } }]); if (next) { showClip(id, next); setFeedback("Learning example added. This illustrates a technique; replace it with your own scene for a finished film."); setPreviewStyle(null); }
      }} onUseForShot={clip?.kind === "shot" && clip.shot && ["planned", "failed"].includes(clip.shot.status) && !locked ? techniqueId => { apply([{ type: "update_clip", clipId: clip.id, changes: { shot: { ...clip.shot!, techniqueId } } }]); setPreviewStyle(null); } : undefined} assetUrl={host.creativeAssetUrl} onClose={() => setPreviewStyle(null)} projectPreview={id => <><label className={s.field}><span>{uiT("Colours")}</span><select value={colors} onChange={e => setColors(e.target.value as StyleColors)}><option value="style">{uiT("Use style colours")}</option><option value="brand">{uiT("Keep brand colours")}</option></select></label><ProjectStylePreview timeline={stylePlan(id).timeline} media={media} /></>} applySummary={id => { const plan = stylePlan(id); return plan.warnings[0]?.message || `${plan.visibleChanges.length} visible changes · ${plan.transitions.length} transitions · ${plan.preservedClipIds.length} locked`; }} onApply={applyStyle} onCreateScene={startScene} applyLabel={id => scope === "project" && !stylePlan(id).changedClipIds.length && !stylePlan(id).transitions.length ? "Вибрати для нових сцен" : "Застосувати оформлення"} /></dialog> : null}
      <details className={c.section}><summary><EditorMessage text={"Your style profiles"} /></summary><p className={s.mutedHint}><EditorMessage text={"Import a reviewed profile, then apply it to your film or selection. Your text, sources and timing stay editable."} /></p>
        <label className={s.field}><span><EditorMessage text={"Import style profile"} /></span><input type="file" accept="application/json,.json" onChange={async event => {
          const input = event.currentTarget, file = input.files?.[0]; input.value = ""; if (!file) return;
          try { if (file.size > 1048576) throw new Error("Style profiles must be under one MiB."); const profile = styleProfileSchema.parse(JSON.parse(await file.text())); apply([{ type: "add_style_profile", profile }]); }
          catch (error) { onError(error instanceof Error ? error.message : String(error)); }
        }} /></label>
        {(timeline.styleProfiles || []).map(profile => {
          const plan = planStyleApplication(timeline, profile.id, scope === "selection" ? { clipIds: selectedIds } : {});
          return <div key={profile.id} className={c.section}><StylePreview style={profileCreativeStyle(profile)} profiles={timeline.styleProfiles} /><strong>{profile.name}</strong><p className={s.mutedHint}>{profile.rules.layout}</p><p className={s.mutedHint}>{plan.changedClipIds.length}{" "}<EditorMessage text={"clips and"} />{" "}{plan.transitions.length}{" "}<EditorMessage text={"transitions will change;"} />{" "}{plan.preservedClipIds.length}{" "}<EditorMessage text={"locked clips keep their treatment."} /></p><button className={s.secondaryButton} disabled={scope === "selection" && !selectedIds.length} onClick={() => apply([{ type: "apply_style", styleId: profile.id, ...styleOptions }])}><EditorMessage text={"Apply profile"} />{" "}{profile.name}</button><button className={s.secondaryButton} onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(profile, null, 2) + "\n"], { type: "application/json" })), link = document.createElement("a"); link.href = url; link.download = `${profile.id}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}><EditorMessage text={"Download profile"} />{" "}{profile.name}</button></div>;
        })}
      </details>
      <details className={c.section}><summary><EditorMessage text={"Brand colors & font"} /></summary><p className={s.mutedHint}><EditorMessage text={"Brand settings take precedence over a style’s palette."} /></p>
        {(["background", "foreground", "accent"] as const).map(key => <label key={key} className={s.field}><span>{key[0].toUpperCase() + key.slice(1)}</span><input type="color" value={timeline.brand?.[key] || (key === "background" ? timeline.background : key === "foreground" ? "#ffffff" : "#6c3bed")} onChange={e => apply([{ type: "set_brand", brand: { ...timeline.brand, [key]: e.target.value } }])} /></label>)}
        <label className={s.field}><span><EditorMessage text={"Font"} /></span><select value={timeline.brand?.customFont ? "custom" : timeline.brand?.font || ""} onChange={e => { if (e.target.value !== "custom") apply([{ type: "set_brand", brand: { ...timeline.brand, customFont: undefined, font: e.target.value || undefined } }]); }}><option value="">{uiT("Style font")}</option>{timeline.brand?.customFont ? <option value="custom">{timeline.brand.customFont.family}{uiT("· imported")}</option> : null}{EDITOR_FONT_CATALOG.map(font => <option key={font.id} value={font.id}>{<EditorMessage text={font.label} />}</option>)}</select></label>
        <label className={s.field}><span><EditorMessage text={"Import brand font"} /></span><input type="file" accept=".woff2,.woff,.ttf,.otf" onChange={async event => {
          const input = event.currentTarget, file = input.files?.[0]; input.value = ""; if (!file) return;
          try {
            if (file.size > MAX_BRAND_FONT_BYTES) throw new Error("Choose a font under 2 MiB.");
            const customFont = await createBrandFont(new Uint8Array(await file.arrayBuffer()), { family: file.name.replace(/\.[^.]+$/, ""), source: "User-supplied font" });
            await loadBrandFont(customFont);
            apply([{ type: "set_brand", brand: { ...timeline.brand, customFont } }]);
          } catch (error) { onError(error instanceof Error ? error.message : String(error)); }
        }} /></label><p className={s.mutedHint}><EditorMessage text={"Use a font you can include in your film. The font is saved with the project and portable ZIP."} /></p>
      </details>
    </> : null}
    {tab === "scenes" ? <>
      {sceneChoice && "recipe" in sceneChoice
        ? <EditorialSceneComposer key={sceneChoice.recipe.id} recipe={sceneChoice.recipe} timeline={timeline} media={media} onAdd={addSceneOperations} onCancel={() => setSceneChoice(null)} />
        : sceneChoice ? <SceneComposer key={`${sceneChoice.htmlPackageId || sceneChoice.blockId}:${sceneStyle || "project"}`} choice={sceneChoice} timeline={timeline} media={media} styleId={sceneStyle} styleColors={sceneStyle ? colors : undefined} onAdd={addScene} onCancel={() => setSceneChoice(null)} /> : <>
        <p className={s.panelIntro}><EditorMessage text={"Choose a layout, write your content, then add it to your film."} /></p>
        <div className={c.sceneList}>{MOTION_BLOCK_DEFINITIONS.filter(block => block.id !== "technique" && block.id !== "library").map(block => <button key={block.id} className={c.scene} onClick={() => setSceneChoice({ blockId: block.id, name: block.name })}><strong>{block.name}</strong><span>{<EditorMessage text={block.description} />}</span><span aria-hidden="true">→</span></button>)}</div>
        <p className={s.panelIntro}><EditorMessage text={"Product and editorial scenes"} /></p>
        <div className={c.sceneList}>{EDITORIAL_RECIPES.map(recipe => <button key={recipe.id} className={c.scene} onClick={() => setSceneChoice({ recipe })}>
          <strong>{uiT(recipe.name)}</strong><span>{uiT(recipe.description)}</span><span aria-hidden="true">→</span>
        </button>)}</div>
        <p className={s.panelIntro}><EditorMessage text={"More animated layouts"} /></p>
        <div className={c.sceneList}>{HTML_MOTION_PACKAGES.map(pack => <button key={pack.id} className={c.scene} onClick={() => setSceneChoice({ blockId: pack.blockId, name: pack.name, htmlPackageId: pack.id })}><strong>{pack.name}</strong><span>{<EditorMessage text={pack.description} />}</span><span aria-hidden="true">→</span></button>)}</div>
      </>}
    </> : null}
    {["effects", "animate", "transitions"].includes(tab) && (!visual || locked) ? <p className={s.panelMessage}>{locked ? uiT("Unlock this layer to edit its visual treatment.") : uiT("Select one visual or text clip on the timeline.")}</p> : null}
    {tab === "effects" && visual && !locked ? <><p className={s.panelIntro}>{clip.name}</p><ClipMaskControls clip={clip} apply={apply} />{EFFECT_IDS.map(id => {
      const effect = clip.effects?.find(e => e.id === id), [min, max, step, initial] = effectRanges[id];
      const set = (changes: Partial<ClipEffect>) => apply([{ type: "set_effects", clipId: clip.id, effects: [...(clip.effects || []).filter(e => e.id !== id), { id, enabled: true, amount: initial, ...effect, ...changes }] }]);
      return <div className={c.effect} key={id}><label><input type="checkbox" checked={Boolean(effect?.enabled)} onChange={e => set({ enabled: e.target.checked })} />{id[0].toUpperCase() + id.slice(1)}</label><output>{effect?.amount ?? initial}</output><input aria-label={uiT("{p0} amount", {p0: String(id)})} type="range" min={min} max={max} step={step} value={effect?.amount ?? initial} disabled={!effect?.enabled} onChange={e => set({ amount: Number(e.target.value) })} /></div>;
    })}<button className={s.secondaryButton} onClick={() => apply([{ type: "set_effects", clipId: clip.id, effects: [] }])}><EditorMessage text={"Clear effects"} /></button></> : null}
    {tab === "animate" && visual && !locked ? <>
      <label className={s.field}><span><EditorMessage text={"Animate"} /></span><select value={property} onChange={e => setProperty(e.target.value as typeof property)}>{ANIMATION_PROPERTIES.map(p => <option key={p} value={p}>{labels[p]}</option>)}</select></label>
      <p className={s.mutedHint}><EditorMessage text={"Move the playhead, add a keyframe, then change its value. Times are in"} />{" "}{animation?.timeOffset ? uiT("source seconds (clip offset {p0}s)", {p0: String(animation.timeOffset.toFixed(2))}) : uiT("seconds within the clip")}.</p>
      <button className={s.primaryButton} onClick={setKey}><EditorMessage text={"Add keyframe at"} />{" "}{(localTime + (animation?.timeOffset || 0)).toFixed(2)}s</button>
      <div className={c.keys}>{animation?.keyframes.map((key, index) => <div className={c.keyframe} key={`${clip.id}-${property}-${index}-${key.time}-${key.value}-${key.easing}`}>
        <label><EditorMessage text={"Time"} /><input aria-label={uiT("Keyframe {p0} time", {p0: String(index + 1)})} type="number" min={0} max={animation.sourceDuration || clip.duration} step={1 / timeline.fps} defaultValue={key.time} onBlur={e => updateAnimation({ ...animation, keyframes: animation.keyframes.map((k, i) => i === index ? { ...k, time: Number(e.target.value) } : k).sort((a, b) => a.time - b.time) })} /></label>
        <label><EditorMessage text={"Value"} /><input aria-label={uiT("Keyframe {p0} value", {p0: String(index + 1)})} type="number" step="0.01" defaultValue={key.value} onBlur={e => updateAnimation({ ...animation, keyframes: animation.keyframes.map((k, i) => i === index ? { ...k, value: Number(e.target.value) } : k) })} /></label>
        <select aria-label={uiT("Keyframe {p0} easing", {p0: String(index + 1)})} value={key.easing} onChange={e => updateAnimation({ ...animation, keyframes: animation.keyframes.map((k, i) => i === index ? { ...k, easing: e.target.value as typeof key.easing } : k) })}>{EASING_IDS.map(ease => <option key={ease} value={ease}>{ease}</option>)}</select>
        <button aria-label={uiT("Remove keyframe {p0}", {p0: String(index + 1)})} onClick={() => updateAnimation(animation.keyframes.length > 1 ? { ...animation, keyframes: animation.keyframes.filter((_, i) => i !== index) } : undefined)}>×</button>
      </div>)}</div>
      {animation ? <button className={s.secondaryButton} onClick={() => updateAnimation(undefined)}><EditorMessage text={"Remove this animation"} /></button> : <p className={s.mutedHint}><EditorMessage text={"Two or more keyframes create motion between values."} /></p>}
    </> : null}
    {tab === "transitions" && visual && !locked ? <>
      <p className={s.panelIntro}>{nextClip ? `${clip.name} → ${nextClip.name}` : uiT("Place another visual clip immediately after this one, on the same layer.")}</p>
      {nextClip ? <><label className={s.field}><span><EditorMessage text={"Transition to next clip"} /></span><select value={transition?.kind || "none"} onChange={e => e.target.value === "none" ? transition && apply([{ type: "remove_transition", transitionId: transition.id }]) : apply([{ type: "set_transition", transition: { id: transition?.id || newId(), fromClipId: clip.id, toClipId: nextClip.id, kind: e.target.value, duration: transition?.duration || Math.min(0.5, clip.duration, nextClip.duration) } }])}><option value="none">{uiT("Cut (no transition)")}</option>{TRANSITION_IDS.map(id => <option key={id} value={id}>{id.replaceAll("-", " ")}</option>)}</select></label>{transition ? <label className={s.field}><span><EditorMessage text={"Duration, seconds"} /></span><input key={transition.duration} type="number" min="0.04" max={Math.min(3, clip.duration * 2, nextClip.duration * 2)} step="0.05" defaultValue={transition.duration} onBlur={e => apply([{ type: "set_transition", transition: { ...transition, duration: Number(e.target.value) } }])} /></label> : null}<p className={s.mutedHint}><EditorMessage text={"Held frame handles preserve clip positions and the film’s duration."} /></p></> : null}
    </> : null}
    {tab === "check" && report ? <><p className={c.checkState}>{report.ok ? uiT("Ready for a render review") : uiT("Resolve these issues before rendering")}</p><p className={s.mutedHint}>{report.duration.toFixed(1)}{" "}<EditorMessage text={"seconds ·"} />{" "}{report.frameCount}{" "}<EditorMessage text={"frames. Review the actual motion and sound after export."} /></p>{report.issues.length ? <ul className={c.issues}>{report.issues.map((issue, i) => <li key={i}><strong>{issue.severity}</strong><span>{issue.message}</span>{issue.clipId ? <button onClick={() => onSelect(issue.clipId!)}><EditorMessage text={"Select clip"} /></button> : null}</li>)}</ul> : <p className={s.mutedHint}><EditorMessage text={"No structural issues found."} /></p>}</> : null}
    {tab === "check" ? <TextLayoutPanel {...guides} timeline={timeline} selectedId={clip?.id} onTimeline={onTimeline} onSelect={onSelect} onError={onError} /> : null}
  </div>;
}
