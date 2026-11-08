// Authored local fixtures only. No external assets, scripts, model calls or downloads.
import path from 'node:path';
import {parseArgs} from 'node:util';
const {values}=parseArgs({options:{ids:{type:'string'}}});
import {mkdir,writeFile,copyFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {LIBRARY_RECIPES,emptyTimeline,planLibraryScene,applyEditorOperations} from '../dist/core/index.js';
import {ProjectStore,renderProject,snapshotProject,hashBytes} from '../dist/local/index.js';
const root=path.resolve('.cache/reviewed-build',randomUUID()),store=new ProjectStore(root);
await mkdir(root,{recursive:true});
const browser=await chromium.launch({headless:true,args:process.getuid?.()===0?['--no-sandbox']:[]});
try {
 const page=await browser.newPage();
 for(let n=0;n<2;n++){
  const png=await page.evaluate(n=>{const c=document.createElement('canvas');c.width=800;c.height=600;const x=c.getContext('2d');x.fillStyle=n?'#354a67':'#d7e8dc';x.fillRect(0,0,800,600);x.fillStyle=n?'#f5bb78':'#27785b';x.beginPath();x.arc(400,285,160,0,Math.PI*2);x.fill();x.fillStyle=n?'#fff4da':'#fffdf3';x.fillRect(315,195,170,205);x.fillStyle='#213c36';x.font='bold 30px sans-serif';x.textAlign='center';x.fillText('STUDY '+(n+1),400,485);x.font='20px sans-serif';x.fillText('Original illustration',400,525);return c.toDataURL().split(',')[1];},n);
  await writeFile(path.join(root,`study-${n}.png`),Buffer.from(png,'base64'));
 }
}finally{await browser.close();}
for(const recipe of LIBRARY_RECIPES.filter(item=>!values.ids||values.ids.split(',').includes(item.id))){
 const dir=path.resolve('library/reviewed/recipes',recipe.id);await mkdir(dir,{recursive:true});
 let project=await store.create({...emptyTimeline(),version:2,width:640,height:360,fps:24},recipe.id);
 for(let n=0;n<2;n++)project=(await store.addAsset(project.id,project.revision,path.join(root,`study-${n}.png`),{id:`study-${n}`,name:`Original illustration ${n+1}`,provenance:{source:'scripts/build-reviewed-library.mjs; fictional original illustration',license:'Apache-2.0'}})).project;
 const props={recipeId:recipe.id,title:recipe.name,subtitle:'An original editable study',items:['Find the idea','Shape the story','Make it yours'],assetIds:store.view(project).media.slice(0,Math.max(recipe.minMedia,Math.min(recipe.maxMedia,2))).map(a=>a.id),...(recipe.id==='data-story'?{values:[3,5,8],source:'Illustrative authored values; not a real-world claim'}:{}),...(recipe.id==='custom-layers'?{nodes:[{kind:'ellipse',x:.64,y:.18,width:.25,height:.44,fill:'#8de0b1',motion:'pulse'},{kind:'text',x:.12,y:.3,width:.65,height:.35,text:'Your own layers',fill:'#fff5dc',motion:'reveal'}]}:{})};
 const plan=planLibraryScene(project.timeline,{id:'study',start:0,duration:2,props},store.view(project).media);
 project=await store.update(project.id,project.revision,applyEditorOperations(project.timeline,plan.operations));
 const report=await renderProject(store,project.id,project.revision,path.join(root,recipe.id+'.mp4'));
 await copyFile(report.output,path.join(dir,'preview.mp4'));
 const frames=await snapshotProject(store,project.id,project.revision,path.join(root,recipe.id+'-frames'),{times:[.45,1,1.6]});
 await copyFile(frames.frames[1].path,path.join(dir,'poster.png'));await copyFile(frames.contactSheet,path.join(dir,'contact-sheet.png'));
 await writeFile(path.join(dir,'review.json'),JSON.stringify({recipeId:recipe.id,status:'candidate',content:'Original authored demonstration, not a finished user film',source:plan.source,render:{frames:report.frames,duration:report.duration,width:report.width,height:report.height,hasAudio:report.hasAudio,sha256:report.sha256},frames:frames.frames.map(f=>({time:f.time,sha256:f.sha256})),visual:'Pending inspection of contact sheet'},null,2));
 console.log(JSON.stringify({id:recipe.id,poster:path.join(dir,'poster.png'),sha256:hashBytes(await import('node:fs/promises').then(fs=>fs.readFile(path.join(dir,'poster.png'))))}));
}
