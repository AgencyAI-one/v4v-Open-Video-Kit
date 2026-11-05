# V4V Open Video Kit

Turn your product link, reference video or own recording into an editable film. An agent captures the useful details, writes original copy, builds scenes around what is being said, and helps you review the result. You get an MP4, an editable project and reusable brand settings.

Local editing and rendering need no V4V account or API key. Optional voice and generated media use a connected service with a quote before spending. V4V Video Editor and MCP use the same engine through account-owned storage and server-render adapters; availability depends on the deployed version and its reported capabilities.

**0.2 development:** original recipes, 40 bilingual hook videos, three-opening exports, an agent guide, portable brand kits and three licensed music tracks are implemented. The gallery includes 12 editable films and three original reference/remix pairs. Hosted hook/music/upload flows have local HTTP MCP and browser acceptance. The [product-plan tracker](docs/product-plan-v2.json) records remaining release gates, including paid analysis benchmarking, current cross-platform CI and real human beta. Public production deployment is separate. Earlier engine/platform evidence is in [implementation evidence](docs/IMPLEMENTATION.md).

[Watch the original 21-second launch film](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/raw/refs/heads/main/launch/open-video-kit.mp4) · [Download its editable project](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/raw/refs/heads/main/launch/project.zip)

![Actual Studio workflow and three completed opening variants](https://github.com/AgencyAI-one/v4v-Open-Video-Kit/raw/refs/heads/main/launch/onboarding.gif)

The GIF is an edited sequence of real Studio captures, not a continuous timing benchmark. [Launch copy and release calendar](docs/launch-plan-v2.md).

## Start with what you have

- **A product:** give the agent its link or your screenshots, the audience and the next action. Ask it to show the real UI on each keyword.
- **A reference:** give an authorized video file and your product materials. The agent inspects cuts and evidence frames, then reuses the structure with original copy and media. Social-page links stay as private provenance; the Kit does not download those posts.
- **Your recording:** keep the meaning and use genuine word timings for highlights, captions and scene changes.

Try: “Make a product film from this link. Suggest three hooks, quote any paid steps, and show me the first cut. Then offer concrete improvements and return the MP4 and editable project.”

The guide asks only for missing context and stops after three review rounds or when you say done. Explore [product examples and hooks](docs/product-gallery.md), [included music](docs/music.md), 30 original style packs and the 150-technique teaching catalogue. Examples are starting points; your campaign uses your own materials and verified claims.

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

For a **hosted agent**, V4V's account MCP adapter uses the same engine without a local Kit installation. Read its actual capabilities before promising a render. A separate Kit server is optional: the [remote Studio + MCP gateway](docs/remote-studio-uk.md) provides an HTTPS-facing Streamable HTTP endpoint with OAuth/PKCE, owner consent and persistent projects for a single-owner deployment. The configuration below is for local stdio clients.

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
- [HyperFrames scenes (українською)](docs/hyperframes-uk.md): eight editable compositions, actual upstream runtime, SDK, Three.js and MCP.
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
