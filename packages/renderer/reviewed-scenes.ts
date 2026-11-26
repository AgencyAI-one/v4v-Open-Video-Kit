import { libraryScenePropsSchema, librarySceneAssetIds, type LibraryNode } from "../core/library-scene-props.js";
import { libraryRecipe } from "../core/reviewed-libraries.js";
import { readableColor } from "../core/color.js";
import { legibleInk } from "../core/product-style.js";
import { seededRandom } from "../core/animation.js";
import { drawEditorialScene } from "./editorial-scenes.js";
import { samplePaintedExpression } from "./vendor/painted-expressions.js";

export type LibraryMediaFrame = CanvasImageSource & { width: number; height: number };
export type LibraryTextOptions = { verticalAlign?: "middle"; singleLine?: boolean };
export type LibraryTextWriter = (text: string, x: number, y: number, width: number, height: number, size: number, align?: CanvasTextAlign, options?: LibraryTextOptions) => void;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const spring = (n: number) => 1-Math.exp(-Math.max(0,n)*7)*Math.cos(Math.max(0,n)*10);
function panel(c: CanvasRenderingContext2D, x: number,y: number,w: number,h: number,color: string,radius=12) {
  c.fillStyle=color; c.beginPath();c.roundRect(x,y,Math.max(.1,w),Math.max(.1,h),Math.max(0,Math.min(radius,w/2,h/2)));c.fill();
}
function image(c: CanvasRenderingContext2D, media: LibraryMediaFrame | undefined, x:number,y:number,w:number,h:number,cover=false) {
  if (!media?.width || !media.height) return;
  const ratio=cover?Math.max(w/media.width,h/media.height):Math.min(w/media.width,h/media.height);
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(media,x+(w-media.width*ratio)/2,y+(h-media.height*ratio)/2,media.width*ratio,media.height*ratio);c.restore();
}
function star(c:CanvasRenderingContext2D,x:number,y:number,r:number) {
  c.beginPath();for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,k=i%2?.45:1;c.lineTo(x+Math.cos(a)*r*k,y+Math.sin(a)*r*k);}c.closePath();c.fill();
}
function character(c:CanvasRenderingContext2D,x:number,y:number,size:number,time:number,emotion:string,bpm:number,accent:string,intensity:number) {
  const pose=samplePaintedExpression(emotion,time,bpm), num=(key:string,otherwise=0) => {const value=pose[key as keyof typeof pose];return typeof value==='number'?value:otherwise;};
  const u=size/10,dx=num('dx')*u*intensity,dy=num('dy')*u*intensity,sq=num('sq')*intensity;
  c.save();c.translate(x+dx,y+dy);c.rotate(num('rot')*intensity);c.scale(1+sq,Math.max(.6,1-sq));
  const tint=pose.tint==='blue'?'#789abb':pose.tint==='flush'?'#ce4b42':pose.tint==='gold'?'#e5aa55':accent;
  // Original Canvas paint surface, driven by MIT expression/body sampling.
  c.fillStyle=tint;c.strokeStyle='#302b35';c.lineWidth=Math.max(2,u*.13);c.lineJoin='round';
  c.beginPath();c.moveTo(-5*u,-7.7*u);c.lineTo(4.8*u,-8*u);c.lineTo(5.1*u,-2*u);c.lineTo(-4.9*u,-2.1*u);c.closePath();c.fill();c.stroke();
  for(let i=0;i<18;i++){c.globalAlpha=.06;c.fillStyle=i%2?'#ffffff':'#4f3030';c.fillRect((-4.6+seededRandom(31,i)*9)*u,(-7.5+seededRandom(31,i+40)*5)*u,u*.6,u*.3);}c.globalAlpha=1;
  for(const side of [-1,1]){
    panel(c,side*2.2*u-u*.55,-2.1*u,u*1.1,u*2,tint,u*.25);
    c.save();c.translate(side*4.8*u,-4*u);c.rotate(side*(.35+num(side<0?'aL':'aR')*.65*intensity));panel(c,side<0?-2*u:0,-.4*u,2*u,.9*u,tint,u*.3);c.restore();
  }
  const eyeType=Array.isArray(pose.eyes)?pose.eyes:[pose.eyes,pose.eyes];
  for(const [i,side] of [-1,1].entries()){
    const ex=side*1.65*u+num('lookX')*.3*u,ey=-5.3*u+num('lookY')*.3*u,type=eyeType[i]||'normal';c.fillStyle='#292531';c.strokeStyle='#292531';c.lineWidth=u*.2;c.beginPath();
    if(['closed','happy','squeeze'].includes(type)){c.moveTo(ex-.45*u,ey);c.quadraticCurveTo(ex,ey-(type==='happy'?.6:-.4)*u,ex+.45*u,ey);c.stroke();}
    else if(type==='heart'||type==='star'){c.fillStyle='#d64d72';star(c,ex,ey,u*.65);}
    else if(['wide','scared','shine','red'].includes(type)){c.ellipse(ex,ey,.48*u,.68*u,0,0,Math.PI*2);c.fill();c.fillStyle='#ffffff';c.beginPath();c.arc(ex-.14*u,ey-.2*u,.16*u,0,Math.PI*2);c.fill();}
    else {c.ellipse(ex,ey,.16*u,(type==='narrow'?.22:.5)*u,type==='angry'?side*.25:0,0,Math.PI*2);c.fill();}
    if(['sad','cry','scared'].includes(type)){c.strokeStyle='#527fa8';c.beginPath();c.moveTo(ex,ey+.6*u);c.lineTo(ex,ey+1.5*u);c.stroke();}
    if(['angry','red'].includes(type)){c.strokeStyle='#292531';c.beginPath();c.moveTo(ex-side*.55*u,ey-.9*u);c.lineTo(ex+side*.55*u,ey-.5*u);c.stroke();}
  }
  c.strokeStyle='#292531';c.fillStyle='#783e43';c.lineWidth=.2*u;c.beginPath();const mouth=pose.mouth||'flat';
  if(['O','open','wail','laugh','teeth'].includes(mouth)){c.ellipse(0,-3.7*u,.65*u,(mouth==='O'?.7:.45)*u,0,0,Math.PI*2);c.fill();if(mouth==='teeth')panel(c,-.5*u,-4*u,u,.25*u,'#ffffff',0);}
  else {c.moveTo(-.7*u,-3.6*u);c.quadraticCurveTo(0,(-3.6+(mouth==='frown'?-.5:mouth==='flat'?0:.55))*u,.7*u,-3.6*u);c.stroke();}
  if(pose.blush){c.globalAlpha=pose.blush*.5;c.fillStyle='#e36b75';for(const side of [-1,1]){c.beginPath();c.ellipse(side*3*u,-4.2*u,.8*u,.3*u,0,0,Math.PI*2);c.fill();}c.globalAlpha=1;}
  if(pose.emote){c.fillStyle='#efbf54';const angle=time*1.8*intensity;for(let i=0;i<3;i++){const a=angle+i*Math.PI*2/3;star(c,Math.cos(a)*5.7*u,-9.6*u+Math.sin(a)*u,u*.4);}}
  c.restore();
}

