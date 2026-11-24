"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useState } from "react";
import { LIBRARY_RECIPES, REVIEWED_SOURCES, searchReviewedReferences, libraryRecipe } from "../core/reviewed-libraries.js";
import { editorialSettingsSchema } from "../core/editorial-scenes.js";
import { PAINTED_EMOTIONS } from "../core/library-scene-props.js";
import { z } from "zod";
import { planLibraryScene } from "../core/library-scene-plan.js";
import { newId, timelineDuration, type Timeline, type EditorMedia } from "../core/schema.js";
import type { EditorOperation } from "../core/operations.js";
import { useEditorHost } from "./host.js";
import c from "./creative.module.css";
import s from "./editor.module.css";

export type CreativeAgentChoice = { kind: "recipe" | "reference"; id: string; name: string };
export function LibraryPanel({timeline,media,time,onApply,onAgent}:{timeline:Timeline;media:EditorMedia[];time:number;onApply:(operations:EditorOperation[])=>boolean;onAgent:(choice:CreativeAgentChoice)=>Promise<string|undefined>}) {
  const uiT = useEditorTranslator();

  const host=useEditorHost(),[query,setQuery]=useState(""),[source,setSource]=useState("all"),[choice,setChoice]=useState<string|null>(null),[draft,setDraft]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const words=query.toLocaleLowerCase().split(/\s+/).filter(Boolean),recipes=LIBRARY_RECIPES.filter(recipe=>(source==="all"||recipe.sourceId===source)&&words.every(word=>`${recipe.name} ${recipe.nameUk} ${recipe.description}`.toLocaleLowerCase().includes(word)));
  const references=searchReviewedReferences(query,0,30);
  const agent=async(item:CreativeAgentChoice)=>{setError("");setBusy(true);try{const text=await onAgent(item)||"";setDraft(text);if(text)setChoice(null);}catch(cause){setError(cause instanceof Error?cause.message:"Could not prepare the assistant request.");}finally{setBusy(false);}};
  if(choice)return <LibraryComposer key={choice} recipeId={choice} timeline={timeline} media={media} time={time} onApply={operations=>{const ok=onApply(operations);if(ok)setChoice(null);return ok;}} onCancel={()=>setChoice(null)} onAgent={()=>void agent({kind:"recipe",id:choice,name:libraryRecipe(choice)!.name})} busy={busy} error={error} />;
  return <>
    <p className={s.panelIntro}><EditorMessage text={"Build with collage, painted characters, continuous camera movement, motion graphics and your own media."} /></p>
    <label className={s.field}><span><EditorMessage text={"Find a composition"} /></span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={uiT("Collage, camera, paint, launch…")} /></label>
    <label className={s.field}><span><EditorMessage text={"Collection"} /></span><select value={source} onChange={event=>setSource(event.target.value)}><option value="all">{uiT("All collections")}</option><option value="kit-editorial">{uiT("Product, app and lesson")}</option>{REVIEWED_SOURCES.map(item=><option key={item.id} value={item.id}>{item.repository.split('/').at(-1)}{item.integration==="independent"?uiT(" · original equivalents"):""}</option>)}</select></label>
    <p className={s.mutedHint}>{recipes.length}{" "}<EditorMessage text={"ready-to-use compositions. Add your content or plan a treatment with an assistant."} /></p>
    <div className={c.styles}>{recipes.map(recipe=><article className={c.libraryCard} key={recipe.id}>
      <button className={c.style} onClick={()=>setChoice(recipe.id)}>{recipe.renderer === "editorial" ? null : <img className={c.stylePreview} src={host.creativeAssetUrl(`reviewed/recipes/${recipe.id}/poster.png`)} alt={uiT(recipe.name)} loading="lazy" />}<span>{<EditorMessage text={recipe.name} />}</span>{"requiredAspect" in recipe && <small>{uiT("16:9 only")}</small>}<small>{recipe.minMedia?uiT("{p0}–{p1} of your images/videos", {p0: String(recipe.minMedia), p1: String(recipe.maxMedia)}):uiT("Your text or media")}</small></button>
      <div className={c.libraryActions}><button className={s.secondaryButton} onClick={()=>setChoice(recipe.id)}><EditorMessage text={"Use composition"} /></button><button className={s.secondaryButton} disabled={busy} onClick={()=>void agent({kind:"recipe",id:recipe.id,name:recipe.name})}><EditorMessage text={"Plan with AI"} /></button></div>
    </article>)}</div>
    <details className={c.section}><summary><EditorMessage text={"Explore"} />{" "}{references.total}{" "}<EditorMessage text={"reference examples"} /></summary><p className={s.mutedHint}><EditorMessage text={"These are references for an assistant to recreate with supported elements. They are separate from the ready-to-use compositions above."} /></p>
      <div className={c.sceneList}>{references.items.map(item=><button disabled={busy} key={item.id} className={c.scene} onClick={()=>void agent({kind:"reference",id:item.id,name:item.name})}><strong>{uiT(item.name)}</strong><span>{item.description||"Plan an original composition from this visual direction."}</span><span aria-hidden="true">→</span></button>)}</div>
      {references.total>references.items.length?<p className={s.mutedHint}><EditorMessage text={"Showing"} />{" "}{references.items.length}<EditorMessage text={". Refine the search to find another example."} /></p>:null}
    </details>
    {draft?<section className={c.section}><h3><EditorMessage text={"Continue with your assistant"} /></h3><p className={s.mutedHint}><EditorMessage text={"Connect your assistant to this Kit, then paste this prepared request. Your film stays editable."} /></p><textarea className={c.agentDraft} aria-label={uiT("Prepared assistant request")} value={draft} onChange={event=>setDraft(event.target.value)} rows={8} /><div className={c.libraryActions}><button className={s.secondaryButton} onClick={()=>{void navigator.clipboard.writeText(draft).catch(()=>setError("Select and copy the prepared request."));}}><EditorMessage text={"Copy request"} /></button><a href={host.agentUrl} target="_blank" rel="noopener noreferrer"><EditorMessage text={"Assistant setup"} /></a></div></section>:null}
    {error?<p role="alert">{<EditorMessage text={error} />}</p>:null}
  </>;
}
function LibraryComposer({recipeId,timeline,media,time,onApply,onCancel,onAgent,busy,error}:{recipeId:string;timeline:Timeline;media:EditorMedia[];time:number;onApply:(operations:EditorOperation[])=>boolean;onCancel:()=>void;onAgent:()=>void;busy:boolean;error:string}) {
  const uiT = useEditorTranslator();

  const recipe=libraryRecipe(recipeId)!,end=timelineDuration(timeline),[title,setTitle]=useState(""),[subtitle,setSubtitle]=useState(""),[items,setItems]=useState(""),[assets,setAssets]=useState<string[]>([]),[emotion,setEmotion]=useState<typeof PAINTED_EMOTIONS[number]>("happy"),[tempo,setTempo]=useState("108"),[duration,setDuration]=useState(String(end>time?Math.min(4,end-time):4)),[start,setStart]=useState(String(time)),[settings,setSettings]=useState(""),[voice,setVoice]=useState(""),[transparent,setTransparent]=useState(recipe.id === "lesson-icons"),[placement,setPlacement]=useState<"full"|"upper-right"|"lower-left"|"lower-third">(end && recipe.renderer !== "editorial" ? "upper-right" : "full"),[values,setValues]=useState(""),[source,setSource]=useState(""),[issue,setIssue]=useState("");
  const [warnings, setWarnings] = useState<ReturnType<typeof planLibraryScene>["warnings"]>([]);
  const apply=()=>{try{setIssue("");const plan=planLibraryScene(timeline,{id:newId(),start:Number(start),duration:Number(duration),placement,voiceClipId:voice || undefined,props:{recipeId:recipe.id,title,subtitle,items:items.split('\n').map(item=>item.trim()).filter(Boolean),assetIds:assets,transparent,emotion,tempo:Number(tempo),...(settings.trim() && recipe.renderer === "editorial" ? { editorial: editorialSettingsSchema.parse(JSON.parse(settings)) } : {}),...(recipe.id==="data-story"?{values:values.split(',').map(value=>Number(value.trim())),source}: {})}},media);if(plan.warnings.length && !warnings.length){setWarnings(plan.warnings);return;}onApply(plan.operations);}catch(cause){setIssue(cause instanceof z.ZodError ? cause.issues[0]?.message ?? "Could not add this composition." : cause instanceof Error ? cause.message : "Could not add this composition.");}};
  return <form className={c.composer} aria-label={uiT("Create library composition")} onChange={() => { setWarnings([]); setIssue(""); }} onSubmit={event=>{event.preventDefault();apply();}}>
    <h3>{uiT(recipe.name)}</h3>{"requiredAspect" in recipe && <p>{uiT("16:9 only")}</p>}<p className={s.mutedHint}>{<EditorMessage text={recipe.description} />}</p>
    <label className={s.field}><span><EditorMessage text={"Your headline"} /></span><input value={title} maxLength={160} onChange={event=>setTitle(event.target.value)} placeholder={uiT("Write your own headline")} /></label>
    <label className={s.field}><span><EditorMessage text={"Supporting text"} /></span><textarea value={subtitle} maxLength={600} rows={2} onChange={event=>setSubtitle(event.target.value)} /></label>
    <label className={s.field}><span><EditorMessage text={"Beats or lines, one per row"} /></span><textarea value={items} maxLength={2400} rows={3} onChange={event=>setItems(event.target.value)} /></label>
    <fieldset className={c.libraryMedia}><legend><EditorMessage text={"Your images and videos ("} />{assets.length}/{recipe.maxMedia})</legend><p className={s.mutedHint}>{recipe.minMedia?uiT("Choose at least {p0} files.", {p0: String(recipe.minMedia)}):uiT("Media is optional for this composition.")}</p>{media.filter(file=>file.kind!=="audio").map(file=><label key={file.id}><input type="checkbox" checked={assets.includes(file.id)} disabled={!assets.includes(file.id)&&assets.length>=recipe.maxMedia} onChange={event=>setAssets(current=>event.target.checked?[...current,file.id]:current.filter(id=>id!==file.id))} />{file.name}</label>)}{!media.some(file=>file.kind!=="audio")?<p className={s.mutedHint}><EditorMessage text={"Import your files in Media first."} /></p>:null}</fieldset>
    {["character","dialogue","beat"].includes(recipe.renderer)?<label className={s.field}><span><EditorMessage text={"Expression"} /></span><select value={emotion} onChange={event=>setEmotion(event.target.value as typeof emotion)}>{PAINTED_EMOTIONS.map(value=><option key={value} value={value}>{value}</option>)}</select></label>:null}
    {["character","dialogue","beat","score","captions"].includes(recipe.renderer)?<label className={s.field}><span><EditorMessage text={"Visual tempo, BPM"} /></span><input type="number" min={40} max={240} value={tempo} onChange={event=>setTempo(event.target.value)} /><small><EditorMessage text={"This controls the animation. Speech-aligned subtitles need actual word timings."} /></small></label>:null}
    {recipe.id==="data-story"?<><label className={s.field}><span><EditorMessage text={"Verified values, comma separated"} /></span><input required value={values} onChange={event=>setValues(event.target.value)} /></label><label className={s.field}><span><EditorMessage text={"Source for the values"} /></span><input required value={source} maxLength={240} onChange={event=>setSource(event.target.value)} /></label></>:null}
    {recipe.renderer === "editorial" ? <details className={c.section}>
      <summary>{uiT("Composition settings")}</summary>
      <label className={s.field}><span>{uiT("Transparent backdrop")}</span><input type="checkbox" checked={transparent} onChange={event => setTransparent(event.target.checked)} /></label>
      <label className={s.field}><span>{uiT("Editorial settings (JSON)")}</span><textarea rows={4} value={settings} onChange={event => setSettings(event.target.value)} placeholder='{"words":{"stagger":0.1}}' /></label>
      <label className={s.field}><span>{uiT("Narration for word cues")}</span><select value={voice} onChange={event => setVoice(event.target.value)}><option value="">{uiT("Use seconds")}</option>{timeline.clips.filter(clip => clip.wordTimings.length > 0 && ["audio", "video"].includes(clip.kind)).map(clip => <option key={clip.id} value={clip.id}>{clip.name}</option>)}</select></label>
    </details> : null}
    <label className={s.field}><span><EditorMessage text={"Placement"} /></span><select value={placement} onChange={event=>setPlacement(event.target.value as typeof placement)}><option value="full">{uiT("Full scene")}</option><option value="upper-right">{uiT("Upper-right overlay")}</option><option value="lower-left">{uiT("Lower-left overlay")}</option><option value="lower-third">{uiT("Lower third")}</option></select></label>
    <div className={c.marginFields}><label className={s.field}><span><EditorMessage text={"Start, seconds"} /></span><input type="number" min={0} step="any" value={start} onChange={event=>setStart(event.target.value)} /></label><label className={s.field}><span><EditorMessage text={"Duration, seconds"} /></span><input type="number" min={.1} max={600} step="any" value={duration} onChange={event=>setDuration(event.target.value)} /></label></div>
    <p className={s.mutedHint}><EditorMessage text={"Existing clips and their audio stay in place. Preview the result before export."} /></p>
    {warnings.length > 0 && <ul role="alert">{warnings.map(warning => <li key={`${warning.code}-${warning.index}`}>{uiT(warning.message)} ({warning.index + 1})</li>)}</ul>}
    {issue||error?<p role="alert">{uiT(issue||error)}</p>:null}
    <div className={c.libraryActions}><button className={s.primaryButton} type="submit" disabled={assets.length<recipe.minMedia}><EditorMessage text={warnings.length ? "Add scene with crop warnings" : "Add to film"} /></button><button className={s.secondaryButton} type="button" disabled={busy} onClick={onAgent}><EditorMessage text={"Plan with AI"} /></button><button className={s.secondaryButton} type="button" onClick={onCancel}><EditorMessage text={"Back"} /></button></div>
  </form>;
}
