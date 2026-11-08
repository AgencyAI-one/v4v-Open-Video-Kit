import{expect,it}from'vitest';
import{build}from'esbuild';
import{chromium}from'playwright';
import{REVIEWED_SHADER_IDS}from'../packages/core/reviewed-libraries.js';
it('compiles all allowlisted shaders, preserves endpoints/alpha and rejects an unknown program in real WebGL',async()=>{
 const bundle=await build({stdin:{contents:'export {compositeReviewedShader} from "./packages/renderer/reviewed-transitions.ts";',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'ReviewedTest',platform:'browser'}),browser=await chromium.launch({headless:true,args:process.getuid?.()===0?['--no-sandbox']:[]});
 try{
  const page=await browser.newPage();await page.addScriptTag({content:bundle.outputFiles[0].text});
  const results=await page.evaluate(ids=>{
   const api=(window as unknown as {ReviewedTest:{compositeReviewedShader:Function}}).ReviewedTest;
   const make=(color:string)=>{const c=document.createElement('canvas');c.width=64;c.height=64;c.getContext('2d')!.fillStyle=color;c.getContext('2d')!.fillRect(0,0,64,64);return c;};
   const from=make('rgba(240,30,20,.5)'),to=make('rgba(20,40,240,.5)'),out=make('transparent'),c=out.getContext('2d')!;
   const pixels=()=>Array.from(c.getImageData(32,32,1,1).data);
   const result=ids.map(kind=>{const samples=[0,.5,1].map(p=>{c.clearRect(0,0,64,64);api.compositeReviewedShader(c,from,to,{kind},p);return pixels();});return{kind,samples};});
   let unknown=false;try{api.compositeReviewedShader(c,from,to,{kind:'unreviewed'},.5);}catch{unknown=true;}
   return{result,unknown,from:Array.from(from.getContext('2d')!.getImageData(32,32,1,1).data),to:Array.from(to.getContext('2d')!.getImageData(32,32,1,1).data)};
  },[...REVIEWED_SHADER_IDS]);
  expect(results.unknown).toBe(true);
  for(const {kind,samples}of results.result){expect(samples[0],kind).toEqual(results.from);expect(samples[2],kind).toEqual(results.to);expect(samples[1][3],`${kind} alpha`).toBeGreaterThanOrEqual(126);expect(samples[1][3],`${kind} alpha`).toBeLessThanOrEqual(130);expect(samples[1].slice(0,3).reduce((a,b)=>a+b,0),`${kind} visible`).toBeGreaterThan(40);}
 }finally{await browser.close();}
},30000);
