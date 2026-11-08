import { getFragSource } from "./vendor/hyperframes-shaders.js";
import { vertSrc } from "./vendor/hyperframes-shader-common.js";
import { REVIEWED_SHADER_IDS } from "../core/reviewed-libraries-data.js";
import type { EditorTransition } from "../core/creative-schema.js";

type GpuState = { canvas: HTMLCanvasElement; gl: WebGLRenderingContext; textures: WebGLTexture[]; buffer: WebGLBuffer; programs: Map<string, WebGLProgram> };
// One bounded context per renderer document, shared synchronously across frames.
// Timeline JSON cannot provide source code or select a program outside this list.
let state: GpuState | undefined;
export const reviewedShaderTransition = (id: string) => REVIEWED_SHADER_IDS.some(known => known === id);
export const requiresRasterTransition = (id: string) => reviewedShaderTransition(id) || id === "brush-wipe" || id === "paper-tear" || id === "pixelate";
function gpu(): GpuState {
  if (state && !state.gl.isContextLost()) return state;
  const canvas = document.createElement("canvas"), gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
  if (!gl) throw new Error("These reviewed shader transitions require WebGL. Choose a native transition on this device.");
  const buffer = gl.createBuffer(); if (!buffer) throw new Error("Could not allocate the transition buffer.");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
  const textures = [0,1].map(() => { const texture = gl.createTexture(); if (!texture) throw new Error("Could not allocate transition textures."); return texture; });
  return state = { canvas, gl, buffer, textures, programs: new Map() };
}
function shader(gl: WebGLRenderingContext, type: number, source: string) {
  const result = gl.createShader(type); if (!result) throw new Error("Could not allocate a reviewed shader.");
  gl.shaderSource(result, source); gl.compileShader(result);
  if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) { gl.deleteShader(result); throw new Error("This device could not compile the reviewed transition."); }
  return result;
}
export function compositeReviewedShader(c: CanvasRenderingContext2D, from: HTMLCanvasElement, to: HTMLCanvasElement, transition: EditorTransition, progress: number) {
  if (!reviewedShaderTransition(transition.kind)) throw new Error("Unknown reviewed transition.");
  const p = Math.max(0, Math.min(1, progress));
  if (p === 0 || p === 1) { c.drawImage(p === 0 ? from : to, 0, 0); return; }
  const w = from.width, h = from.height;
  if (w > 4096 || h > 4096 || w*h > 16_777_216) throw new Error("Reviewed shader output is limited to 4096 pixels per side.");
  const { gl, canvas, buffer, textures, programs } = gpu();
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  let program = programs.get(transition.kind);
  if (!program) {
    const source = getFragSource(transition.kind.slice(3)).replace(/void main\(\)/,"void reviewedMain()") + "void main(){reviewedMain();gl_FragColor.a=max(texture2D(u_from,v_uv).a,texture2D(u_to,v_uv).a);}";
    const vertex = shader(gl, gl.VERTEX_SHADER, vertSrc), fragment = shader(gl, gl.FRAGMENT_SHADER, source);
    program = gl.createProgram() || undefined; if (!program) throw new Error("Could not allocate the transition program.");
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program); gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); throw new Error("This device cannot link the reviewed transition."); }
    programs.set(transition.kind, program);
  }
  gl.useProgram(program); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const attribute = gl.getAttribLocation(program, "a_pos"); gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
  for (let i = 0; i < 2; i++) {
    gl.activeTexture(gl.TEXTURE0+i); gl.bindTexture(gl.TEXTURE_2D, textures[i]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i === 0 ? from : to);
    gl.uniform1i(gl.getUniformLocation(program, i === 0 ? "u_from" : "u_to"), i);
  }
  const accent = transition.accent || "#52c4e8", rgb = [1,3,5].map(offset => parseInt(accent.slice(offset,offset+2),16)/255);
  gl.uniform3f(gl.getUniformLocation(program, "u_accent"), rgb[0],rgb[1],rgb[2]);
  gl.uniform3f(gl.getUniformLocation(program, "u_accent_dark"), rgb[0]*.2,rgb[1]*.2,rgb[2]*.2);
  gl.uniform3f(gl.getUniformLocation(program, "u_accent_bright"), .5+rgb[0]*.5,.5+rgb[1]*.5,.5+rgb[2]*.5);
  gl.uniform1f(gl.getUniformLocation(program, "u_progress"), p); gl.uniform2f(gl.getUniformLocation(program, "u_resolution"),w,h);
  gl.viewport(0,0,w,h); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES,0,6);
  c.drawImage(canvas,0,0);
}
