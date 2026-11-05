# War Era fixtures for issue #3 (test only)

These are the inputs and outputs of the War Era v3 retest (2026-11-05, kit 2a8ac95, M1 Pro, macOS 15.4).
Use them as control examples for #3.

**Test material only.** War Era screens, the logo, the meme image and the music belong to third parties. Do not merge this
folder into `main`, use it in the gallery, or ship it in a package (spec §11).

## Layout

| Path | What |
|---|---|
| `source-assets/` | Original inputs: phone screenshots (750×1624), `logo.svg`, `icon.png`, `meme1.png`, `voice.mp3` + word timings `voice.json`, `music-a.mp3`, `fonts/saira.woff2` (SIL OFL 1.1) |
| `kit-v3/warera-v3.v4v.zip` | Portable project at revision 18 (the exported film). `v4v bundle import kit-v3/warera-v3.v4v.zip` |
| `kit-v3/warera-ovk-v3.mp4` | Kit export: 34 s, 1080×1920, 30 fps, 1020 frames, −13.99 LUFS / −1.37 dBTP |
| `kit-v3/build_v3.py`, `keyword-plan.json` | Builder and keyword plan. Paths at the top of the script point to Oleh's machine; change `M`, `KIT`, `W`, `A` |
| `kit-v3/REVIEW-v3.md`, `compare-hf-vs-ovk-v3.png` | Review and side-by-side (top: HyperFrames, bottom: kit v3) |
| `kit-v3/kit-battle-*.png` | Kit frames at 14.8 / 15.4 / 16.0 s |
| `reference/warera-hf-v1.mp4` | Hand-built HyperFrames cut = target look |
| `reference/hyperframes-index.html` | Its composition source (CSS and GSAP timeline with exact values) |
| `reference/hf-battle-*.png` | HyperFrames frames at 14.8 / 15.4 / 16.0 s |

## Control values for #3

### 1. Two-sided counter bar: battle beat
- Source `battle.png`: the real bar sits at y 578–662 px of 1624. The defender/attacker split is at x 522 of 750 (69.6 %).
- Kit scene `hf-screen-focus`, starting on the word "Fight" at 14.14 s (frame 424) and ending at 16.14 s (frame 484):
  `cropX 0, cropY 0.243, cropWidth 1, cropHeight 0.18`, `barRegion [0, 0.627, 1, 0.288]`,
  `counterFrom 50, counterTo 69.89, counterDecimals 2, counterSuffix "%", counterStart 0.4, counterDuration 1.4, counterBar true, counterY 0.68`.
- HyperFrames target (`reference/hyperframes-index.html`, `#s5-bar`):
  - Bar slides in at 14.2 s (0.45 s, expo.out).
  - Defender width animates 50 % → 69.89 % from 14.6 s over 1.4 s (power2.inOut).
  - Labels: defender `pc.v.toFixed(2)+"%"`, attacker `(100-pc.v).toFixed(2)+"%"`.
  - Colours: defender `#7E7432` (text `#F4EBA0`), attacker `#7A3B74` (text `#F3C6EE`), divider 5 px `#FBFEFF`, damage line under each value (14.95K / 6.44K).
  - At 15.4 s HyperFrames shows about 63.63 % / 36.37 % (see `hf-battle-15.4.png`).

### 2. Brand-reveal subtitle
- `hf-brand-outro`, `variant: "reveal"`, starting on the word "War" at 4.60 s (frame 138): `title "WAR ERA", subtitle "is different", titleSize 0.2, titleY 0.46, glow 0.9`.
- Wanted: `subtitleSize` and `subtitleY`; the subtitle can be about half the title size.

### 3. Overlap check during transitions
- `check-text --project warera-v3 --revision 18` reports `TEXT_OVERLAP` (P1) at 19.07 s.
- That is the whip-left (0.2 s) from "FOUND COMPANIES" (starts 18.02 s) into "TRADE & BUILD" (starts 19.08 s). Both scenes are on screen by design during the transition.
- Expected: no P1 here, either because transition frames are skipped or because the result is downgraded to info.
