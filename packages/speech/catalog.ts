/** Pinned upstream weights; installed only by an explicit CLI download. Never bundled. */
export type SpeechModel = { id: string; engine: "piper" | "faster-whisper"; version: string; languages: string[]; source: string; revision: string; license: string; notice: string; files: Array<{ file: string; url: string; bytes: number; sha256: string }> };
const piper = "https://huggingface.co/rhasspy/piper-voices/resolve/e7229f7d33a10e145e109b886d661984201ac3c4/uk/uk_UA/lada/x_low/";
const whisper = "https://huggingface.co/Systran/faster-whisper-small/resolve/536b0662742c02347bc0e980a01041f333bce120/";
export const SPEECH_MODELS: SpeechModel[] = [
  { id: "piper-lada-uk", engine: "piper", version: "1.8.0", languages: ["uk"], source: "https://huggingface.co/rhasspy/piper-voices/blob/e7229f7d33a10e145e109b886d661984201ac3c4/uk/uk_UA/lada/x_low/MODEL_CARD", revision: "e7229f7d33a10e145e109b886d661984201ac3c4", license: "Model repository: MIT; model card dataset: Apache-2.0; external Piper runtime: GPL-3.0-or-later.", notice: "Ukrainian Lada, one voice, 16 kHz. Piper 1.8 can report missing combining dental phonemes; warnings are retained. Listen and review names, numbers and pronunciation. No human quality certification.", files: [
    { file: "uk_UA-lada-x_low.onnx", url: piper + "uk_UA-lada-x_low.onnx", bytes: 20628813, sha256: "f8d015d3fc19ea6bd8ac3ca1fd0c0fbac5054c609599ee73799235fd2cf5c786" },
    { file: "uk_UA-lada-x_low.onnx.json", url: piper + "uk_UA-lada-x_low.onnx.json", bytes: 4186, sha256: "2df74b622e78930e8a62432d1cc8380f79f34f02c8c58ebd68e6ccbc857d80aa" },
  ] },
  { id: "whisper-small", engine: "faster-whisper", version: "1.2.1", languages: ["uk", "en"], source: "https://huggingface.co/Systran/faster-whisper-small/blob/536b0662742c02347bc0e980a01041f333bce120/README.md", revision: "536b0662742c02347bc0e980a01041f333bce120", license: "MIT (converted model and external faster-whisper runtime).", notice: "CPU int8, four threads, beam size five, VAD, word timestamps. Times and confidence are model estimates, not forced alignment or proof of pronunciation. Review the transcript before publishing.", files: [
    { file: "model.bin", url: whisper + "model.bin", bytes: 483546902, sha256: "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671" },
    { file: "config.json", url: whisper + "config.json", bytes: 2370, sha256: "b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828" },
    { file: "tokenizer.json", url: whisper + "tokenizer.json", bytes: 2203239, sha256: "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab" },
    { file: "vocabulary.txt", url: whisper + "vocabulary.txt", bytes: 459861, sha256: "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913" },
  ] },
];
