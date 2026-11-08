import { seededRandom } from "../core/animation.js";
import type { ClipEffect } from "../core/creative-schema.js";
export const reviewedRasterEffect = (id:string) => ["halftone","paper-texture","rgb-split","bloom","ink-outline"].includes(id);

/** Original bounded pixel treatments. Only owned decoded pixels enter this path. */
export function applyReviewedEffects(canvas:HTMLCanvasElement,effects:readonly ClipEffect[],seed:number) {
  const c=canvas.getContext('2d')!,w=canvas.width,h=canvas.height;
  for(const effect of effects){
    if(!effect.enabled||!effect.amount||!reviewedRasterEffect(effect.id))continue;
    const source=document.createElement('canvas');source.width=w;source.height=h;source.getContext('2d')!.drawImage(canvas,0,0);
    c.save();
    if(effect.id==='paper-texture'){
      c.globalCompositeOperation='source-atop';c.globalAlpha=effect.amount*.18;
      for(let i=0;i<1800;i++){c.fillStyle=i%2?'#ffffff':'#604c35';c.fillRect(seededRandom(seed,i)*w,seededRandom(seed,i+1800)*h,Math.max(1,w/700),Math.max(1,h/700));}
    } else if(effect.id==='rgb-split'){
      c.globalCompositeOperation='screen';c.globalAlpha=.6;c.filter='sepia(1) saturate(8) hue-rotate(300deg)';c.drawImage(source,effect.amount,0);c.filter='sepia(1) saturate(8) hue-rotate(140deg)';c.drawImage(source,-effect.amount,0);
    } else if(effect.id==='bloom'){
      c.globalCompositeOperation='screen';c.globalAlpha=effect.amount*.65;c.filter=`blur(${Math.max(2,Math.min(w,h)*.018)}px) brightness(1.4)`;c.drawImage(source,0,0);
    } else {
      const sample=document.createElement('canvas'),size=effect.id==='halftone'?80:110;sample.width=Math.max(1,Math.round(w/Math.max(w,h)*size));sample.height=Math.max(1,Math.round(h/Math.max(w,h)*size));
      const sc=sample.getContext('2d',{willReadFrequently:true})!;sc.drawImage(source,0,0,sample.width,sample.height);const pixels=sc.getImageData(0,0,sample.width,sample.height).data,dx=w/sample.width,dy=h/sample.height;
      c.globalCompositeOperation='source-atop';c.globalAlpha=effect.amount;
      if(effect.id==='halftone'){c.fillStyle='#fff8e9';c.fillRect(0,0,w,h);c.fillStyle='#242231';}
      const light=(x:number,y:number)=>{const i=(Math.max(0,Math.min(sample.height-1,y))*sample.width+Math.max(0,Math.min(sample.width-1,x)))*4;return (pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722)/255;};
      for(let y=0;y<sample.height;y++)for(let x=0;x<sample.width;x++){
        if(effect.id==='halftone'){const radius=Math.min(dx,dy)*.65*Math.sqrt(1-light(x,y));if(radius>.2){c.beginPath();c.arc((x+.5)*dx,(y+.5)*dy,radius,0,Math.PI*2);c.fill();}}
        else {const edge=Math.abs(light(x+1,y)-light(x-1,y))+Math.abs(light(x,y+1)-light(x,y-1));if(edge>.12){c.fillStyle=`rgba(18,20,29,${Math.min(1,edge)})`;c.fillRect(x*dx,y*dy,dx+1,dy+1);}}
      }
    }
    c.restore();
    if(effect.id==='rgb-split'||effect.id==='bloom'){c.save();c.filter='none';c.globalCompositeOperation='destination-in';c.drawImage(source,0,0);c.restore();}
  }
}
