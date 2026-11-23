export type PixelFrame={width:number;height:number;rgba:Uint8ClampedArray|Uint8Array};
export type UiPoint={x:number;y:number};
export type UiRegion={id:string;quad:[UiPoint,UiPoint,UiPoint,UiPoint];confidence:number;areaFraction:number;requiresReview:boolean};
function validate(frame:PixelFrame,maxPixels=32_000_000){if(!Number.isInteger(frame.width)||!Number.isInteger(frame.height)||frame.width<2||frame.height<2||frame.width*frame.height>maxPixels||frame.rgba.length!==frame.width*frame.height*4)throw new Error("Provide a bounded decoded RGBA image.");}
const distance=(a:UiPoint,b:UiPoint)=>Math.hypot(a.x-b.x,a.y-b.y);
function order(points:UiPoint[]):[UiPoint,UiPoint,UiPoint,UiPoint]{const cx=points.reduce((s,p)=>s+p.x,0)/4,cy=points.reduce((s,p)=>s+p.y,0)/4;points.sort((a,b)=>Math.atan2(a.y-cy,a.x-cx)-Math.atan2(b.y-cy,b.x-cx));const first=points.reduce((best,p,i)=>p.x+p.y<points[best].x+points[best].y?i:best,0);return [...points.slice(first),...points.slice(0,first)] as [UiPoint,UiPoint,UiPoint,UiPoint];}
function area(points:UiPoint[]){return Math.abs(points.reduce((sum,p,i)=>sum+p.x*points[(i+1)%4].y-p.y*points[(i+1)%4].x,0))/2;}
/** Bounded edge/Hough detector; candidates are measured geometry, never a claim to understand UI. */
export function detectUiRegions(frame:PixelFrame):{regions:UiRegion[];sample:{width:number;height:number};limitations:string}{
 validate(frame,640*640);const{width:w,height:h,rgba}=frame,gray=new Float32Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=rgba[i*4]*.2126+rgba[i*4+1]*.7152+rgba[i*4+2]*.0722;
 const diagonal=Math.ceil(Math.hypot(w,h)),bins=diagonal*2+1,angles=36,votes=new Uint16Array(angles*bins),cos=Array.from({length:angles},(_,i)=>Math.cos(i*Math.PI/angles)),sin=Array.from({length:angles},(_,i)=>Math.sin(i*Math.PI/angles));
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,gx=-gray[i-w-1]-2*gray[i-1]-gray[i+w-1]+gray[i-w+1]+2*gray[i+1]+gray[i+w+1],gy=-gray[i-w-1]-2*gray[i-w]-gray[i-w+1]+gray[i+w-1]+2*gray[i+w]+gray[i+w+1];if(Math.hypot(gx,gy)<100)continue;let angle=Math.atan2(gy,gx);if(angle<0)angle+=Math.PI;if(angle>=Math.PI)angle-=Math.PI;const center=Math.round(angle/Math.PI*angles)%angles;for(const shift of [-1,0,1]){const a=(center+shift+angles)%angles,r=Math.round(x*cos[a]+y*sin[a])+diagonal;if(r>=0&&r<bins)votes[a*bins+r]++;}}
 type Line={angle:number;rho:number;votes:number};const peaks:Line[]=[];
 for(let a=0;a<angles;a++)for(let r=0;r<bins;r++)if(votes[a*bins+r]>=Math.min(w,h)*.17)peaks.push({angle:a,rho:r-diagonal,votes:votes[a*bins+r]});
 peaks.sort((a,b)=>b.votes-a.votes);const lines:Line[]=[];for(const peak of peaks){if(lines.some(line=>Math.min(Math.abs(line.angle-peak.angle),angles-Math.abs(line.angle-peak.angle))<=1&&Math.abs(line.rho-peak.rho)<Math.min(w,h)*.035))continue;lines.push(peak);if(lines.length===16)break;}
 const intersect=(a:Line,b:Line):UiPoint|undefined=>{const det=cos[a.angle]*sin[b.angle]-sin[a.angle]*cos[b.angle];if(Math.abs(det)<.65)return;return{x:(a.rho*sin[b.angle]-sin[a.angle]*b.rho)/det,y:(cos[a.angle]*b.rho-a.rho*cos[b.angle])/det};};
 const pairs:Array<[Line,Line]>=[];for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){const da=Math.abs(lines[i].angle-lines[j].angle);if(Math.min(da,angles-da)<=2&&Math.abs(lines[i].rho-lines[j].rho)>Math.min(w,h)*.12)pairs.push([lines[i],lines[j]]);}
 const candidates:Array<Omit<UiRegion,'id'>>=[];
 for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){const p=[intersect(pairs[i][0],pairs[j][0]),intersect(pairs[i][0],pairs[j][1]),intersect(pairs[i][1],pairs[j][0]),intersect(pairs[i][1],pairs[j][1])];if(p.some(q=>!q||q.x<0||q.y<0||q.x>w-1||q.y>h-1))continue;const quad=order(p as UiPoint[]),fraction=area(quad)/(w*h);if(fraction<.04||fraction>.94)continue;const edges=quad.map((q,k)=>distance(q,quad[(k+1)%4]));if(Math.min(...edges)<Math.min(w,h)*.12)continue;const support=(pairs[i][0].votes+pairs[i][1].votes+pairs[j][0].votes+pairs[j][1].votes)/edges.reduce((s,e)=>s+e,0),confidence=Math.min(.97,.4+Math.min(.57,support*.58));candidates.push({quad,areaFraction:fraction,confidence,requiresReview:confidence<.85});}
 candidates.sort((a,b)=>b.confidence-a.confidence||b.areaFraction-a.areaFraction);const selected:typeof candidates=[];
 for(const candidate of candidates){if(selected.some(prior=>Math.abs(prior.areaFraction-candidate.areaFraction)<.04&&prior.quad.every((p,i)=>distance(p,candidate.quad[i])<Math.min(w,h)*.08)))continue;selected.push(candidate);if(selected.length===8)break;}
 return{regions:selected.map((r,i)=>({...r,id:`ui-${i+1}`,requiresReview:r.requiresReview||i===0&&Boolean(selected[1]&&Math.abs(selected[1].confidence-r.confidence)<.04)})),sample:{width:w,height:h},limitations:"Measured card/screen boundaries only. Store art, shadows, rounded cards, low contrast or overlapping mockups may be ambiguous. Choose a detected region, inspect the rectified output and ask for a clean source if boundaries are unreliable. No semantic language/UI authenticity claim."};
}
/** Inverse projective mapping from an inset unit square; no caller-provided code or shell. */
export function rectifyUiRegion(frame:PixelFrame,quad:UiRegion['quad'],sample:{width:number;height:number},maxSize=1600):PixelFrame{
 validate(frame);if(sample.width<2||sample.height<2||!Number.isInteger(maxSize)||maxSize<64||maxSize>2048)throw new Error("Invalid rectification dimensions.");
 const q=quad.map(p=>({x:p.x/sample.width*frame.width,y:p.y/sample.height*frame.height}));if(q.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>=frame.width||p.y>=frame.height)||area(q)<16)throw new Error("Detected region is outside this image or degenerate.");
 const [tl,tr,br,bl]=q,dx1=tr.x-br.x,dx2=bl.x-br.x,dx3=tl.x-tr.x+br.x-bl.x,dy1=tr.y-br.y,dy2=bl.y-br.y,dy3=tl.y-tr.y+br.y-bl.y,den=dx1*dy2-dx2*dy1;if(Math.abs(den)<1e-8)throw new Error("Cannot rectify a degenerate region.");
 const g=(dx3*dy2-dx2*dy3)/den,k=(dx1*dy3-dx3*dy1)/den,a=tr.x-tl.x+g*tr.x,b=bl.x-tl.x+k*bl.x,c=tl.x,d=tr.y-tl.y+g*tr.y,e=bl.y-tl.y+k*bl.y,f=tl.y;
 const originalWidth=(distance(tl,tr)+distance(bl,br))/2,originalHeight=(distance(tl,bl)+distance(tr,br))/2,scale=Math.min(1,maxSize/Math.max(originalWidth,originalHeight)),width=Math.max(2,Math.round(originalWidth*scale)),height=Math.max(2,Math.round(originalHeight*scale)),rgba=new Uint8ClampedArray(width*height*4),inset=Math.min(.06,Math.max(.015,3/Math.min(originalWidth,originalHeight)));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){const u=inset+(1-2*inset)*x/(width-1),v=inset+(1-2*inset)*y/(height-1),z=g*u+k*v+1;if(Math.abs(z)<1e-8)throw new Error("Invalid projective coordinates.");const sx=(a*u+b*v+c)/z,sy=(d*u+e*v+f)/z;if(sx<0||sy<0||sx>frame.width-1||sy>frame.height-1)throw new Error("Rectification would read outside the source.");const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;for(let ch=0;ch<4;ch++){const p=(iy*frame.width+ix)*4+ch,right=(iy*frame.width+Math.min(frame.width-1,ix+1))*4+ch,down=(Math.min(frame.height-1,iy+1)*frame.width+ix)*4+ch,diagonal=(Math.min(frame.height-1,iy+1)*frame.width+Math.min(frame.width-1,ix+1))*4+ch;rgba[(y*width+x)*4+ch]=frame.rgba[p]*(1-fx)*(1-fy)+frame.rgba[right]*fx*(1-fy)+frame.rgba[down]*(1-fx)*fy+frame.rgba[diagonal]*fx*fy;}}
 return{width,height,rgba};
}
export function detectSampledSceneCuts(frames:Array<{time:number;pixels:PixelFrame}>,threshold=.32,minShot=.5){
 if(frames.length<2||frames.length>2400||threshold<.05||threshold>.9||minShot<.1||minShot>10)throw new Error("Provide 2–2400 bounded scene samples and valid thresholds.");
 const cuts:Array<{time:number;score:number}>=[];let last=-Infinity;
 for(let i=1;i<frames.length;i++){const a=frames[i-1],b=frames[i];validate(a.pixels,160*90);validate(b.pixels,160*90);if(b.time<=a.time||a.pixels.width!==b.pixels.width||a.pixels.height!==b.pixels.height)throw new Error("Scene samples need matching dimensions and increasing times.");let delta=0;const histA=new Uint32Array(48),histB=new Uint32Array(48),n=a.pixels.width*a.pixels.height;for(let p=0;p<n;p++)for(let ch=0;ch<3;ch++){const av=a.pixels.rgba[p*4+ch],bv=b.pixels.rgba[p*4+ch];delta+=Math.abs(av-bv);histA[ch*16+(av>>4)]++;histB[ch*16+(bv>>4)]++;}let hd=0;for(let j=0;j<48;j++)hd+=Math.abs(histA[j]-histB[j]);const score=Math.max(delta/(n*3*255),hd/(n*6)*.8);if(score>=threshold&&b.time-last>=minShot){cuts.push({time:b.time,score});last=b.time;}}
 return{cuts,precisionSeconds:Math.max(...frames.slice(1).map((f,i)=>f.time-frames[i].time)),method:"sampled RGB histogram and pixel difference",limitations:"Candidate shot changes, not semantic scene understanding. Fast motion/lighting can trigger candidates; sampled analysis may miss brief cuts."};
}

/** Confirmed normalized corners ordered top-left, top-right, bottom-right, bottom-left. */
export function manualUiQuad(corners: readonly number[], sample: { width: number; height: number }): UiRegion["quad"] {
  if (corners.length !== 8 || corners.some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
    throw new Error("Supply four screen corners in normalized source coordinates.");
  }
  const points = [0, 2, 4, 6].map(index => ({ x: corners[index] * (sample.width - 1), y: corners[index + 1] * (sample.height - 1) })) as UiRegion["quad"];
  if (points.some((a, i) => {
    const b = points[(i + 1) % 4], c = points[(i + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 4;
  })) throw new Error("Choose four distinct clockwise corners of a convex screen.");
  return points;
}

export type UiRegionSelection = string | readonly number[];
