# V4V Open Video Kit

An editable video timeline for people and agents. Local rendering works without a V4V account or API key. The shared engine supports existing V4V v1 projects and v2 motion blocks, styles, effects, transitions and keyframes.

**Development status:** core, native renderer, disk projects, shared React editor, local Studio, CLI and local MCP pass tests on Linux, macOS and Windows. V4V uses the same package, with frozen-revision server exports and portable projects. HTML raster proxies, the nine-role factory, 30 complete original style packs and their gallery are implemented. The optional budgeted Cloud adapter passes the three-platform test matrix. Local Ukrainian/English TTS and uk/en transcription have process adapters and actual three-voice native-model runs on Linux, macOS and Windows, including measured speech timing after trim/speed. Human pronunciation acceptance remains open. The original 150-technique teaching catalogue is implemented; technical uk/en and A/V matrices have recorded results; human pronunciation, editorial review, external beta and separately budgeted provider examples remain open. This is a development checkout, not the public v0.1 launch. See [implementation evidence](docs/IMPLEMENTATION.md).

## Open the folder with an agent

Read [Почніть тут](START-HERE.uk.md). Claude Code reads `CLAUDE.md`; Codex reads `AGENTS.md`. A local agent with shell access can prepare this checkout and create films through CLI without registering MCP. First-run installation is real: with Node 22+ and FFmpeg available, run `npm run setup`, then `npm run studio`. A file-only chat cannot render on your computer. [Agent connection and optional V4V voice/transcription](docs/agent-start-uk.md).

## Run from source

Requirements: Node.js 22+, FFmpeg/FFprobe with H.264/AAC and VP9/Opus encoders, and Playwright Chromium. Dependencies and browser installation need network access once; rendering a prepared project does not.

```sh
npm ci
npm run build
npx playwright install chromium
node dist/cli/index.js doctor
```

On Linux, missing browser system libraries can be installed using `npx playwright install-deps chromium`. `V4V_CHROMIUM`, `V4V_FFMPEG` and `V4V_FFPROBE` can select existing executables.

Open the local editor with `node dist/cli/index.js studio --root .v4v`, then visit the printed localhost address. The Design panel provides styles, scenes, effects, keyframes, transitions and checks. Uploaded files and rendered exports are available in the workspace Library.

Create an original Ukrainian demonstration and render it:

```sh
node dist/cli/index.js init first-film --template product --size 540x960 --root .v4v
node dist/cli/index.js check --project first-film --root .v4v
node dist/cli/index.js snapshot --project first-film --revision 1 --output review --root .v4v
node dist/cli/index.js render --project first-film --revision 1 --output first-film.mp4 --root .v4v
```

`init --template product` makes a 35-second editable motion film; `--template reel` makes a 20-second version. Use `--language en`, `--aspect 16:9`, `--style paper-notes` or `--fps 60`. Omit `--template` for an empty project. The demonstration is illustrative; it uses no real product claims or purchased media.

Every command supports `--json`. `--help` describes media import, atomic edits, subtitles, style discovery, portable bundles and background exports. In an installed package, the executable names are `v4v` and `open-video-kit`.

## MCP

For **Claude web**, deploy the optional [remote Studio + MCP gateway](docs/remote-studio-uk.md). It provides an HTTPS-facing Streamable HTTP endpoint with OAuth/PKCE, explicit owner consent, persistent tokens and the same projects as Studio. This is a single-owner test deployment; no local folder is needed in the web client. The configuration below is for local stdio clients.

For a new server, follow the [Ukrainian installation guide](docs/server-install-uk.md), including a systemd unit, Caddy HTTPS template, dependency and credential setup, verification, backups and upgrades. The GitHub repository is currently private; collaborators need repository access to clone it.

Configure a stdio server with an absolute checkout path and a root directory that the agent may access:

```json
{
  "mcpServers": {
    "open-video-kit": {
      "command": "node",
      "args": ["/absolute/path/v4v-Open-Video-Kit/dist/cli/index.js", "mcp", "--root", "/absolute/path/my-video-workspace"]
    }
  }
}
```

Read `get_editor_guide` or the resource `v4v://video-editor`. The shared [versioned motion and troubleshooting guides](docs/agent-guides.md) provide actual schemas, executable examples and recovery through tools and resources. Existing editor tool names use the same timeline and operation contracts: create/get/update/edit projects, discover media and text styles, preview, export and poll. Creative discovery, `apply_style`, checks and bundle tools extend the workflow. Local import/export paths stay inside the configured root. The CLI may import an explicitly supplied file elsewhere on disk.

