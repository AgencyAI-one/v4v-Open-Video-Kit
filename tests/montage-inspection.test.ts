import { expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  const after=await store.get(project.id);expect(after.timeline).toEqual({...project.timeline,version:2,derivedUi:[{assetId:result.assetId,sourceAssetId:"owned-screen"}]});expect(after.assets).toHaveLength(project.assets.length+1);expect(after.assets.find(a=>a.id==='owned-screen')?.sha256).toBe(project.assets[0].sha256);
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

it("rectifies three tilted screen fixtures without leaking the store surround", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "kit-tilted-screens-"));
  const store = new ProjectStore(path.join(root, "store"));
  try {
    let project = await store.create(emptyTimeline());
    for (const angle of [-10, 5, 15]) {
      const file = path.join(root, `${angle}.svg`);
      const assetId = `screen-${angle}`;
      await writeFile(file, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#ae1515"/><text x="28" y="43" font-size="20" fill="white">STORE MARKETING</text><g transform="rotate(${angle} 320 320)"><rect x="190" y="105" width="260" height="430" fill="#edf5fe"/><rect x="217" y="145" width="155" height="23" fill="#122d54"/><path d="M217 200h198M217 264h198M217 328h198M217 392h198" stroke="#51709c" stroke-width="14"/></g></svg>`);
      project = (await store.addAsset(project.id, project.revision, file, { id: assetId })).project;
      const analysis = await analyzeProjectUi(store, project.id, project.revision, assetId);
      const rotation = angle * Math.PI / 180;
      const corners = [[190, 105], [450, 105], [450, 535], [190, 535]].flatMap(([x, y]) => [
        (320 + (x - 320) * Math.cos(rotation) - (y - 320) * Math.sin(rotation)) / 640,
        (320 + (x - 320) * Math.sin(rotation) + (y - 320) * Math.cos(rotation)) / 640,
      ]);
      const crop = await rectifyProjectUi(store, project.id, project.revision, assetId, analysis.fingerprint, corners);
      expect(crop.height).toBeGreaterThan(crop.width);
      project = await store.get(project.id);
      expect(project.timeline.derivedUi?.at(-1)).toEqual({ assetId: crop.assetId, sourceAssetId: assetId });
      const pathToCrop = await store.assetPath(project, crop.assetId);
      // Count heavily red pixels in the actual decoded PNG, including its edges.
      const raw = path.join(root, "sample.rgb");
      await runProcess("ffmpeg", ["-v", "error", "-y", "-i", pathToCrop, "-vf", "scale=40:40,format=rgb24", "-frames:v", "1", "-f", "rawvideo", raw]);
      const rgb = await readFile(raw);
      expect(rgb).toHaveLength(40 * 40 * 3);
      let surround = 0;
      for (let i = 0; i < rgb.length; i += 3) if (rgb[i] > 130 && rgb[i + 1] < 55 && rgb[i + 2] < 55) surround++;
      expect(surround).toBe(0);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
}, 60000);
