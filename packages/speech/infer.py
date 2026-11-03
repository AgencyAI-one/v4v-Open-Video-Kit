"""Owned process adapter. Weights are local, pinned and verified by the Node parent."""
import importlib.metadata
import json
import socket
import sys
import time
import wave


def no_network(*args, **kwargs):
    raise RuntimeError("Network access is disabled during local speech inference")


socket.create_connection = no_network
socket.socket.connect = no_network
socket.socket.connect_ex = no_network
with open(sys.argv[1], encoding="utf-8") as stream:
    request = json.load(stream)
engine = request["engine"]
package = "piper-tts" if engine == "piper" else "faster-whisper"
expected = "1.8.0" if engine == "piper" else "1.2.1"
if importlib.metadata.version(package) != expected:
    raise RuntimeError(f"Expected {package}=={expected}; run v4v speech setup")
started = time.monotonic()
if engine == "piper":
    from piper import PiperVoice
    voice = PiperVoice.load(request["model"], use_cuda=False)
    with wave.open(request["output"], "wb") as output:
        voice.synthesize_wav(request["text"], output)
    result = {"inference_seconds": time.monotonic() - started}
else:
    from faster_whisper import WhisperModel
    model = WhisperModel(request["model"], device="cpu", compute_type="int8", cpu_threads=4, num_workers=1, local_files_only=True)
    segments, info = model.transcribe(request["input"], language=request["language"], beam_size=5, word_timestamps=True, vad_filter=True, condition_on_previous_text=False)
    words, cues, warnings = [], [], []
    for segment in segments:
        current = []
        for word in segment.words or []:
            text = word.word.strip()
            if not text or word.end <= word.start:
                if len(warnings) < 50:
                    warnings.append("A word without a positive measured interval was omitted; review this transcript.")
                continue
            value = {"text": text, "start": word.start, "end": word.end, "probability": word.probability}
            words.append(value)
            current.append({k: value[k] for k in ("text", "start", "end")})
        if current:
            cues.append({"text": " ".join(w["text"] for w in current), "start": current[0]["start"], "end": current[-1]["end"], "words": current})
    result = {"language": request["language"], "text": " ".join(cue["text"] for cue in cues), "words": words, "cues": cues, "warnings": warnings, "inference_seconds": time.monotonic() - started}
print(json.dumps(result, ensure_ascii=False, allow_nan=False))
