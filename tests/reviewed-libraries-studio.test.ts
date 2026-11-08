import {expect,it} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {chromium} from 'playwright';
import {startStudio} from '../packages/local/studio-server.js';
import {emptyTimeline} from '../packages/core/schema.js';
it('adds editable authored content in Studio, reloads it, and prepares an agent request without submission',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'ovk-reviewed-ui-')),studio=await startStudio(root,{port:0}),browser=await chromium.launch({headless:true,args:process.getuid?.()===0?['--no-sandbox']:[]});
 try{
  const project=await studio.store.create({...emptyTimeline(),width:640,height:360}),page=await browser.newPage({viewport:{width:1440,height:1000}}),errors:string[]=[],posts:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',req=>{if(req.method()==='POST')posts.push(new URL(req.url()).pathname);});
  await page.goto(`${studio.url}/video-editor?project=${project.id}`);await page.getByRole('button',{name:'Design',exact:true}).click();await page.getByRole('tab',{name:'Libraries',exact:true}).click();
  expect((await page.request.get(`${studio.url}/creative-assets/reviewed/recipes/painted-character/poster.png`)).status()).toBe(200);
  expect((await page.request.get(`${studio.url}/creative-assets/reviewed/recipes/painted-character/other.js`)).status()).toBe(404);
  await page.locator('article').filter({has:page.getByRole('img',{name:'Painted character',exact:true})}).getByRole('button',{name:'Use composition',exact:true}).click();
  const form=page.getByRole('form',{name:'Create library composition'});await form.getByLabel('Your headline').fill('Власна історія');await form.getByLabel('Beats or lines').fill('Перший пункт\nДругий пункт');await form.getByRole('button',{name:'Add to film',exact:true}).click();
  await expect.poll(async()=>(await studio.store.get(project.id)).timeline.clips.length,{timeout:10000}).toBe(1);
  const saved=await studio.store.get(project.id);expect(saved.timeline.clips[0].motion).toMatchObject({blockId:'library',props:{recipeId:'painted-character',title:'Власна історія',items:['Перший пункт','Другий пункт']}});
  await page.reload();await page.getByRole('button',{name:'Design',exact:true}).click();await page.getByRole('tab',{name:'Libraries',exact:true}).click();
  await page.locator('article').filter({has:page.getByRole('img',{name:'Painted character',exact:true})}).getByRole('button',{name:'Use composition',exact:true}).click();await page.getByRole('form',{name:'Create library composition'}).getByRole('button',{name:'Plan with AI',exact:true}).click();
  const draft=page.getByRole('textbox',{name:'Prepared assistant request'});await draft.waitFor({state:'visible'});expect(await draft.inputValue()).toContain(project.id);expect(await draft.inputValue()).toContain('painted-character');
  await draft.fill('Моя уточнена чернетка');expect(await draft.inputValue()).toBe('Моя уточнена чернетка');expect(posts.filter(url=>/command|generat|upload|capture/.test(url))).toEqual([]);expect(errors).toEqual([]);
 }finally{await browser.close();await studio.close();await rm(root,{recursive:true,force:true});}
},45000);
