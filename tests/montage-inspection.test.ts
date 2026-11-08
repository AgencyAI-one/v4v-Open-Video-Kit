import { expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../packages/local/project-store.js';
import { emptyTimeline } from '../packages/core/schema.js';
import { analyzeProjectUi, rectifyProjectUi, detectProjectScenes } from '../packages/local/montage-inspection.js';
import { runProcess } from '../packages/local/process.js';
it('measures real browser pixels, guards stale crops, and keeps the original/timeline intact',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'kit-ui-')),store=new ProjectStore(path.join(root,'store'));
 try{
  const file=path.join(root,'screen.svg');await writeFile(file,'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#67351c"/><rect x="100" y="60" width="440" height="360" fill="#fff"/><rect x="140" y="100" width="180" height="32" fill="#222"/><rect x="140" y="160" width="300" height="18" fill="#aaa"/></svg>');
  let project=await store.create(emptyTimeline());project=(await store.addAsset(project.id,project.revision,file,{id:'owned-screen'})).project;
  const analysis=await analyzeProjectUi(store,project.id,project.revision,'owned-screen');expect(analysis.regions.length).toBeGreaterThan(0);expect(analysis.preview).toMatch(/^data:image\/jpeg/);
  await expect(rectifyProjectUi(store,project.id,project.revision,'owned-screen','stale',analysis.regions[0].id)).rejects.toThrow('Source pixels changed');
  const result=await rectifyProjectUi(store,project.id,project.revision,'owned-screen',analysis.fingerprint,analysis.regions[0].id);expect(result.reviewRequired).toBe(true);
  const after=await store.get(project.id);expect(after.timeline).toEqual(project.timeline);expect(after.assets).toHaveLength(project.assets.length+1);expect(after.assets.find(a=>a.id==='owned-screen')?.sha256).toBe(project.assets[0].sha256);
  await expect(analyzeProjectUi(store,project.id,project.revision,'owned-screen')).rejects.toThrow('revision');
 }finally{await rm(root,{recursive:true,force:true});}
},45000);
it('finds actual source scene changes without changing the project',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'kit-scenes-')),store=new ProjectStore(path.join(root,'store'));
 try{
  const file=path.join(root,'shots.mp4');await runProcess('ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=160x90:r=10:d=1','-f','lavfi','-i','color=blue:s=160x90:r=10:d=1','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-c:v','libx264','-y',file]);
  let project=await store.create(emptyTimeline());project=(await store.addAsset(project.id,project.revision,file,{id:'shots'})).project;
  const result=await detectProjectScenes(store,project.id,project.revision,'shots',0,2);expect(result.cuts.some(c=>Math.abs(c.time-1)<.2)).toBe(true);expect((await store.get(project.id)).revision).toBe(project.revision);
 }finally{await rm(root,{recursive:true,force:true});}
},30000);
