import { z } from "zod";
import { captionWordSchema, timelineDuration, type Timeline } from "./schema.js";

import { MONTAGE_TASTE_POLICY, MONTAGE_CRITERIA } from "./montage-taste.js";
export const montageBeatSchema = z.object({ voiceClipId:z.string().min(1).max(100), words:z.array(captionWordSchema).min(1).max(20000).optional(), minSeconds:z.number().min(1).max(4).default(1.5), maxSeconds:z.number().min(1).max(6).default(2.5), maxBeats:z.number().int().min(1).max(200).default(100) }).strict();
const wordKey=(s:string)=>s.normalize("NFKC").toLocaleLowerCase().replace(/[’‘`]/g,"'").replace(/[^\p{L}\p{N}']/gu,"");
const stops=new Set("і й та або це у в на до не що як з із а the a an and or to of in is it for with".split(" "));
export function planMontageBeats(timeline:Timeline,raw:z.input<typeof montageBeatSchema>) {
  const input=montageBeatSchema.parse(raw),voice=timeline.clips.find(clip=>clip.id===input.voiceClipId);
  if(!voice||!["audio","video"].includes(voice.kind))throw new Error("Choose an actual speech clip.");
  if(input.maxSeconds<input.minSeconds)throw new Error("Maximum cadence must be at least the minimum.");
  const words=input.words||voice.wordTimings;
  if(!words.length||words.some((word,i)=>word.end<=word.start||i>0&&word.start<words[i-1].start))throw new Error("Genuine ordered word timings with positive durations are required.");
  const end=voice.start+voice.duration, retained=words.map((word,index)=>({...word,index,time:voice.start+(word.start-voice.trimStart)/voice.speed})).filter(word=>word.time>=voice.start-1e-6&&word.time<end);
  if(!retained.length)throw new Error("No timed words lie in the retained speech source.");
  const cuts=[{time:voice.start,wordIndex:retained[0].index,keyword:retained[0].text}],warnings:string[]=[];
  let previous=voice.start;
  while(end-previous>input.maxSeconds&&cuts.length<input.maxBeats){
    const target=previous+(input.minSeconds+input.maxSeconds)/2;
    const candidates=retained.filter(word=>word.time>=previous+input.minSeconds&&word.time<=Math.min(end-.2,previous+input.maxSeconds));
    const score=(word:typeof retained[number])=>Math.abs(word.time-target)+(stops.has(wordKey(word.text))?.3:0)-(word.text.length>=5?.08:0);
    const selected=candidates.sort((a,b)=>score(a)-score(b)||a.index-b.index)[0]||retained.find(word=>word.time>previous+input.maxSeconds&&word.time<end-.2);
    if(!selected)break;
    const time=Math.round(selected.time*timeline.fps)/timeline.fps;
    if(time<=previous)break;
    if(time-previous>input.maxSeconds+.05)warnings.push(`Speech gap before ${selected.text}; visual hold exceeds the requested cadence.`);
    cuts.push({time,wordIndex:selected.index,keyword:selected.text});previous=time;
  }
  if(cuts.length===input.maxBeats&&end-previous>input.maxSeconds)warnings.push("Beat limit reached. Plan the remaining speech in another section.");
  const beats=cuts.map((cut,index)=>({...cut,index,start:cut.time,end:cuts[index+1]?.time??end,duration:(cuts[index+1]?.time??end)-cut.time,sourceTime:words[cut.wordIndex].start}));
  return {voiceClipId:voice.id,beats,warnings,preserves:["speech source","speech trim, speed and duration","existing clips"],timing:"genuine source words → retained speech trim/speed → nearest timeline frame",apply:"Choose visuals for these beats, then use build_keyword_scenes or plan_library_scene at the current revision."};
}
export function montageReviewTimes(timeline:Timeline,count=12) {
  const duration=timelineDuration(timeline);if(!duration)return [];
  count=Math.max(8,Math.min(12,Math.floor(count)));const last=Math.max(0,duration-1/timeline.fps);
  return [...new Set(Array.from({length:count},(_,i)=>Math.round(last*i/(count-1)*timeline.fps)/timeline.fps))];
}
export function compactSpeechCaptions(words: z.input<typeof captionWordSchema>[], maxWords = 3) {
  const parsed = z.array(captionWordSchema).max(20000).parse(words);
  if (!Number.isInteger(maxWords) || maxWords < 1 || maxWords > 3) throw new Error("Use one to three words per caption.");
  if (parsed.some((word, index) => word.end <= word.start || index > 0 && word.start < parsed[index - 1].start)) throw new Error("Use genuine word timings in source order.");
  const cues: { start: number; end: number; text: string; words: typeof parsed }[] = [];
  let group: typeof parsed = [];
  const flush = (nextStart?: number) => {
    const start = group[0].start, spokenEnd = Math.max(...group.map(word => word.end));
    cues.push({ start, end: nextStart === undefined ? spokenEnd : Math.max(spokenEnd, Math.min(nextStart, start + 1.1)), text: group.map(word => word.text).join(" "), words: group });
    group = [];
  };
  for (const word of parsed) {
    const last = group.at(-1);
    if (last && (group.length >= maxWords || /[,.;:!?…]["'”’)]*$/.test(last.text) || word.start - last.end > .5 || word.end - group[0].start > 1.1 || [...group.map(item => item.text), word.text].join(" ").length > 24)) flush(word.start);
    group.push(word);
  }
  if (group.length) flush();
  return cues;
}
export const voiceComparisonSchema=z.object({script:z.string().min(1).max(40000),transcript:z.string().min(1).max(40000),names:z.array(z.object({written:z.string().min(1).max(100),spoken:z.string().min(1).max(160).optional(),confirmed:z.boolean().default(false)}).strict()).max(40).default([])}).strict();
export function compareNarrationText(raw:z.input<typeof voiceComparisonSchema>){
 const input=voiceComparisonSchema.parse(raw),a=input.script.split(/\s+/).map(wordKey).filter(Boolean),b=input.transcript.split(/\s+/).map(wordKey).filter(Boolean);
 if(a.length*b.length>4_000_000)throw new Error("Compare this narration in sections of at most 2000 words.");
 const width=b.length+1,trace=new Uint8Array((a.length+1)*width);let previous=Uint16Array.from({length:width},(_,i)=>i);
 for(let i=1;i<=a.length;i++){const row=new Uint16Array(width);row[0]=i;for(let j=1;j<width;j++){const sub=previous[j-1]+(a[i-1]===b[j-1]?0:1),del=previous[j]+1,add=row[j-1]+1,value=Math.min(sub,del,add);row[j]=value;trace[i*width+j]=value===sub?0:value===del?1:2;}previous=row;}
 const differences:Array<{kind:"missing"|"extra"|"changed";scriptIndex:number;transcriptIndex:number;expected?:string;heard?:string}>=[];let i=a.length,j=b.length;
 while(i||j){const direction=i&&j?trace[i*width+j]:i?1:2;if(direction===0){if(a[i-1]!==b[j-1])differences.push({kind:"changed",scriptIndex:i-1,transcriptIndex:j-1,expected:a[i-1],heard:b[j-1]});i--;j--;}else if(direction===1){differences.push({kind:"missing",scriptIndex:i-1,transcriptIndex:j,expected:a[i-1]});i--;}else{differences.push({kind:"extra",scriptIndex:i,transcriptIndex:j-1,heard:b[j-1]});j--;}}
 const names=input.names.map(name=>({...name,heardAsWritten:wordKey(input.transcript).includes(wordKey(name.written)),requiresPronunciationConfirmation:!name.confirmed}));
 return {status:differences.length?"repair":names.some(name=>!name.confirmed)?"unverified":"text_match",scriptWords:a.length,transcriptWords:b.length,editDistance:previous[b.length],differences:differences.reverse(),names,limitations:"Text matching does not prove pronunciation stress, natural delivery, audio synchronization or voice quality. No retake is submitted or approved by this comparison."};
}
export function getMontageQualityGuide(){return {version:1,taste:MONTAGE_TASTE_POLICY,criteria:MONTAGE_CRITERIA,tools:["plan_montage_beats","apply_editorial_animation","align_editor_narration","plan_compact_captions","analyze_ui_regions","rectify_ui_region","detect_media_scenes","compare_narration_transcript","preview_editor_project"],review:{frames:"8–12 actual saved-revision frames in one contact sheet; include the opening and cover the full film",answers:"yes / no / unknown with actual evidence; unknown evidence cannot be called passed",passes:["content","finish"],maxRepairRounds:2},recordingHypotheses:{validated:false,note:"Evaluate on selected real recordings; do not apply destructive cleanup or promise quality from synthetic examples."},spending:"Planning, crop geometry, scene detection and text comparison are local. Transcription, paid multimodal reviewers and retakes use the existing quote/consent workflow."};}
