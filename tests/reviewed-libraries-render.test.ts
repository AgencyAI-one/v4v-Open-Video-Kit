import {expect,it} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {LIBRARY_RECIPES} from '../packages/core/reviewed-libraries.js';
import {planLibraryScene} from '../packages/core/library-scene-plan.js';
import {applyEditorOperations} from '../packages/core/operations.js';
import {emptyTimeline,splitClip} from '../packages/core/schema.js';
import {ProjectStore} from '../packages/local/project-store.js';
import {openFrameSession} from '../packages/local/render-host.js';
import {hashBytes} from '../packages/local/files.js';

it('renders every installed recipe with owned media, deterministic seeks and split continuity; pixel effects change output only when enabled',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'ovk-reviewed-render-')),store=new ProjectStore(root);
 let session:Awaited<ReturnType<typeof openFrameSession>>|undefined;
 try{
  const empty={...emptyTimeline(),version:2 as const,width:480,height:270,fps:24 as const};
  let project=await store.create(empty);
  for(const id of ['owned-one','owned-two'])project=(await store.addAsset(project.id,project.revision,path.resolve('library/styles/signal-type/assets/illustration.png'),{id})).project;
  const media=store.view(project).media;
  const native=(recipeId:typeof LIBRARY_RECIPES[number]['id'])=>applyEditorOperations(empty,planLibraryScene(empty,{id:'scene',start:0,duration:3,props:{recipeId,title:'Жива історія · Own story',items:['Own content','Second beat'],assetIds:media.slice(0,LIBRARY_RECIPES.find(r=>r.id===recipeId)!.minMedia).map(a=>a.id),...(recipeId==='data-story'?{values:[2,3],source:'Authored test values'}:{}),...(recipeId==='custom-layers'?{nodes:[{kind:'text',text:'<script>window.attack=1</script>',x:.1,y:.1,width:.8,height:.3},{kind:'image',assetId:'owned-one',x:.2,y:.5,width:.3,height:.3}]}:{})}},media).operations);
  project=await store.update(project.id,project.revision,native('paired-screens'));
  session=await openFrameSession(store,await store.snapshot(project.id,project.revision));
  const foreign:string[]=[];session.page.on('request',req=>{if(new URL(req.url()).origin!==new URL(session!.page.url()).origin)foreign.push(req.url());});
  const prepare=async(timeline:typeof empty)=>session!.page.evaluate(async({timeline,media})=>{await window.__v4vKit.prepare(timeline,media.map(item=>({...item,url:new URL(`assets/${item.id}`,location.href).href})));}, {timeline,media});
  for(const recipe of LIBRARY_RECIPES){
   const timeline=native(recipe.id);await prepare(timeline);
   const first=await session.frame(.8);await session.frame(1.8);expect(hashBytes(await session.frame(.8)),recipe.id).toBe(hashBytes(first));expect(first.length).toBeGreaterThan(1500);
   await prepare(splitClip(timeline,'scene',.5,'part-two'));expect(hashBytes(await session.frame(.8)),`${recipe.id} split`).toBe(hashBytes(first));
  }
  const timeline=native('painted-character');await prepare(timeline);const original=hashBytes(await session.frame(.8));
  for(const id of ['halftone','paper-texture','rgb-split','bloom','ink-outline'] as const){
   const changed=structuredClone(timeline);changed.clips[0].effects=[{id,amount:.7,enabled:true}];await prepare(changed);expect(hashBytes(await session.frame(.8)),id).not.toBe(original);
   changed.clips[0].effects[0].amount=0;await prepare(changed);expect(hashBytes(await session.frame(.8)),`${id} zero`).toBe(original);
  }
  expect(await session.page.evaluate(()=>('attack' in window))).toBe(false);expect(foreign).toEqual([]);
 }finally{await session?.close();await rm(root,{recursive:true,force:true});}
},120000);
