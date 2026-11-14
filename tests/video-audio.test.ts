import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ run: vi.fn(), measure: vi.fn() }));
vi.mock("../packages/local/process.js", () => ({ runProcess: mocks.run }));
vi.mock("../packages/local/audio.js", () => ({ ffmpegPath: () => "ffmpeg", measureLoudness: mocks.measure }));
import { muxVideoAudio } from "../packages/local/video-audio.js";
const signal = new AbortController().signal;
const loudness = (integratedLufs: number, truePeakDbtp: number) => ({ integratedLufs, truePeakDbtp, rangeLu: 2.9, silent: false });
beforeEach(() => { mocks.run.mockReset().mockResolvedValue({}); mocks.measure.mockReset(); });
it("corrects measured Opus overshoot from original PCM and copies the same encoded video", async () => {
  mocks.measure.mockResolvedValueOnce(loudness(-14.01, -1.28)).mockResolvedValueOnce(loudness(-14.53, -1.8));
  const result = await muxVideoAudio("video.mp4", "original.flac", "final.mp4", 253.4, "webm", { signal });
  expect(result).toMatchObject({ gainDb: -.52, loudness: { truePeakDbtp: -1.8 } });
  expect(mocks.run).toHaveBeenCalledTimes(2);
  for (const call of mocks.run.mock.calls) {
    const args = call[1] as string[];
    expect(args[args.indexOf("-c:v") + 1]).toBe("copy");
    expect(args.filter((value, index) => args[index - 1] === "-i")).toEqual(["video.mp4", "original.flac"]);
  }
  const correction = mocks.run.mock.calls[1][1] as string[];
  expect(correction[correction.indexOf("-af") + 1]).toBe("volume=-0.52dB,apad");
});
it("re-encodes AAC at higher quality before lowering the original loudness", async () => {
  mocks.measure.mockResolvedValueOnce(loudness(-14.01, -1.28)).mockResolvedValueOnce(loudness(-14, -2.3));
  expect(await muxVideoAudio("video", "original-pcm", "out", 253.4, "mp4", { signal })).toMatchObject({ gainDb: 0, bitrateKbps: 320 });
  expect(mocks.run).toHaveBeenCalledTimes(2);
  const args = mocks.run.mock.calls[1][1] as string[];
  expect(args[args.indexOf("-b:a") + 1]).toBe("320k");
  expect(args[args.indexOf("-c:v") + 1]).toBe("copy");
  expect(args[args.indexOf("-af") + 1]).toBe("apad");
});
it("keeps source-level exports at their requested levels", async () => {
  mocks.measure.mockResolvedValue(loudness(-20, -.1));
  expect(await muxVideoAudio("v", "a", "out", 2, "webm", { signal, normalize: false })).toMatchObject({ gainDb: 0 });
  expect(mocks.run).toHaveBeenCalledTimes(1);
});
it("bounds correction attempts and refuses to publish audio outside the profile", async () => {
  mocks.measure.mockResolvedValue(loudness(-14, -1.4));
  await expect(muxVideoAudio("v", "a", "out", 2, "mp4", { signal })).rejects.toMatchObject({ code: "RENDER_FAILED" });
  expect(mocks.run).toHaveBeenCalledTimes(4);
  mocks.run.mockClear(); mocks.measure.mockResolvedValue(loudness(-16.5, -1.4));
  await expect(muxVideoAudio("v", "a", "out", 2, "mp4", { signal })).rejects.toMatchObject({ code: "RENDER_FAILED" });
  expect(mocks.run).toHaveBeenCalledTimes(2);
});
it("honors cancellation before encoding", async () => {
  const parent = new AbortController(); parent.abort();
  await expect(muxVideoAudio("v", "a", "out", 2, "mp4", { signal: parent.signal })).rejects.toThrow();
  expect(mocks.run).not.toHaveBeenCalled();
});
