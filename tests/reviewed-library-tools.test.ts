import {expect,it} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {ProjectStore} from '../packages/local/project-store.js';
import {emptyTimeline} from '../packages/core/schema.js';
it('exposes read-only local planning through real MCP and CLI with revision/media guards',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'ovk-reviewed-tools-')),store=new ProjectStore(root),client=new Client({name:'reviewed-test',version:'1'});
 try{
  const project=await store.create(emptyTimeline());
  await client.connect(new StdioClientTransport({command:process.execPath,args:[path.resolve('dist/cli/index.js'),'mcp','--root',root],stderr:'pipe'}));
  const tools=(await client.listTools()).tools;
  for(const name of ['get_reviewed_library_guide','search_library_references','get_library_reference','plan_library_scene'])expect(tools.find(t=>t.name===name)?.annotations?.readOnlyHint).toBe(true);
  const guide=await client.callTool({name:'get_reviewed_library_guide',arguments:{}});expect(guide.isError).not.toBe(true);
  const resource=await client.readResource({uri:'v4v://reviewed-libraries'});expect(JSON.parse(String(resource.contents[0].text))).toEqual(guide.structuredContent);
  const args={project_id:project.id,revision:project.revision,id:'own-scene',start:0,duration:3,props:{recipeId:'painted-character',title:'Our story'}};
  const plan=await client.callTool({name:'plan_library_scene',arguments:args});expect(plan.isError).not.toBe(true);expect(plan.structuredContent).toHaveProperty('operations');
  expect((await store.get(project.id)).revision).toBe(project.revision);expect((await store.get(project.id)).timeline.clips).toEqual([]);
  expect((await client.callTool({name:'plan_library_scene',arguments:{...args,revision:project.revision+1}})).isError).toBe(true);
  expect((await client.callTool({name:'plan_library_scene',arguments:{...args,props:{recipeId:'custom-layers',nodes:[{kind:'image',assetId:'foreign'}]}}})).isError).toBe(true);
  const {project_id,revision,...input}=args,file=path.join(root,'plan.json');await writeFile(file,JSON.stringify(input));
  const cli=await promisify(execFile)(process.execPath,[path.resolve('dist/cli/index.js'),'libraries','plan','--root',root,'--project',project_id,'--revision',String(revision),'--file',file]);
  expect(JSON.parse(cli.stdout).operations).toEqual(plan.structuredContent?.operations);
 }finally{await client.close();await rm(root,{recursive:true,force:true});}
},30000);
