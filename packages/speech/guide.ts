import { SPEECH_MODELS } from "./catalog.js";
import { voiceRequestSchema, transcribeRequestSchema } from "./schema.js";
import { z } from "zod";
export function getSpeechGuide() {
  return { version: 1, models: SPEECH_MODELS, spendsCredits: false,
    setup: "Optional and explicit: v4v speech setup --root WORKSPACE (Python 3.10+ with venv); v4v speech install piper-lada-uk --root WORKSPACE; v4v speech install whisper-small --root WORKSPACE. Or configure V4V_SPEECH_PYTHON pointing to your isolated runtime with the exact package versions. Weights/runtime are not bundled in npm. Setup/download needs internet; inference does not download models.",
    workflow: "Read get_speech_capabilities. synthesize_editor_voice creates actual WAV with no word timestamps. Poll get_speech_run at least every five seconds. import_editor_voice requires current project revision; it adds the actual media without moving clips. Add audio at an explicit start using edit_editor_project. transcribe_editor_media processes the actual source; apply_speech_captions checks source hash and maps timestamps through the current clip's trim and speed. Review transcription before publication. Original audio and SRT imports remain available without these adapters.",
    limits: "TTS: Ukrainian Lada only, 3000 characters. STT: uk/en, ten minutes, 100 MiB. CPU int8, four threads, two jobs per workspace, five-minute inference timeout. Each operation ID refers to exactly one request. Same request returns the saved job; changed input conflicts; failed/cancelled jobs require an explicit new operation ID. Conflicted imports preserve completed results.",
    quality: "Piper 1.8 reports missing combining dental phonemes with Lada; warnings are retained. Listen to names, numbers and pronunciation. Whisper word times/confidence are estimates, not forced alignment. WER against optional reference_text reports normalized lexical differences; it does not prove voice quality or A/V alignment. No artificial word timings or fixed audio offsets are created.",
    schemas: { voice: z.toJSONSchema(voiceRequestSchema, { io: "input" }), transcribe: z.toJSONSchema(transcribeRequestSchema, { io: "input" }) },
  };
}