/** Deterministic Canvas scenes. Every input is schema-checked data; no script or URL is interpreted. */
export function drawReviewedScene(c:CanvasRenderingContext2D,raw:Record<string,unknown>,time:number,w:number,h:number,media:readonly LibraryMediaFrame[],write:LibraryTextWriter,theme:{background:string;foreground:string;accent:string;titleSurface?:string},seed:number,assetOrder:readonly string[]=[], textStyle?: { duration: number; font: (size: number) => string }) {
  const p=libraryScenePropsSchema.parse(raw),recipe=libraryRecipe(p.recipeId)!;
  const u=Math.min(w,h),bg=p.background||theme.background,fg=p.foreground||theme.foreground,accent=p.accent||theme.accent;
  if (recipe.renderer === "editorial" && textStyle) {
    const slots = p.assetIds.length ? p.assetIds.map(id => media[assetOrder.indexOf(id)]) : media;
    drawEditorialScene(c, p, time, textStyle.duration, w, h, slots, write, { background: bg, foreground: fg, accent, titleSurface: p.background || theme.titleSurface }, textStyle.font);
    return;
  }
  const t=p.intensity===0?0:time,enter=p.intensity===0?1:clamp(time*2),items=p.items.length?p.items:(p.title?[p.title]:[]),count=Math.max(1,items.length),family=recipe.renderer;
  const ink=(text:string,x:number,y:number,width:number,height:number,size:number,align:CanvasTextAlign='left')=>{c.fillStyle=fg;write(text,x,y,width,height,size,align);};
  if(!p.transparent)panel(c,0,0,w,h,bg,0);
  if(['collage','cutout','scrapbook','explainer','character','dialogue','beat','handwriting','messages'].includes(family)){
    c.save();c.globalAlpha=.13;c.fillStyle=fg;for(let i=0;i<300;i++){const x=seededRandom(seed,i)*w,y=seededRandom(seed,i+400)*h;c.fillRect(x,y,.8+seededRandom(seed,i+800)*2,.8);}c.restore();
  }
  const header=()=>{ink(p.title,w*.07,h*.065,w*.86,h*.15,u*.075);if(p.subtitle)ink(p.subtitle,w*.075,h*.22,w*.85,h*.09,u*.029);};
  if(['collage','cutout','scrapbook','explainer'].includes(family)){
    header();const n=Math.max(2,Math.min(6,Math.max(media.length,items.length))),cols=w>h?3:2,rows=Math.ceil(n/cols);
    for(let i=0;i<n;i++){
      const e=p.intensity===0?1:clamp((t-i*.17)*2),cw=w*.84/cols,ch=h*.56/rows,cx=w*.08+(i%cols+.5)*cw,cy=h*.36+(Math.floor(i/cols)+.5)*ch;
      c.save();c.translate(cx+(1-e)*(i%2?1:-1)*w*.3,cy);c.rotate((seededRandom(seed,i+9)-.5)*.2*(family==='cutout'?2:1));c.globalAlpha*=e;
      panel(c,-cw*.45,-ch*.43,cw*.9,ch*.86,i%2?'#f3e7c7':'#ffffff',family==='scrapbook'?u*.025:1);c.strokeStyle=accent;c.lineWidth=u*.008;c.strokeRect(-cw*.45,-ch*.43,cw*.9,ch*.86);
      image(c,media[i%Math.max(1,media.length)],-cw*.4,-ch*.36,cw*.8,ch*.55,true);
      if(!media.length){c.fillStyle=accent;for(let k=0;k<25;k++){const x=(k%5-2)*cw*.12,y=(Math.floor(k/5)-2)*ch*.09;c.beginPath();c.arc(x,y,Math.max(1,u*.006),0,Math.PI*2);c.fill();}}
      c.fillStyle=readableColor(i%2?'#f3e7c7':'#ffffff',fg,bg);write(items[i%count]||'',-cw*.38,ch*.21,cw*.76,ch*.16,u*.029);c.restore();
    }
  } else if(['continuous','orbit','features','steps'].includes(family)){
    header();const n=Math.max(1,Math.min(8,Math.max(items.length,media.length))),phase=Math.min(n-1,Math.max(0,t*.42));
    const cards=Array.from({length:n},(_,i)=>{const angle=(i/n)*Math.PI*2-t*.35;return {i,depth:Math.sin(angle),angle};});if(family==='orbit')cards.sort((a,b)=>a.depth-b.depth);
    for(const {i,depth,angle} of cards){
      const circular=family==='orbit',scale=circular?.64+.28*(depth+1)/2:1,cw=(w>h?w*.34:w*.74)*scale,ch=h*.46*scale;
      const cx=circular?w*.5+Math.cos(angle)*w*.3:w*.5+(i-phase)*(cw+w*.13),cy=circular?h*.61+depth*h*.055:h*.6;
      c.save();c.translate(cx,cy);c.globalAlpha*=enter*(circular?.55+.45*(depth+1)/2:1);panel(c,-cw/2,-ch/2,cw,ch,bg,u*.025);c.strokeStyle=accent;c.lineWidth=u*.006;c.strokeRect(-cw/2,-ch/2,cw,ch);
      image(c,media[i%Math.max(1,media.length)],-cw*.44,-ch*.4,cw*.88,ch*.62);if(!media.length){c.fillStyle=accent;star(c,0,-ch*.1,u*.08*scale);}
      ink(items[i%count]||p.title,-cw*.42,ch*.24,cw*.84,ch*.18,u*.04*scale,'center');c.restore();
    }
  } else if (family === "carousel") {
    ink(p.title, w * .08, h * .047, w * .84, h * .215, u * .092, "center");
    const count = Math.min(8, Math.max(media.length, p.items.length, 1));
    const cursor = (t * .43) % count, active = Math.floor(cursor), phase = cursor - active;
    const wide = w / h >= 1.3, center = w / 2, cardWidth = w * (wide ? .58 : .79);
    const top = p.title ? h * .268 : h * .125;
    const cardHeight = h * (p.subtitle ? .75 : .85) - top;
    const cards = count === 1 ? [0] : count === 2 ? [active, (active + 1) % count] : [(active + count - 1) % count, active, (active + 1) % count];
    const depthAt = (index: number) => {
      const offset = index === active ? 0 : index === (active + 1) % count ? 1 : -1;
      return offset - phase;
    };
    cards.sort((a, b) => Math.abs(depthAt(b)) - Math.abs(depthAt(a)));
    c.save();
    c.beginPath();
    c.rect(0, top, w, cardHeight);
    c.clip();
    for (const index of cards) {
      const offset = count === 1 ? 0 : depthAt(index);
      const near = 1 - Math.min(1, Math.abs(offset));
      const width = cardWidth * (.71 + near * .29), height = cardHeight * (.75 + near * .25);
      const x = center + offset * w * .30 - width / 2, y = top + (cardHeight - height) / 2;
      const label = p.items[index];
      panel(c, x, y, width, height, fg, u * .035);
      c.save();
      c.clip();
      const labelHeight = label ? height * .23 : 0;
      const asset = media[index % Math.max(1, media.length)];
      if (asset) image(c, asset, x, y, width, height - labelHeight, true);
      else { c.fillStyle = accent; star(c, x + width / 2, y + height * .43, u * .08); }
      if (label) {
        c.fillStyle = legibleInk(fg, bg);
        write(label, x + width * .07, y + height - labelHeight * .82, width * .86, labelHeight * .7, u * .046, "center");
      }
      c.restore();
    }
    c.restore();
    if (p.subtitle) ink(p.subtitle, w * .08, h * .80, w * .84, h * .145, u * .054, "center");
  } else if (family === "spring") {
    ink(p.title, w * .07, h * .048, w * .86, h * .163, u * .083, "center");
    if (p.subtitle) ink(p.subtitle, w * .075, h * .211, w * .85, h * .09, u * .047, "center");
    const n = Math.min(6, Math.max(1, p.items.length, media.length));
    const columns = Math.min(n, w / h > 1.30 ? 3 : w / h >= .86 ? 2 : 1);
    const rows = Math.ceil(n / columns), margin = w * .055;
    const top = h * (p.subtitle ? .327 : p.title ? .243 : .08);
    const gapX = w * .025, gapY = h * .024;
    const cw = (w - margin * 2 - (columns - 1) * gapX) / columns;
    const ch = (h * .95 - top - (rows - 1) * gapY) / rows;
    for (let i = 0; i < n; i++) {
      const k = p.intensity === 0 ? 1 : spring((t - i * .13) * 1.5);
      if (k <= 0) continue;
      const x = margin + (i % columns) * (cw + gapX), y = top + Math.floor(i / columns) * (ch + gapY);
      const color = i % 2 ? accent : fg, asset = media[i], item = p.items[i];
      c.save();
      c.beginPath();
      c.rect(x, y, cw, ch);
      c.clip();
      c.globalAlpha *= clamp(k);
      c.translate(x + (1 - clamp(k)) * cw * .18, y);
      panel(c, 0, 0, cw, ch, color, u * .027);
      const side = Boolean(asset && item && ch < cw * .45);
      let textX = cw * .067, textY = ch * .22, textW = cw * .866, textH = ch * .62;
      if (asset) {
        if (side) {
          image(c, asset, cw * .05, ch * .1, cw * .37, ch * .8, true);
          textX = cw * .47;
          textW = cw * .46;
        } else {
          image(c, asset, cw * .045, ch * .055, cw * .91, ch * (item ? .55 : .89), true);
          textY = ch * .655;
          textH = ch * .29;
        }
      }
      c.fillStyle = legibleInk(color, bg);
      if (item) write(item, textX, textY, textW, textH, u * .05, "center");
      c.restore();
    }
  } else if(family==='particles'||family==='aurora'){
    c.save();c.globalCompositeOperation='screen';
    for(let i=0;i<(family==='particles'?48:7);i++){
      const x=(seededRandom(seed,i)+.08*Math.sin(t*.32+i))*w,y=(seededRandom(seed,i+100)+.12*Math.cos(t*.23+i))*h;
      const r=family==='particles'?u*(.008+seededRandom(seed,i+200)*.025):u*(.25+i*.04),g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,accent.slice(0,7)+(family==='particles'?'ff':'70'));g.addColorStop(1,accent.slice(0,7)+'00');c.fillStyle=g;c.beginPath();c.ellipse(x,y,r,family==='aurora'?r*.36:r,Math.sin(t*.2+i)*.6,0,Math.PI*2);c.fill();
    }c.restore();ink(p.title,w*.08,h*.35,w*.84,h*.28,u*.085,'center');if(p.subtitle)ink(p.subtitle,w*.13,h*.68,w*.74,h*.15,u*.055,'center');
  } else if(['character','dialogue','beat'].includes(family)){
    header();if(family==='dialogue'){character(c,w*.27,h*.82,u*.3,t,p.emotion,p.tempo,accent,p.intensity);character(c,w*.73,h*.82,u*.3,t+.2,p.emotion2,p.tempo,'#88aeb5',p.intensity);}
    else character(c,w*.5,h*.84,u*.53,t,p.emotion,p.tempo,accent,p.intensity);
    if(family==='beat'){c.fillStyle=accent;for(let i=0;i<8;i++){const phase=(t*p.tempo/60+i/8)%1;c.globalAlpha=(1-phase)*.6;c.beginPath();c.arc(w*(.08+i*.12),h*(.44-phase*.18),u*.008*(1+phase),0,Math.PI*2);c.fill();}c.globalAlpha=1;}
    if(p.items.length){const line=items[Math.floor(t*.5)%items.length];panel(c,w*.14,h*.32,w*.72,h*.13,'#fff8e9',u*.025);c.fillStyle=readableColor('#fff8e9',fg,bg);write(line,w*.19,h*.345,w*.62,h*.075,u*.032,'center');}
  } else if(family==='paired'){
    header();for(let i=0;i<2;i++){const cw=w*.37,ch=h*.55,x=w*(.09+i*.46),y=h*.35,scale=.92+.08*enter;c.save();c.translate(x+cw/2,y+ch/2);c.scale(scale,scale);panel(c,-cw/2,-ch/2,cw,ch,fg,u*.035);image(c,media[i],-cw*.45,-ch*.45,cw*.9,ch*.9);c.restore();}
  } else if(['website','code','presenter'].includes(family)){
    header();const portrait=family==='presenter',x=portrait?w*.26:w*.08,y=h*.35,mw=portrait?w*.48:w*.84,mh=h*.48;
    c.save();c.translate(w*.5,h*.6);c.scale(.92+.08*enter,.92+.08*enter);c.translate(-w*.5,-h*.6);panel(c,x-u*.012,y-u*.035,mw+u*.024,mh+u*.048,fg,portrait?u*.2:u*.022);image(c,media[0],x,y,mw,mh,portrait);c.restore();
    if(family==='code'&&p.items.length){panel(c,w*.04,h*.44,w*.42,h*.34,bg,u*.016);ink(items.join('\n'),w*.065,h*.47,w*.36,h*.28,u*.026);}
    if(portrait){panel(c,w*.12,h*.79,w*.76,h*.12,accent,u*.015);c.fillStyle=bg;write(p.items[0]||p.title,w*.16,h*.815,w*.68,h*.065,u*.034,'center');}
  } else if(family==='painting'){
    const asset=media[0];if(asset){c.save();c.beginPath();for(let i=0;i<32;i++){const visibility=clamp(t*1.2-i/25),y=i*h/32; c.rect(0,y,w*visibility,h/32+1);}c.clip();image(c,asset,0,0,w,h,true);c.restore();}
    if(p.title)ink(p.title,w*.07,h*.78,w*.86,h*.15,u*.065);
  } else if(family==='handwriting'){
    const text=p.title+(p.subtitle?'\n'+p.subtitle:''),shown=p.intensity===0?text:text.slice(0,Math.floor(t*18));ink(shown,w*.12,h*.25,w*.76,h*.48,u*.065);
    c.strokeStyle=accent;c.lineWidth=u*.009;c.beginPath();const length=clamp(t*.35);c.moveTo(w*.12,h*.77);c.quadraticCurveTo(w*.5,h*.74,w*(.12+.76*length),h*.77);c.stroke();
  } else if(family==='captions'){
    if(media[0]){c.save();c.globalAlpha=.3;image(c,media[0],0,0,w,h,true);c.restore();}
    const words=p.items.length?p.items:p.title.split(/\s+/).filter(Boolean),active=Math.max(0,Math.floor(t*p.tempo/60)%Math.max(1,words.length));
    for(let i=0;i<words.length;i++){const distance=i-active,scale=distance===0?1.12:.75;c.save();c.translate(w*.5,h*.5+distance*u*.13);c.scale(scale,scale);c.globalAlpha*=Math.max(0,1-Math.abs(distance)*.28);c.fillStyle=distance===0?accent:fg;write(words[i],-w*.43,-u*.065,w*.86,u*.13,u*.09,'center');c.restore();}
  } else if(family==='score'){
    header();const words=(p.items.length?p.items:[p.title]).join(' ').split(/\s+/).slice(0,72),active=Math.floor(t*p.tempo/60)%Math.max(1,words.length),cols=w>h?6:4;
    for(let i=0;i<words.length;i++){const cw=w*.84/cols,x=w*.08+i%cols*cw,y=h*.36+Math.floor(i/cols)*u*.07;if(y>h*.9)break;if(i===active)panel(c,x,y,cw*.92,u*.06,accent,3);c.fillStyle=i===active?bg:fg;write(words[i],x+u*.008,y+u*.009,cw*.86,u*.04,u*.026);}
  } else if(family==='messages'){
    header();for(let i=0;i<Math.min(5,items.length);i++){const k=p.intensity===0?1:clamp((t-i*.35)*2),cw=w*.72,x=i%2?w*.22:w*.06,y=h*.36+i*h*.105;c.save();c.globalAlpha*=k;panel(c,x+(1-k)*w*.2,y,cw,h*.085,i%2?accent:fg,u*.02);c.fillStyle=bg;write(items[i],x+u*.025,y+h*.015,cw-u*.05,h*.06,u*.026);c.restore();}
  } else if(family==='profile'){
    const k=p.intensity===0?1:spring(t),cw=w*.82,ch=h*.55;c.save();c.translate(w*.5,h*.5);c.rotate((1-k)*-.15);c.scale(Math.max(.01,k),Math.max(.01,k));panel(c,-cw/2,-ch/2,cw,ch,fg,u*.035);image(c,media[0],-cw*.4,-ch*.32,cw*.27,ch*.47,true);c.fillStyle=bg;write(p.title,-cw*.04,-ch*.3,cw*.44,ch*.23,u*.06);write(p.subtitle,-cw*.04,ch*.02,cw*.44,ch*.2,u*.027);c.fillStyle=readableColor(fg,accent,bg);write(items[0]||'',-cw*.4,ch*.3,cw*.8,ch*.12,u*.025);c.restore();
  } else if(family==='data'){
    header();const values=p.values||[],max=Math.max(1,...values);for(let i=0;i<values.length;i++){const bh=h*.42*(values[i]/max)*enter,bw=w*.8/Math.max(1,values.length),x=w*.1+i*bw;panel(c,x,h*.8-bh,bw*.7,bh,accent,3);ink(String(values[i]),x,h*.8-bh-u*.04,bw*.7,u*.035,u*.028,'center');if(items[i])ink(items[i],x,h*.82,bw*.7,h*.07,u*.023,'center');}ink(p.source||'',w*.08,h*.93,w*.84,h*.04,u*.018);
  } else if(family==='launch'){
    const phase=(t*.25)%3,zoom=1+.12*Math.sin(t*.6)*p.intensity;c.save();c.translate(w/2,h/2);c.scale(zoom,zoom);c.translate(-w/2,-h/2);c.globalAlpha*=enter;for(let i=0;i<5;i++){const a=t*.12+i*Math.PI/2.5;c.strokeStyle=accent;c.lineWidth=u*.004;c.beginPath();c.ellipse(w*.5,h*.52,w*(.22+i*.04),h*.18,a,0,Math.PI*2);c.stroke();}image(c,media[Math.floor(phase)%Math.max(1,media.length)],w*.26,h*.37,w*.48,h*.3);ink(p.title,w*.06,h*.12,w*.88,h*.2,u*.1,'center');ink(items[Math.floor(phase)%count]||p.subtitle,w*.12,h*.77,w*.76,h*.12,u*.04,'center');c.restore();
  } else if(family==='custom') { if(!p.nodes.length) header(); }
  for(const node of p.nodes) drawNode(c,node,t,w,h,p.intensity,media,assetOrder.length?assetOrder:librarySceneAssetIds(p),write);
}
function drawNode(c:CanvasRenderingContext2D,node:LibraryNode,time:number,w:number,h:number,intensity:number,media:readonly LibraryMediaFrame[],assetIds:readonly string[],write:LibraryTextWriter) {
  const local=Math.max(0,time-node.delay),phase=local/node.period*Math.PI*2,entry=intensity===0?1:clamp(local*3),k=node.motion==='spring'?spring(local*2):entry;
  let x=node.x*w,y=node.y*h;
  if(node.motion==='float')y+=Math.sin(phase)*node.amount*h*intensity;
  if(node.motion==='orbit'){x+=Math.cos(phase)*node.amount*w*intensity;y+=Math.sin(phase)*node.amount*h*intensity;}
  if(node.motion==='pan')x+=(clamp(local/node.period)-.5)*node.amount*w*intensity;
  const nw=node.width*w,nh=node.height*h;c.save();c.translate(x+nw/2,y+nh/2);c.rotate(node.rotation*Math.PI/180);
  c.globalAlpha*=node.opacity*(node.motion==='still'?1:entry);const scale=node.motion==='pulse'?1+Math.sin(phase)*node.amount*intensity:node.motion==='spring'?Math.max(.01,k):1;c.scale(scale,scale);c.translate(-nw/2,-nh/2);c.fillStyle=node.fill;c.strokeStyle=node.stroke||node.fill;c.lineWidth=node.strokeWidth;
  if(node.kind==='rect'){c.beginPath();c.roundRect(0,0,nw,nh,Math.min(nw,nh)*node.radius);c.fill();if(node.strokeWidth)c.stroke();}
  else if(node.kind==='ellipse'){c.beginPath();c.ellipse(nw/2,nh/2,nw/2,nh/2,0,0,Math.PI*2);c.fill();if(node.strokeWidth)c.stroke();}
  else if(node.kind==='line'){c.beginPath();c.moveTo(0,0);c.lineTo(nw,nh);c.stroke();}
  else if(node.kind==='text')write(node.text||'',0,0,nw,nh,Math.min(nw*.12,nh*.6));
  else if(node.kind==='image')image(c,media[assetIds.indexOf(node.assetId||'')],0,0,nw,nh);
  else if(node.kind==='polygon'){c.beginPath();for(let i=0;i<(node.points?.length||0);i+=2)c.lineTo(node.points![i]*nw,node.points![i+1]*nh);c.closePath();c.fill();if(node.strokeWidth)c.stroke();}
  c.restore();
}
