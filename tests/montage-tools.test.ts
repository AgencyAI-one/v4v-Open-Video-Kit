import { expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ProjectStore } from '../packages/local/project-store.js';
import { runProcess } from '../packages/local/process.js';
import { emptyTimeline, clipSchema } from '../packages/core/schema.js';
it('exposes deterministic tools through real local MCP, checks revisions and requires real speech receipts', async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'kit-montage-mcp-')),store=new ProjectStore(root),client=new Client({name:'montage-test',version:'1'});
 try{
  const file=path.join(root,'voice.wav');await runProcess('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=500:duration=4',file]);
  let project=await store.create(emptyTimeline());project=(await store.addAsset(project.id,project.revision,file,{id:'voice-source'})).project;
  project=await store.update(project.id,project.revision,{...emptyTimeline(),clips:[clipSchema.parse({id:'voice',kind:'audio',assetId:'voice-source',trackId:'voice',start:0,duration:4,wordTimings:Array.from({length:8},(_,i)=>({text:`word${i}`,start:i*.5,end:i*.5+.4}))})]});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve('dist/cli/index.js'),'mcp','--root',root],stderr:'pipe'}));
  const tools=(await client.listTools()).tools;expect(tools.find(t=>t.name==='rectify_ui_region')?.annotations?.readOnlyHint).toBe(false);
  for(const name of ['plan_montage_beats','plan_compact_captions','analyze_ui_regions','detect_media_scenes','compare_narration_transcript'])expect(tools.find(t=>t.name===name)?.annotations?.readOnlyHint).toBe(true);
  const guide=await client.callTool({name:'get_montage_quality_guide',arguments:{}});expect(guide.structuredContent?.criteria).toHaveLength(8);
  const beats=await client.callTool({name:'plan_montage_beats',arguments:{project_id:project.id,revision:project.revision,voiceClipId:'voice'}});expect(beats.isError).not.toBe(true);expect(beats.structuredContent?.beats).toHaveLength(2);
  const stale=await client.callTool({name:'plan_montage_beats',arguments:{project_id:project.id,revision:project.revision+1,voiceClipId:'voice'}});expect(stale.isError).toBe(true);
  const fake=await client.callTool({name:'compare_narration_transcript',arguments:{project_id:project.id,revision:project.revision,audio_asset_id:'missing',speech_run_id:'00000000-0000-4000-8000-000000000000',script:'Actual text'}});expect(fake.isError).toBe(true);expect((await store.get(project.id)).revision).toBe(project.revision);
 }finally{await client.close();await rm(root,{recursive:true,force:true});}
},30000);
