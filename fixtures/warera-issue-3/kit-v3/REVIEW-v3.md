# War Era v3 × Open Video Kit 0.1.35 @ 2a8ac95 — retest after #1 (2026-11-05, M1 Pro, macOS 15.4)

Fresh start: clone, node_modules and Playwright browsers deleted; new clone; `npm run setup` 116 s, 8/8 OK.
Previous runs kept in `montag/ovk-warera-v1/` and `montag/ovk-warera-v2/`.

## Film
`deliver/warera-ovk-v3.mp4`: 34 s, 1080×1920, 30 fps, exactly 1020 frames. It fully decodes, measures −13.99 LUFS / −1.37 dBTP, and exported in 146 s.
Side-by-side: `deliver/compare-hf-vs-ovk-v3.png` (top HyperFrames v1, bottom Kit v3). Builder: `build_v3.py` (setup → plan → apply → finish → review).
15 keyword beats, 14 transitions (whip-left/right, 2 × zoom-through). Repair passes: 1 (battle bar width + counter position).

## The 8 gaps from #1
| # | Gap | Result |
|---|---|---|
| 1 | Weak brand reveal | **Fixed.** `variant: "reveal"` gives a big centred WAR ERA under the logo |
| 2 | No animated numbers | **Fixed.** Battle 50 → 69.89 % with the bar over the real UI bar; 0 → 100 % on the colour card |
| 3 | Crop capped 85 % | **Fixed.** `maxWidth: 0.95` |
| 4 | One crop per scene | **Fixed.** "Trade & build" is 2 cards; "Write the laws" is 3 |
| 5 | Camera into app chrome | **Fixed.** `safeY`/`safeHeight` hide the status bar and bottom panels; conquer zoom back to the HF value 2.3 |
| 6 | SVG logo import | **Fixed.** `logo.svg` imports directly; no PNG workaround |
| 7 | No transitions | **Fixed.** Whips blur correctly; the logo zooms through into the map, like the HF cut |
| 8 | Chips only in outro | **Fixed.** FREE · ONLINE · PLAYER-RUN over both map beats |

## Tests
| Check | v2 (3c0c49f) | v3 (2a8ac95) |
|---|---|---|
| vitest | 167/167 | **175/176 passed, 1 skipped** |
| verify-ducking / masks / product-categories / silence | pass | pass |
| audit-scene-layout | pass | pass |
| project check | ok | ok, 0 issues |
| check-text | — | 1 × P1 TEXT_OVERLAP at 19.07 s (during a whip, both scenes on screen) |

## Remaining small gaps (polish, not blockers)
1. **Counter bar is one flat accent fill.** It covers the real UI numbers. HF drew a two-sided bar (defender 63.63 % / attacker 36.37 %) with the values inside it. Wanted: two-colour split, optional complementary value, number inside the bar.
2. **Brand-reveal subtitle is small** ("is different" ≈ 4 % of the title size). No `subtitleSize` prop.
3. **check-text flags overlap during transitions.** Both scenes are briefly visible by design; it should skip transition frames or downgrade them to info.

Not tested: Windows/Linux, Studio UI on this build, ZIP round trip, speech.
