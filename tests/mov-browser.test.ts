import { it, expect } from 'vitest';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';
import { runProcess } from '../packages/local/process.js';
import { clipSchema, emptyTimeline } from '../packages/core/schema.js';
it('decodes H.264 and HEVC Main/Main10 MOV locally, preserves timestamps and exports an MP4 under CSP', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'kit-mov-'));
  const files = new Map<string, Buffer>();
  for (const name of ['h264', 'hevc', 'main10']) {
    const output = path.join(dir, name + '.mov');
    await runProcess('ffmpeg', ['-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=1.5', '-c:v', name === 'h264' ? 'libx264' : 'libx265', ...(name === 'h264' ? [] : ['-x265-params','pools=1:frame-threads=1:log-level=error', '-tag:v','hvc1']), '-pix_fmt', name === 'main10' ? 'yuv420p10le' : 'yuv420p', output]);
    files.set('/' + name + '.mov', await readFile(output));
  }
  const bundle = await build({ stdin: { contents: `import {EditorResources,exportEditorVideo} from './packages/renderer/render.ts'; import {Input,BlobSource,ALL_FORMATS} from 'mediabunny'; window.testKit={EditorResources,exportEditorVideo,Input,BlobSource,ALL_FORMATS};`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'iife', platform: 'browser', alias: { os: './packages/renderer/browser-os.ts' } });
  const server = createServer(async (req, res) => {
    if (req.url === '/bundle.js') { res.setHeader('Content-Type','text/javascript'); res.end(bundle.outputFiles[0].contents); }
    else if (req.url?.startsWith('/codecs/hevc-decode.')) { res.setHeader('Content-Type', req.url.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'); res.end(await readFile(path.join(process.cwd(), 'public', req.url))); }
    else if (files.has(req.url || '')) { res.setHeader('Content-Type','video/quicktime'); res.end(files.get(req.url!)); }
    else { res.setHeader('Content-Type','text/html'); res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob: data:"); res.end('<!doctype html><script src="/bundle.js"></script>'); }
  });
  await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve));
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage(), errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { const native = VideoDecoder.isConfigSupported.bind(VideoDecoder); VideoDecoder.isConfigSupported = async config => /^(hev1|hvc1)/.test(config.codec) ? { supported: false, config } : native(config); });
    await page.goto('http://127.0.0.1:' + (server.address() as {port:number}).port);
    const results = await page.evaluate(async timeline => {
      const kit = (window as unknown as {testKit: typeof import('../packages/renderer/render.js') & typeof import('mediabunny')}).testKit;
      const answer = [];
      for (const name of ['h264','hevc','main10']) {
        const media = [{id:'source',kind:'video' as const,name:name+'.mov',url:'/'+name+'.mov',duration:1.5}];
        const resources = new kit.EditorResources(media);
        const canvas = document.createElement('canvas'); canvas.width=32;canvas.height=18;const ctx=canvas.getContext('2d')!;
        const hashes=[];
        for (const time of [0,.4,.9,.2,1.2]) {
          const frame=await resources.videoFrame('source',time);if(!frame)throw Error('Missing '+name+' frame at '+time);
          ctx.drawImage(frame,0,0,32,18);hashes.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',ctx.getImageData(0,0,32,18).data))).join(','));
        }
        resources.dispose();
        const blob=await kit.exportEditorVideo(timeline as import('../packages/core/schema.js').Timeline,media,{format:'mp4',bitrate:500000});
        const input=new kit.Input({source:new kit.BlobSource(blob),formats:kit.ALL_FORMATS});
        answer.push({name,frames:hashes.length,moving:new Set(hashes).size,duration:await input.computeDuration(),size:blob.size,width:(await input.getPrimaryVideoTrack())?.displayWidth});input.dispose();
      }
      return answer;
    },{...emptyTimeline(),version:2,width:320,height:180,fps:24,clips:[clipSchema.parse({id:'video',kind:'video',assetId:'source',trackId:'visual',start:0,duration:1.5})]});
    for(const result of results) { expect(result.frames).toBe(5);expect(result.moving).toBeGreaterThan(3);expect(result.duration).toBeCloseTo(1.5,1);expect(result.size).toBeGreaterThan(1000);expect(result.width).toBe(320); }
    expect(errors).toEqual([]);
  } finally {await browser.close();await new Promise<void>(resolve=>server.close(()=>resolve()));await rm(dir,{recursive:true,force:true});}
},120000);
