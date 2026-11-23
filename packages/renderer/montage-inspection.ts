import { detectUiRegions, manualUiQuad, rectifyUiRegion, type PixelFrame, type UiRegionSelection } from "../core/ui-regions.js";
import type { EditorResources } from "./render.js";
function pixels(image:ImageBitmap,bound:number):PixelFrame{const scale=Math.min(1,bound/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(2,Math.round(image.width*scale));canvas.height=Math.max(2,Math.round(image.height*scale));const c=canvas.getContext('2d',{willReadFrequently:true})!;c.drawImage(image,0,0,canvas.width,canvas.height);return{width:canvas.width,height:canvas.height,rgba:c.getImageData(0,0,canvas.width,canvas.height).data};}
async function digest(frame:PixelFrame){const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(frame.rgba).buffer);return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');}
export async function analyzeBrowserUi(resources:EditorResources,assetId:string){
 const resource=await resources.get(assetId),image=resource.image;if(!image)throw new Error('Choose an owned still image or screenshot. Video frames must first be extracted.');
 const sample=pixels(image,384),report=detectUiRegions(sample),fingerprint=await digest(sample),canvas=document.createElement('canvas');canvas.width=sample.width;canvas.height=sample.height;const c=canvas.getContext('2d')!;c.putImageData(new ImageData(new Uint8ClampedArray(sample.rgba),sample.width,sample.height),0,0);
 for(const region of report.regions){c.strokeStyle=region.requiresReview?'#ffb347':'#32e6a1';c.lineWidth=2;c.beginPath();region.quad.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();c.stroke();c.fillStyle='#10131c';c.fillRect(region.quad[0].x,region.quad[0].y,48,16);c.fillStyle='#fff';c.font='12px sans-serif';c.fillText(region.id,region.quad[0].x+3,region.quad[0].y+12);}
 return{assetId,sourceWidth:image.width,sourceHeight:image.height,fingerprint,...report,preview:canvas.toDataURL('image/jpeg',.8)};
}
export async function rectifyBrowserUi(resources: EditorResources, assetId: string, fingerprint: string, selection: UiRegionSelection) {
  const analysis = await analyzeBrowserUi(resources, assetId);
  if (analysis.fingerprint !== fingerprint) throw new Error("Source pixels changed. Analyze the current image again.");
  const detected = typeof selection === "string" ? analysis.regions.find(region => region.id === selection) : undefined;
  if (typeof selection === "string" && !detected) throw new Error("Choose a detected region ID from this image analysis.");
  const quad = typeof selection === "string" ? detected!.quad : manualUiQuad(selection, analysis.sample);
  const regionId = typeof selection === "string" ? selection : "manual";
  const { image } = await resources.get(assetId);
  if (!image || image.width * image.height > 16_000_000) throw new Error("Use a still image up to 16 megapixels for rectification.");
  const source = pixels(image, Math.max(image.width, image.height)), result = rectifyUiRegion(source, quad, analysis.sample);
  const canvas = document.createElement("canvas");
  canvas.width = result.width;
  canvas.height = result.height;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(result.rgba), result.width, result.height), 0, 0);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Could not encode the UI crop.")), "image/png"));
  return { blob, width: result.width, height: result.height, regionId, fingerprint, sourceAssetId: assetId, reviewRequired: true, geometryWarning: detected?.requiresReview ?? false, provenance: "Screen boundary corrected with an inner inset. Inspect the derived image before use." };
}
export async function browserContactSheet(images:string[],times:number[]){
 if(!images.length||images.length>12||images.length!==times.length||images.some(src=>!/^data:image\/(jpeg|png);base64,/.test(src)))throw new Error('Use 1–12 actual PNG/JPEG frames and their times.');
 const decoded=await Promise.all(images.map(async src=>{const image=new Image();image.src=src;await image.decode();return image;})),columns=Math.min(4,images.length),tileWidth=320,tileHeight=Math.round(tileWidth*decoded[0].height/decoded[0].width),rows=Math.ceil(images.length/columns),canvas=document.createElement('canvas');canvas.width=columns*(tileWidth+12)+12;canvas.height=rows*(tileHeight+28)+12;const c=canvas.getContext('2d')!;c.fillStyle='#15171b';c.fillRect(0,0,canvas.width,canvas.height);
 decoded.forEach((image,i)=>{const x=12+i%columns*(tileWidth+12),y=12+Math.floor(i/columns)*(tileHeight+28);c.drawImage(image,x,y,tileWidth,tileHeight);c.fillStyle='#f3f6ff';c.font='13px sans-serif';c.fillText(`${i+1} · ${times[i].toFixed(2)}s`,x,y+tileHeight+17);});
 let data=canvas.toDataURL('image/jpeg',.72);if(data.length>480000)data=canvas.toDataURL('image/jpeg',.5);if(data.length>480000){const small=document.createElement('canvas');small.width=Math.round(canvas.width*.7);small.height=Math.round(canvas.height*.7);small.getContext('2d')!.drawImage(canvas,0,0,small.width,small.height);data=small.toDataURL('image/jpeg',.5);}return data;
}