Writes require the revision just read. Conflicts never silently overwrite another edit. A background export freezes the requested timeline and asset hashes; its detached worker survives client disconnects. Poll `get_editor_export` every five seconds and report success only after `completed`. Local editing, previews and exports spend no generation credits. Optional Cloud generation tools require an explicit paid intent and an approved server-enforced budget; this MCP does not publish videos.

## Project format and rendering

- `projects/<id>/project.json`: human-readable timeline and asset manifest.
- `assets/<sha256>`: local, content-addressed media with provenance.
- `revisions/`: revision journal; direct JSON edits are detected on the next read.
- `snapshots/`: immutable render inputs; output includes a report and snapshot JSON.
- [HyperFrames scenes (українською)](docs/hyperframes-uk.md): three editable compositions, actual upstream runtime, SDK, Three.js and MCP.
- [HTML motion](docs/html-motion.md): editable DOM scenes mixed with native layers, deterministic seek and local/server exports.
- [Product capture](docs/capture.md): real screenshots, source images, palette/font observations and unverified facts, available through Studio/CLI/MCP.
- [Reference styles](docs/reference-styles.md): actual frame/palette/rhythm measurements, reviewed original private profiles, shared editor import/apply/undo and portable projects.
- [Portable bundles](docs/portable-projects.md): `.v4v.zip` or a directory containing `bundle.json` plus hashed `assets/`, verified on import. No host filesystem paths or expiring cloud URLs.

The browser Canvas renderer uses explicit frame time, seeded motion, bundled fonts and blocked external network requests. Local FFmpeg streams frames to MP4 or WebM and mixes source audio in sample-bounded windows. Audio-only MP3 (ID3 tags and cover) and static-cover MP4 support audiobook timelines up to two hours. Audio defaults to -14 LUFS ±1 and ≤-1 dBTP; use `--source-levels` when preserving source levels is intended. No fixed timestamp offset is used.

Deterministic frame comparisons apply within a fixed Chromium/font/engine environment. System font aliases remain device-dependent. Cross-platform codec output is not promised to be byte-identical. A root Linux process disables Chromium's sandbox only for the trusted native renderer; arbitrary code packages are not accepted by this implementation.

## Development

```sh
npm test
```

Tests exercise real Chromium and FFmpeg, v1 visual regression, transitions, deterministic seeks, 60 fps WebM, mixed media/audio MP4, revision conflicts, asset integrity, portable round trips, stdio MCP and detached export workers. See [the implementation ledger](docs/IMPLEMENTATION.md) for remaining work and actual verification evidence.

Apache-2.0 for this repository's original code. Bundled fonts retain their SIL OFL or Apache-2.0 licenses. See [NOTICE](NOTICE) and [third-party notices](docs/THIRD_PARTY.md). FFmpeg and Chromium are installed separately; this repository does not relicense their binaries.

[Measured audio editing](docs/audio-ducking.md) lowers music under actual voice activity with reviewed, reversible automation. Studio, CLI and MCP share before/after measurements; [pause review](docs/silence-cuts.md) can explicitly ripple selected quiet intervals across every track.

The [nine-role factory](docs/factory.md) records source-backed scripts, storyboards, editable assembly, actual frame/audio evidence and at most two repair passes. It works through CLI and local MCP, with resumable revisions and verified release files. Creative decisions come from the connected agent or person; there are no hidden model calls.

Original [style packs and gallery](docs/style-library.md): 30 parameterized native packs, each with its own 12-second film, source illustration, prompt, rubric and hash manifest. Use `v4v style-example paper-notes` or open `/gallery` in local Studio.

The [150-technique catalogue](docs/technique-library.md) adds camera, framing, composition, lighting, optics, time, atmosphere, effects and transitions. Each entry has an original four-second geometric teaching study, editable timeline, UA/EN names, a parameterized prompt and review files. Use `v4v technique-example rack-focus`, `v4v technique-prompt rack-focus --file variables.json`, or **Design → Browse 150 techniques**. Studies illustrate principles; they are not AI-provider results or effects automatically applied to imported footage.

Optional [V4V Cloud](docs/cloud.md) adds model discovery, exact quotes, server-enforced shared budgets and durable shot generation/resolution through Studio, CLI and MCP. Configure credentials only in the process environment. A key never triggers generation; paid attempts require an explicit request and approved ceiling.

Optional [local speech](docs/speech.md) adds Ukrainian/English Piper voiceover and uk/en Whisper transcription in Studio, CLI and MCP. Install runtimes and pinned weights explicitly with `v4v speech setup` and `v4v speech install`; inference does not download models or spend credits. Read the documented pronunciation and timing limits. Own recordings and SRT remain supported.

Text layout: [actual-font measurements, safe-area guides and explicit text/scene layout proposals](docs/text-layout.md) are shared by Studio, V4V, CLI and MCP.
