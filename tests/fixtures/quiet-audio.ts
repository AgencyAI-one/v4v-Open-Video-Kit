/** Original three-second PCM tone, with exactly one second of digital silence. */
export function quietAudio() {
  const rate = 48000, frames = 3 * rate, bytes = Buffer.alloc(44 + frames * 2);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36); bytes.writeUInt32LE(frames * 2, 40);
  for (let frame = 0; frame < frames; frame++) bytes.writeInt16LE(frame >= rate && frame < rate * 2 ? 0 : Math.round(6500 * Math.sin(frame / rate * Math.PI * 880)), 44 + frame * 2);
  return bytes;
}
