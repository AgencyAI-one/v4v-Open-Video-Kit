import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {getMontageQualityGuide,planMontageBeats,montageBeatSchema,compactSpeechCaptions,compareNarrationText,voiceComparisonSchema} from '../core/montage-quality.js';
import { editorialAnimationSchema, planEditorialAnimation } from '../core/editorial-animation.js';
import { alignNarrationWords, narrationAlignmentSchema } from '../core/narration-alignment.js';
import {captionWordSchema} from '../core/schema.js';
import {analyzeProjectUi,rectifyProjectUi,detectProjectScenes} from '../local/montage-inspection.js';
import type {ProjectStore} from '../local/project-store.js';
import {KitError,errorResult} from '../local/errors.js';
import {SpeechService} from '../speech/service.js';
import {inside,hashFile} from '../local/files.js';
const read={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
async function result(action:()=>unknown|Promise<unknown>){try{const value=await action()as Record<string,unknown>;const{preview,...data}=value;return{content:[{type:'text'as const,text:JSON.stringify(data)},...(typeof preview==='string'?[{type:'image'as const,mimeType:'image/jpeg',data:preview.split(',')[1]}]:[])],structuredContent:data};}catch(error){return{isError:true,content:[{type:'text'as const,text:JSON.stringify(errorResult(error))}]};}}
export function registerMontageQualityTools(server:McpServer,store:ProjectStore){
 const args={project_id:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),revision:z.number().int().nonnegative()},asset={...args,asset_id:z.string().max(100)};
 const project=async(id:string,revision:number)=>{const p=await store.get(id);if(p.revision!==revision)throw new KitError('CONFLICT','Read the current revision.');return p;};
 server.registerTool('get_montage_quality_guide',{description:'Read shared montage taste, evidence questions, deterministic planning tools and explicit limits. No generation or downloads.',inputSchema:{},annotations:read},()=>result(getMontageQualityGuide));
 server.registerResource('montage-quality','v4v://montage-quality',{title:'Montage quality and taste',mimeType:'application/json'},async uri=>({contents:[{uri:uri.href,mimeType:'application/json',text:JSON.stringify(getMontageQualityGuide())}]}));
 server.registerTool('plan_montage_beats',{description:'Compute frame-aligned visual beats from genuine source word timings, normally 1.5–2.5 seconds. Choose what to show; do not hand-calculate times. Preserves speech and all current edits.',inputSchema:{...args,...montageBeatSchema.shape},annotations:read},input=>result(async()=>{const p=await project(input.project_id,input.revision);const{project_id,revision,...plan}=input;return{projectId:p.id,revision:p.revision,...planMontageBeats(p.timeline,plan)};}));
 server.registerTool("apply_editorial_animation", {
  description: "Plan or atomically apply one native animation pass to a selected range of saved scenes. Preserves manual keyframes, transitions and narration. Defaults to dry run.",
  inputSchema: { ...args, ...editorialAnimationSchema.shape, dry_run: z.boolean().default(true) },
  annotations: { ...read, readOnlyHint: false },
 }, input => result(async () => {
  const p = await project(input.project_id, input.revision);
  const { project_id: _id, revision, dry_run, ...settings } = input;
  const plan = planEditorialAnimation(p.timeline, settings);
  return { revision, dryRun: dry_run, ...plan, ...(!dry_run && plan.operations.length ? { project: store.view(await store.edit(p.id, revision, plan.operations)) } : {}) };
 }));
 server.registerTool("align_editor_narration", {
  description: "Align an authored script to genuine source word timings on an existing narration clip. Accepts written-to-spoken aliases and reports unmatched text without guessing times.",
  inputSchema: { ...args, source_clip_id: z.string().min(1).max(100), script: narrationAlignmentSchema.shape.script, pronunciation: narrationAlignmentSchema.shape.pronunciation },
  annotations: read,
 }, input => result(async () => {
  const p = await project(input.project_id, input.revision);
  const voice = p.timeline.clips.find(clip => clip.id === input.source_clip_id && ["audio", "video"].includes(clip.kind));
  if (!voice) throw new KitError("NOT_FOUND", "Narration clip not found.");
  return { revision: p.revision, sourceClipId: voice.id, coordinateSpace: "source seconds", ...alignNarrationWords({
   script: input.script, words: voice.wordTimings.filter(word => word.start >= voice.trimStart && word.end <= voice.trimStart + voice.duration * voice.speed + .001), pronunciation: input.pronunciation,
  }) };
 }));
 server.registerTool('plan_compact_captions',{description:'Group genuine source word times into one to three words per phrase. Read-only; apply cues with add_captions and one coherent style. Never invent timestamps.',inputSchema:{...args,source_clip_id:z.string().max(100),words:z.array(captionWordSchema).max(20000).optional(),max_words:z.number().int().min(1).max(3).default(3)},annotations:read},input=>result(async()=>{const p=await project(input.project_id,input.revision),clip=p.timeline.clips.find(c=>c.id===input.source_clip_id);if(!clip||!['audio','video'].includes(clip.kind))throw new KitError('NOT_FOUND','Speech clip not found.');return{projectId:p.id,revision:p.revision,sourceClipId:clip.id,cues:compactSpeechCaptions(input.words||clip.wordTimings,input.max_words),coordinates:'source seconds; apply with sourceClipId through revisioned operations'};}));
 server.registerTool('analyze_ui_regions',{description:'Measure card/screen boundaries on this project’s actual still image, with labelled candidates and source fingerprint. No guessed model coordinates or writes. Ambiguous candidates require inspection.',inputSchema:asset,annotations:read},input=>result(()=>analyzeProjectUi(store,input.project_id,input.revision,input.asset_id)));
 server.registerTool("rectify_ui_region", {
   description: "Create a linked flat PNG from a detected region or four verified corners (x/y pairs clockwise from top-left), with the unchanged source fingerprint.",
   inputSchema: { ...asset, fingerprint: z.string().regex(/^[a-f0-9]{64}$/), region_id: z.string().regex(/^ui-[1-8]$/).optional(), corners: z.array(z.number().min(0).max(1)).length(8).optional() },
   annotations: { ...read, readOnlyHint: false, idempotentHint: false },
 }, input => result(() => {
   const selection = input.corners || input.region_id;
   if (!selection || (input.corners && input.region_id)) throw new KitError("INVALID_INPUT", "Choose either a detected region ID or four confirmed corners.");
   return rectifyProjectUi(store, input.project_id, input.revision, input.asset_id, input.fingerprint, selection);
 }));
 server.registerTool('detect_media_scenes',{description:'Detect actual video shot-change candidates in a source window with FFmpeg. Does not cut anything or recognize semantic chapters. Align the result with genuine narration words.',inputSchema:{...asset,source_start:z.number().finite().min(0).default(0),duration:z.number().finite().positive().max(600).default(120)},annotations:read},input=>result(()=>detectProjectScenes(store,input.project_id,input.revision,input.asset_id,input.source_start,input.duration)));
 server.registerTool('compare_narration_transcript',{description:'Compare the script with an existing completed local Whisper receipt bound to this exact owned audio/video source hash. Finds missing/changed/repeated words and flags unconfirmed names. Does not claim stress/listening or buy a retake. Use the final encoded audio asset for final-file verification.',inputSchema:{...asset,transcription_run_id:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),script:voiceComparisonSchema.shape.script,names:voiceComparisonSchema.shape.names},annotations:read},input=>result(async()=>{const p=await project(input.project_id,input.revision),source=p.assets.find(a=>a.id===input.asset_id),speech=await new SpeechService(store.root).get(input.transcription_run_id);if(!source||speech.kind!=='transcribe'||speech.status!=='completed'||!speech.result?.transcript||speech.source?.assetId!==source.id||speech.source.sha256!==source.sha256)throw new KitError('INVALID_INPUT','Use a completed transcription of this exact source.');await store.assetPath(p,source.id,true);const file=await inside(store.root,`speech/runs/${speech.id}/${speech.result.file}`);if(await hashFile(file)!==speech.result.sha256)throw new KitError('INVALID_INPUT','Transcription bytes changed.');return{projectId:p.id,revision:p.revision,assetId:source.id,sourceSha256:source.sha256,transcriptionRunId:speech.id,...compareNarrationText({script:input.script,transcript:speech.result.transcript.text,names:input.names})};}));
}
