# Included music

Kit includes three original instrumental compositions and recordings by V4V under Apache-2.0. They use no external samples or reference-video music. Preview and choose in Studio → Audio → Included music, or use `list_music_tracks` / `v4v music list`.

| Track | BPM | Duration | Direction |
| --- | ---: | ---: | --- |
| Clear Step | 96 | 80 s | Warm plucks and spacious chords under an explainer |
| Pocket Circuit | 112 | 68.57 s | Light syncopated keys for a product demo |
| Open Lane | 128 | 60 s | Brighter, quicker movement for a short reel |

Each `library/music/<id>/` contains the MP3, its license and a manifest with hash, provenance and measured loudness. The original source synthesizer is `scripts/build-music.mjs`. The complete tracks have an introduction and ending; they are finite compositions, not seamless loops.

## Add an excerpt

`add_library_music` takes a saved project/revision, `music_id`, optional `input` and `dry_run` (true by default). CLI:

```sh
v4v music add pocket-circuit --project PROJECT --revision 3
v4v music add pocket-circuit --project PROJECT --revision 3 --apply
```

Optional `--file options.json` specifies `trackId`, `start`, `duration`, `sourceStart` and `volume`. Defaults: Music layer, film start, 25% gain, excerpt as long as the shorter of film and track. Short fades are added. The target layer must be audible and unlocked, and the chosen range must be empty. Applying imports the real media and changes the saved timeline atomically; stale revisions are rejected. Portable project ZIPs include the audio and provenance.

## Keep speech clear

Choose actual voice and music clips in Studio → Audio → Music under voice, or call `propose_editor_audio_ducking`. Review the measured before/after levels, apply the proposal at the same revision, and listen to the result. Measurement is not a listening review. Recalculate after changing voice timing, source, gain or music placement.

Editing, these tracks and ducking use no credits. An additional generated soundtrack is a separate paid choice requiring an exact V4V quote and authorization; selecting included music never starts generation.
