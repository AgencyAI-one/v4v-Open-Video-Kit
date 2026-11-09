import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import dns from "node:dns/promises";
import https from "node:https";
import type { ClientRequest, IncomingMessage, RequestOptions } from "node:http";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isPublicAddress, parsePublicUrl, requestPublicResource, resolvePublicUrl } from "../packages/local/public-network.js";

type Reply = { status?: number; headers?: Record<string, string>; body?: Buffer };
function transport(replies: Reply[]) {
  vi.spyOn(dns, "lookup").mockResolvedValue([{ address: "93.184.215.14", family: 4 }]);
  const seen: Array<{ url: URL; options: RequestOptions }> = [];
  const request = vi.spyOn(https, "request");
  request.mockImplementation(((url: URL, options: RequestOptions, callback: (incoming: IncomingMessage) => void) => {
    seen.push({ url, options });
    const reply = replies.shift(); if (!reply) throw new Error("Unexpected request");
    const incoming = Object.assign(Readable.from([reply.body || Buffer.alloc(0)]), { headers: reply.headers || {}, statusCode: reply.status || 200 }) as IncomingMessage;
    const req = new EventEmitter() as ClientRequest;
    incoming.on("close", () => req.emit("close"));
    req.end = (() => { queueMicrotask(() => callback(incoming)); return req; }) as ClientRequest["end"];
    req.destroy = ((error?: Error) => { incoming.destroy(); if (error) req.emit("error", error); req.emit("close"); return req; }) as ClientRequest["destroy"];
    return req;
  }) as typeof https.request);
  return { seen, request };
}
afterEach(() => vi.restoreAllMocks());
describe("public capture network boundary", () => {
  it("forwards only the validated browser user agent across redirects, never arbitrary headers", async () => {
    const { seen } = transport([{ status: 302, headers: { location: "/mobile" } }, { body: Buffer.from("mobile") }]);
    await requestPublicResource("https://example.com", { maxBytes: 100, userAgent: "Mozilla/5.0 Mobile" });
    expect(seen).toHaveLength(2);
    expect(seen.every(item => (item.options.headers as Record<string, string>)["User-Agent"] === "Mozilla/5.0 Mobile")).toBe(true);
    await expect(requestPublicResource("https://example.com", { maxBytes: 100, userAgent: "Mobile\r\nAuthorization: secret" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(seen).toHaveLength(2);
  });
  it("rejects private, mapped, credentialed and non-HTTP URLs before opening a connection", () => {
    for (const url of ["file:///etc/passwd", "ftp://example.com", "http://localhost.", "http://host.local", "http://127.0.0.1", "http://2130706433", "http://0x7f000001", "http://10.2.3.4", "http://169.254.169.254", "http://[::1]", "http://[::ffff:127.0.0.1]", "https://example.com:444", "https://name:secret@example.com", "http://internal"]) expect(() => parsePublicUrl(url), url).toThrow();
    expect(parsePublicUrl("https://example.com/page").hostname).toBe("example.com");
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
    for (const address of ["192.0.2.1", "100.64.0.1", "198.18.0.1", "224.0.0.1", "2001:db8::1", "2002:7f00:1::1", "fc00::1", "fe80::1", "::ffff:8.8.8.8"]) expect(isPublicAddress(address), address).toBe(false);
  });
  it("rejects mixed public/private DNS answers and cancellation before HTTP", async () => {
    const { request } = transport([]);
    vi.mocked(dns.lookup).mockResolvedValue([{ address: "93.184.215.14", family: 4 }, { address: "127.0.0.1", family: 4 }]);
    await expect(resolvePublicUrl("https://mixed.example")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(requestPublicResource("https://example.com", { maxBytes: 10, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "CANCELLED" });
    expect(request).not.toHaveBeenCalled();
  });
  it("pins each public connection and rechecks redirects without ambient credentials", async () => {
    const { seen } = transport([{ status: 302, headers: { location: "https://cdn.example.com/final" } }, { body: Buffer.from("verified"), headers: { "set-cookie": "secret=value", "content-type": "text/html" } }]);
    const result = await requestPublicResource("https://example.com/start", { maxBytes: 100 });
    expect(result).toMatchObject({ url: "https://cdn.example.com/final", body: Buffer.from("verified"), headers: { "content-type": "text/html" } });
    expect(result.headers["set-cookie"]).toBeUndefined(); expect(seen).toHaveLength(2);
    expect(seen[0].options).toMatchObject({ agent: false, family: 4, method: "GET" });
    expect(seen[0].options.headers).not.toHaveProperty("Cookie");
    vi.mocked(dns.lookup).mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const pinned = await new Promise<string>((resolve, reject) => seen[0].options.lookup!("example.com", {}, (error, address) => error ? reject(error) : resolve(address as string)));
    expect(pinned).toBe("93.184.215.14");
  });
  it("blocks redirect targets on internal networks and preserves validated browser redirects", async () => {
    const { seen } = transport([{ status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } }]);
    await expect(requestPublicResource("https://example.com/start", { maxBytes: 100 })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(seen).toHaveLength(1);
    vi.restoreAllMocks(); transport([{ status: 302, headers: { location: "/other" } }]);
    expect(await requestPublicResource("https://example.com/start", { maxBytes: 100, followRedirects: false })).toMatchObject({ status: 302, headers: { location: "https://example.com/other" } });
  });
  it("bounds both transferred and decompressed data and rejects endless redirects", async () => {
    transport([{ body: gzipSync(Buffer.alloc(4096)), headers: { "content-encoding": "gzip" } }]);
    await expect(requestPublicResource("https://example.com", { maxBytes: 256 })).rejects.toMatchObject({ code: "INVALID_INPUT", status: 413 });
    vi.restoreAllMocks(); transport([{ body: Buffer.alloc(101) }]);
    await expect(requestPublicResource("https://example.com", { maxBytes: 100 })).rejects.toMatchObject({ code: "INVALID_INPUT", status: 413 });
    vi.restoreAllMocks(); transport([{ status: 302, headers: { location: "/again" } }]);
    await expect(requestPublicResource("https://example.com", { maxBytes: 100, redirects: 0 })).rejects.toThrow(/Too many/);
  });
});
