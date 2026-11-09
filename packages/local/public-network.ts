import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { ENGINE_VERSION } from "../core/version.js";
import { KitError } from "./errors.js";

// Adapted from V4V's own public-media network boundary. Reject mixed DNS answers
// and pin each connection; checking a hostname before ordinary fetch is not enough.
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) blocked.addSubnet(network, prefix, "ipv6");
export function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  return family === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !blocked.check(address, "ipv6");
}
export function parsePublicUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { throw new KitError("INVALID_INPUT", "A valid public HTTP or HTTPS URL is required."); }
  if (value.length > 8192 || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port && !["80", "443"].includes(url.port)) throw new KitError("INVALID_INPUT", "Use HTTP or HTTPS without credentials on a standard port.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || !host.includes(".") && !isIP(host) || isIP(host) && !isPublicAddress(host)) throw new KitError("INVALID_INPUT", "Internal network URLs are not allowed.");
  return url;
}
export async function resolvePublicUrl(value: string, signal?: AbortSignal) {
  const url = parsePublicUrl(value), host = url.hostname.replace(/^\[|\]$/g, "");
  if (signal?.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499);
  let timer: NodeJS.Timeout | undefined, cancel: (() => void) | undefined;
  try {
    const addresses = await Promise.race([
      dns.lookup(host, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new KitError("IO_ERROR", "URL lookup timed out.")), 5000);
        cancel = () => reject(new KitError("CANCELLED", "Capture cancelled.", 499)); signal?.addEventListener("abort", cancel, { once: true });
      }),
    ]);
    if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw new KitError("INVALID_INPUT", "Internal network addresses are not allowed.");
    return { url, address: addresses[0] };
  } catch (error) { if (error instanceof KitError) throw error; throw new KitError("IO_ERROR", "The public host could not be resolved."); }
  finally { clearTimeout(timer); if (cancel) signal?.removeEventListener("abort", cancel); }
}
export type PublicResponse = { url: string; status: number; headers: Record<string, string>; body: Buffer };
export type PublicRequestOptions = { maxBytes: number; signal?: AbortSignal; redirects?: number; followRedirects?: boolean; timeoutMs?: number; userAgent?: string };
/** Only GET, no ambient cookies, credentials or arbitrary headers. Bounded before and after decompression. */
export async function requestPublicResource(value: string, options: PublicRequestOptions): Promise<PublicResponse> {
  if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes < 1 || options.maxBytes > 100 * 1024 ** 2) throw new KitError("INVALID_INPUT", "Resource limit must be between 1 byte and 100 MiB.");
  if (options.userAgent !== undefined && (!options.userAgent || options.userAgent.length > 512 || /[\x00-\x1f\x7f]/.test(options.userAgent))) throw new KitError("INVALID_INPUT", "Invalid capture user agent.");
  const { url, address } = await resolvePublicUrl(value, options.signal);
  const response = await new Promise<PublicResponse>((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(url, {
      method: "GET", agent: false, family: address.family, signal: options.signal,
      lookup: (_hostname, lookupOptions, callback) => lookupOptions.all ? callback(null, [address]) : callback(null, address.address, address.family),
      headers: { "Accept-Encoding": "identity", "User-Agent": options.userAgent || `V4V-Open-Video-Kit/${ENGINE_VERSION} (+https://github.com/AgencyAI-one/v4v-Open-Video-Kit)` },
    }, incoming => {
      if (Number(incoming.headers["content-length"]) > options.maxBytes) { incoming.destroy(); reject(new KitError("INVALID_INPUT", "Resource exceeds the size limit.", 413)); return; }
      const chunks: Buffer[] = []; let length = 0;
      incoming.on("data", (chunk: Buffer) => {
        length += chunk.length;
        if (length > options.maxBytes) { request.destroy(new KitError("INVALID_INPUT", "Resource exceeds the size limit.", 413)); return; }
        chunks.push(chunk);
      });
      incoming.on("error", reject);
      incoming.on("end", () => {
        try {
          let body: Buffer = Buffer.concat(chunks);
          const encoding = String(incoming.headers["content-encoding"] || "identity").toLowerCase();
          const decompressor = encoding === "gzip" ? gunzipSync : encoding === "br" ? brotliDecompressSync : encoding === "deflate" ? inflateSync : undefined;
          if (decompressor) body = decompressor(body, { maxOutputLength: options.maxBytes });
          else if (encoding !== "identity") throw new KitError("INVALID_INPUT", "Unsupported resource encoding.");
          const headers: Record<string, string> = {};
          // Preserve page behavior without forwarding cookies, transfer framing or connection headers.
          for (const name of ["content-type", "location", "content-security-policy", "access-control-allow-origin", "cross-origin-resource-policy", "cache-control"]) {
            const value = incoming.headers[name]; if (typeof value === "string") headers[name] = value;
          }
          resolve({ url: url.href, status: incoming.statusCode || 502, headers, body });
        } catch (error) { reject(error instanceof KitError ? error : new KitError("INVALID_INPUT", "Resource decompression failed or exceeded its size limit.", 413)); }
      });
    });
    const timer = setTimeout(() => request.destroy(new KitError("IO_ERROR", "Public request timed out.")), Math.min(30000, Math.max(100, options.timeoutMs || 15000)));
    request.on("close", () => clearTimeout(timer)); request.on("error", reject); request.end();
  }).catch(error => {
    if (options.signal?.aborted) throw new KitError("CANCELLED", "Capture cancelled.", 499);
    if (error instanceof KitError) throw error;
    throw new KitError("IO_ERROR", "The public URL could not be retrieved.");
  });
  if (response.status >= 300 && response.status < 400 && response.headers.location) {
    if (options.followRedirects === false) {
      response.headers.location = parsePublicUrl(new URL(response.headers.location, url).href).href;
      return response;
    }
    const remaining = options.redirects ?? 5;
    if (remaining <= 0) throw new KitError("INVALID_INPUT", "Too many public URL redirects.");
    return requestPublicResource(new URL(response.headers.location, url).href, { ...options, redirects: remaining - 1 });
  }
  return response;
}
