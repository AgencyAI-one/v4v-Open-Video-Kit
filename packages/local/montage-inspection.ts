import type { UiRegionSelection } from "../core/ui-regions.js";
import path from "node:path";
import {mkdir,writeFile,rm} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {emptyTimeline,clipSchema} from "../core/schema.js";
import {ProjectStore, renderSnapshotSchema} from "./project-store.js";
import {hashBytes,jsonBytes} from "./files.js";
import {ENGINE_VERSION} from "../core/version.js";
import {openFrameSession} from "./render-host.js";
import {runProcess} from "./process.js";
import {ffmpegPath} from "./audio.js";
import {SAFE_MEDIA_INPUT} from "./probe.js";
import {KitError} from "./errors.js";
async function imageSession(store:ProjectStore,id:string,revision:number,assetId:string){
 const project=await store.get(id);if(project.revision!==revision)throw new KitError('CONFLICT','Read the current project revision.');const asset=project.assets.find(item=>item.id===assetId);if(!asset||asset.kind!=='image')throw new KitError('NOT_FOUND','Choose a still image owned by this project.');
 await store.assetPath(project,assetId,true);const timeline={...emptyTimeline(),width:320,height:320,clips:[clipSchema.parse({id:'analysis-image',kind:'image',trackId:'visual',assetId,start:0,duration:1})]};
 const snapshot=renderSnapshotSchema.parse({id:randomUUID(),projectId:id,revision,createdAt:new Date().toISOString(),engineVersion:ENGINE_VERSION,timelineHash:hashBytes(jsonBytes(timeline)),timeline,assets:[asset]});
 const session=await openFrameSession(store,snapshot);return{project,asset,session};
}
export async function analyzeProjectUi(store:ProjectStore,id:string,revision:number,assetId:string){
 const{asset,session}=await imageSession(store,id,revision,assetId);try{return{projectId:id,revision,sourceSha256:asset.sha256,...await session.page.evaluate(assetId=>window.__v4vKit.analyzeUi(assetId),assetId)};}finally{await session.close();}
}
export async function rectifyProjectUi(store:ProjectStore,id:string,revision:number,assetId:string,fingerprint:string,regionId:UiRegionSelection){
 const{project,asset,session}=await imageSession(store,id,revision,assetId),directory=path.join(await store.directory(id),'derived-ui',randomUUID());
 try{const{png,...report}=await session.page.evaluate(({assetId,fingerprint,regionId})=>window.__v4vKit.rectifyUi(assetId,fingerprint,regionId),{assetId,fingerprint,regionId});await mkdir(directory,{recursive:true});const file=path.join(directory,'ui.png');await writeFile(file,Buffer.from(png,'base64'));const added=await store.addAsset(id,revision,file,{derivedFrom:assetId,name:`${project.timeline.title||'Film'} · UI ${report.regionId} · unplaced`,provenance:{source:`Rectified owned asset ${assetId}; SHA-256 ${asset.sha256}; decoded sample ${fingerprint}`,license:asset.provenance?.license||'user-provided'}});return{project:store.view(added.project),assetId:added.asset.id,...report};}finally{await session.close();await rm(directory,{recursive:true,force:true});}
}
export async function detectProjectScenes(store:ProjectStore,id:string,revision:number,assetId:string,start=0,duration=120){
 const project=await store.get(id);if(project.revision!==revision)throw new KitError('CONFLICT','Read the current revision.');const asset=project.assets.find(item=>item.id===assetId);if(!asset||asset.kind!=='video')throw new KitError('NOT_FOUND','Choose a video owned by this project.');if(!Number.isFinite(start)||start<0||!Number.isFinite(duration)||duration<=0||duration>600||start>=asset.duration)throw new KitError('INVALID_INPUT','Choose a retained source window of up to 600 seconds.');
 const end=Math.min(asset.duration,start+duration),file=await store.assetPath(project,assetId,true),result=await runProcess(ffmpegPath(),['-hide_banner','-nostdin',...SAFE_MEDIA_INPUT,'-ss',String(start),'-t',String(end-start),'-i',file,'-an','-vf','scale=160:-2,scdet=threshold=10','-f','null','-'],{timeout:180000,maxBytes:1024*1024});
 const cuts=[...result.stderr.matchAll(/lavfi\.scd\.score:\s*([\d.]+),\s*lavfi\.scd\.time:\s*([\d.]+)/g)].map(match=>({time:start+Number(match[2]),score:Number(match[1])/100})).filter(cut=>cut.time>start&&cut.time<end);return{projectId:id,revision,assetId,sourceSha256:asset.sha256,sourceStart:start,sourceEnd:end,cuts,method:'FFmpeg scdet, threshold=10, actual decoded source timestamps',note:'Read-only shot candidates; motion/light changes may trigger them. Align the final cuts to actual speech words and inspect the result.'};
}
