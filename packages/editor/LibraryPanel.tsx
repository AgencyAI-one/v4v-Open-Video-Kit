"use client";
import { useState } from "react";
import { LIBRARY_RECIPES, REVIEWED_SOURCES, searchReviewedReferences, libraryRecipe } from "../core/reviewed-libraries.js";
import { PAINTED_EMOTIONS } from "../core/library-scene-props.js";
import { planLibraryScene } from "../core/library-scene-plan.js";
import { newId, timelineDuration, type Timeline, type EditorMedia } from "../core/schema.js";
import type { EditorOperation } from "../core/operations.js";
import { useEditorHost } from "./host.js";
import c from "./creative.module.css";
import s from "./editor.module.css";

export type CreativeAgentChoice = { kind: "recipe" | "reference"; id: string; name: string };
export function LibraryPanel({timeline,media,time,onApply,onAgent}:{timeline:Timeline;media:EditorMedia[];time:number;onApply:(operations:EditorOperation[])=>boolean;onAgent:(choice:CreativeAgentChoice)=>Promise<string|undefined>}) {
  const host=useEditorHost(),[query,setQuery]=useState(""),[source,setSource]=useState("all"),[choice,setChoice]=useState<string|null>(null),[draft,setDraft]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const words=query.toLocaleLowerCase().split(/\s+/).filter(Boolean),recipes=LIBRARY_RECIPES.filter(recipe=>(source==="all"||recipe.sourceId===source)&&words.every(word=>`${recipe.name} ${recipe.nameUk} ${recipe.description}`.toLocaleLowerCase().includes(word)));
  const references=searchReviewedReferences(query,0,30);
  const agent=async(item:CreativeAgentChoice)=>{setError("");setBusy(true);try{const text=await onAgent(item)||"";setDraft(text);if(text)setChoice(null);}catch(cause){setError(cause instanceof Error?cause.message:"Could not prepare the assistant request.");}finally{setBusy(false);}};
  if(choice)return <LibraryComposer key={choice} recipeId={choice} timeline={timeline} media={media} time={time} onApply={operations=>{const ok=onApply(operations);if(ok)setChoice(null);return ok;}} onCancel={()=>setChoice(null)} onAgent={()=>void agent({kind:"recipe",id:choice,name:libraryRecipe(choice)!.name})} busy={busy} error={error} />;
  return <>
    <p className={s.panelIntro}>Build with collage, painted characters, continuous camera movement, motion graphics and your own media.</p>
    <label className={s.field}><span>Find a composition</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Collage, camera, paint, launch…" /></label>
    <label className={s.field}><span>Collection</span><select value={source} onChange={event=>setSource(event.target.value)}><option value="all">All collections</option>{REVIEWED_SOURCES.map(item=><option key={item.id} value={item.id}>{item.repository.split('/').at(-1)}{item.integration==="independent"?" · original equivalents":""}</option>)}</select></label>
    <p className={s.mutedHint}>{recipes.length} ready-to-use compositions. Add your content or plan a treatment with an assistant.</p>
    <div className={c.styles}>{recipes.map(recipe=><article className={c.libraryCard} key={recipe.id}>
      <button className={c.style} onClick={()=>setChoice(recipe.id)}><img className={c.stylePreview} src={host.creativeAssetUrl(`reviewed/recipes/${recipe.id}/poster.png`)} alt={recipe.name} loading="lazy" /><span>{recipe.name}</span><small>{recipe.minMedia?`${recipe.minMedia}–${recipe.maxMedia} of your images/videos`:"Your text or media"}</small></button>
      <div className={c.libraryActions}><button className={s.secondaryButton} onClick={()=>setChoice(recipe.id)}>Use composition</button><button className={s.secondaryButton} disabled={busy} onClick={()=>void agent({kind:"recipe",id:recipe.id,name:recipe.name})}>Plan with AI</button></div>
    </article>)}</div>
    <details className={c.section}><summary>Explore {references.total} reference examples</summary><p className={s.mutedHint}>These are references for an assistant to recreate with supported elements. They are separate from the ready-to-use compositions above.</p>
      <div className={c.sceneList}>{references.items.map(item=><button disabled={busy} key={item.id} className={c.scene} onClick={()=>void agent({kind:"reference",id:item.id,name:item.name})}><strong>{item.name}</strong><span>{item.description||"Plan an original composition from this visual direction."}</span><span aria-hidden="true">→</span></button>)}</div>
      {references.total>references.items.length?<p className={s.mutedHint}>Showing {references.items.length}. Refine the search to find another example.</p>:null}
    </details>
    {draft?<section className={c.section}><h3>Continue with your assistant</h3><p className={s.mutedHint}>Connect your assistant to this Kit, then paste this prepared request. Your film stays editable.</p><textarea className={c.agentDraft} aria-label="Prepared assistant request" value={draft} onChange={event=>setDraft(event.target.value)} rows={8} /><div className={c.libraryActions}><button className={s.secondaryButton} onClick={()=>{void navigator.clipboard.writeText(draft).catch(()=>setError("Select and copy the prepared request."));}}>Copy request</button><a href={host.agentUrl} target="_blank" rel="noopener noreferrer">Assistant setup</a></div></section>:null}
    {error?<p role="alert">{error}</p>:null}
  </>;
}
function LibraryComposer({recipeId,timeline,media,time,onApply,onCancel,onAgent,busy,error}:{recipeId:string;timeline:Timeline;media:EditorMedia[];time:number;onApply:(operations:EditorOperation[])=>boolean;onCancel:()=>void;onAgent:()=>void;busy:boolean;error:string}) {
  const recipe=libraryRecipe(recipeId)!,end=timelineDuration(timeline),[title,setTitle]=useState(""),[subtitle,setSubtitle]=useState(""),[items,setItems]=useState(""),[assets,setAssets]=useState<string[]>([]),[emotion,setEmotion]=useState<typeof PAINTED_EMOTIONS[number]>("happy"),[tempo,setTempo]=useState("108"),[duration,setDuration]=useState(String(end>time?Math.min(4,end-time):4)),[start,setStart]=useState(String(time)),[placement,setPlacement]=useState<"full"|"upper-right"|"lower-left"|"lower-third">(end?"upper-right":"full"),[values,setValues]=useState(""),[source,setSource]=useState(""),[issue,setIssue]=useState("");
  const apply=()=>{try{setIssue("");const plan=planLibraryScene(timeline,{id:newId(),start:Number(start),duration:Number(duration),placement,props:{recipeId:recipe.id,title,subtitle,items:items.split('\n').map(item=>item.trim()).filter(Boolean),assetIds:assets,emotion,tempo:Number(tempo),...(recipe.id==="data-story"?{values:values.split(',').map(value=>Number(value.trim())),source}: {})}},media);onApply(plan.operations);}catch(cause){setIssue(cause instanceof Error?cause.message:"Could not add this composition.");}};
  return <form className={c.composer} aria-label="Create library composition" onSubmit={event=>{event.preventDefault();apply();}}>
    <h3>{recipe.name}</h3><p className={s.mutedHint}>{recipe.description}</p>
    <label className={s.field}><span>Your headline</span><input value={title} maxLength={160} onChange={event=>setTitle(event.target.value)} placeholder="Write your own headline" /></label>
    <label className={s.field}><span>Supporting text</span><textarea value={subtitle} maxLength={600} rows={2} onChange={event=>setSubtitle(event.target.value)} /></label>
    <label className={s.field}><span>Beats or lines, one per row</span><textarea value={items} maxLength={2400} rows={3} onChange={event=>setItems(event.target.value)} /></label>
    <fieldset className={c.libraryMedia}><legend>Your images and videos ({assets.length}/{recipe.maxMedia})</legend><p className={s.mutedHint}>{recipe.minMedia?`Choose at least ${recipe.minMedia} files.`:"Media is optional for this composition."}</p>{media.filter(file=>file.kind!=="audio").map(file=><label key={file.id}><input type="checkbox" checked={assets.includes(file.id)} disabled={!assets.includes(file.id)&&assets.length>=recipe.maxMedia} onChange={event=>setAssets(current=>event.target.checked?[...current,file.id]:current.filter(id=>id!==file.id))} />{file.name}</label>)}{!media.some(file=>file.kind!=="audio")?<p className={s.mutedHint}>Import your files in Media first.</p>:null}</fieldset>
    {["character","dialogue","beat"].includes(recipe.renderer)?<label className={s.field}><span>Expression</span><select value={emotion} onChange={event=>setEmotion(event.target.value as typeof emotion)}>{PAINTED_EMOTIONS.map(value=><option key={value} value={value}>{value}</option>)}</select></label>:null}
    {["character","dialogue","beat","score","captions"].includes(recipe.renderer)?<label className={s.field}><span>Visual tempo, BPM</span><input type="number" min={40} max={240} value={tempo} onChange={event=>setTempo(event.target.value)} /><small>This controls the animation. Speech-aligned subtitles need actual word timings.</small></label>:null}
    {recipe.id==="data-story"?<><label className={s.field}><span>Verified values, comma separated</span><input required value={values} onChange={event=>setValues(event.target.value)} /></label><label className={s.field}><span>Source for the values</span><input required value={source} maxLength={240} onChange={event=>setSource(event.target.value)} /></label></>:null}
    <label className={s.field}><span>Placement</span><select value={placement} onChange={event=>setPlacement(event.target.value as typeof placement)}><option value="full">Full scene</option><option value="upper-right">Upper-right overlay</option><option value="lower-left">Lower-left overlay</option><option value="lower-third">Lower third</option></select></label>
    <div className={c.marginFields}><label className={s.field}><span>Start, seconds</span><input type="number" min={0} step="any" value={start} onChange={event=>setStart(event.target.value)} /></label><label className={s.field}><span>Duration, seconds</span><input type="number" min={.1} max={600} step="any" value={duration} onChange={event=>setDuration(event.target.value)} /></label></div>
    <p className={s.mutedHint}>Existing clips and their audio stay in place. Preview the result before export.</p>
    {issue||error?<p role="alert">{issue||error}</p>:null}
    <div className={c.libraryActions}><button className={s.primaryButton} type="submit" disabled={assets.length<recipe.minMedia}>Add to film</button><button className={s.secondaryButton} type="button" disabled={busy} onClick={onAgent}>Plan with AI</button><button className={s.secondaryButton} type="button" onClick={onCancel}>Back</button></div>
  </form>;
}
