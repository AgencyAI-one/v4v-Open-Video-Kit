#!/usr/bin/env python3
"""War Era v3 with Open Video Kit (2a8ac95): keyword-timed product scenes.

Usage: python3 -I build_v3.py setup|plan|apply|captions|font
Same voice, screens and claims as the HyperFrames cut (hyperframes/warera).
"""
import copy, json, os, subprocess, sys

H = os.path.expanduser("~")
M = f"{H}/Documents/V4vMarketing/montag"
KIT, W, A = f"{M}/v4v-Open-Video-Kit", f"{M}/ovk-warera", f"{M}/hyperframes/warera/assets"
ENV = dict(os.environ, PATH=f"{M}/node22/bin:{M}/fftools/bin:" + os.environ["PATH"])
P = "warera-v3"
RED, BG, FG = "#c63638", "#050808", "#fbfeff"
END = 34.0


def cli(*args, check=True):
    r = subprocess.run(["node", f"{KIT}/dist/cli/index.js", *args, "--root", W, "--json"], cwd=KIT, env=ENV, capture_output=True, text=True)
    if r.returncode and check:
        sys.exit(f"FAILED {args[:3]}\n{r.stdout[:3000]}\n{r.stderr[:2000]}")
    return json.loads(r.stdout) if r.stdout.strip().startswith("{") else {"raw": r.stdout}


def rev():
    return cli("get", "--project", P)["revision"]


def edit(ops, name):
    f = f"{W}/{name}.json"
    json.dump(ops, open(f, "w"), indent=1)
    out = cli("edit", "--file", f, "--project", P, "--revision", str(rev()))
    print(name, "-> revision", out["revision"])


BASE = json.load(open(f"{W}/clip-base.json")) if os.path.exists(f"{W}/clip-base.json") else None
WORDS = json.load(open(f"{A}/voice.json"))["words"]


def wi(text, after=0):
    """Index of the first word starting with `text` at or after index `after`."""
    for i in range(after, len(WORDS)):
        if WORDS[i]["text"].lower().startswith(text.lower()):
            return i
    sys.exit(f"word {text} not found")


def setup():
    cli("init", P, "--title", "War Era — choose your side (v3)", "--language", "en")
    r, ids = rev(), {}
    for f in ["voice.mp3", "music-a.mp3", "meme1.png", "logo.svg", "icon.png", "war-era.png", "skills.png", "battle.png", "companies.png", "politic.png"]:
        out = cli("media", f"{A}/{f}", "--project", P, "--revision", str(r))  # v3: SVG must import
        if "project" not in out:
            print("SKIP", f, str(out)[:300]); continue
        r = out["project"]["revision"]; ids[f] = out["media"]["id"]
        print(f, ids[f], out["media"].get("duration"))
    json.dump(ids, open(f"{W}/asset-ids.json", "w"), indent=1)


def clip(**kw):
    base = {"trimStart": 0, "speed": 1, "volume": 1, "fadeIn": 0, "fadeOut": 0, "opacity": 1, "x": 0, "y": 0, "width": 1, "height": 1,
            "rotation": 0, "fit": "contain", "text": "", "fontSize": 56, "color": FG, "strokeColor": "#000000", "strokeWidth": 0,
            "fontFamily": "sans", "fontWeight": 700, "letterSpacing": 0, "lineHeight": 1.2, "textShadow": False, "shadowColor": "#000000",
            "shadowBlur": 12, "shadowOffsetY": 3, "backgroundFit": "box", "backgroundRadius": 0, "activeWordColor": BG, "textBackground": False,
            "backgroundColor": "#000000", "backgroundOpacity": 0.65, "accentColor": RED, "textAnimation": "none", "activeWordEffect": "none",
            "textTransform": "none", "animationIntensity": 0.5, "audioReactive": False, "wordTimings": [], "review": "unreviewed", "note": ""}
    base.update(kw)
    return {"type": "add_clip", "clip": base}


def audio():
    ids = json.load(open(f"{W}/asset-ids.json"))
    logo = ids.get("logo.svg") or ids["icon.png"]
    edit([{"type": "set_brand", "brand": {"name": "War Era", "background": BG, "foreground": FG, "accent": RED, "logoAssetId": logo}},
          clip(id="vo", trackId="voice", kind="audio", name="Voiceover", start=0, duration=33.82, assetId=ids["voice.mp3"]),
          clip(id="music", trackId="music", kind="audio", name="Music", start=0, duration=END, assetId=ids["music-a.mp3"], volume=0.3, fadeIn=0.4, fadeOut=1.5)],
         "ops-audio")


SAFE = {"safeX": 0, "safeY": 0.076, "safeWidth": 1, "safeHeight": 0.62}  # map screenshot without status bar / bottom panels
TAGS = ["FREE", "ONLINE", "PLAYER-RUN"]


def plan():
    ids = json.load(open(f"{W}/asset-ids.json"))
    logo = ids["logo.svg"]
    sk, ba, co, po, mp = ids["skills.png"], ids["battle.png"], ids["companies.png"], ids["politic.png"], ids["war-era.png"]
    t0 = lambda i: WORDS[i]["start"]
    hook_words = [t0(wi("pays")), t0(wi("most")), t0(wi("wins"))]
    WL, WR = {"kind": "whip-left", "duration": 0.2}, {"kind": "whip-right", "duration": 0.2}
    card = {"dim": 0.8, "maxWidth": 0.95}
    beats = [
        ("Tired", 0, "hf-media-hook", ids["meme1.png"], {"title": "PAY TO WIN?", "label": "STRATEGY GAMES", "dim": 0.6, "wordTimes": hook_words}, None),
        ("War", 0, "hf-brand-outro", logo, {"variant": "reveal", "title": "WAR ERA", "subtitle": "is different", "glow": 0.9, "titleSize": 0.2, "titleY": 0.46}, WL),
        ("A", 13, "hf-image-camera", mp, {**SAFE, "title": "A WORLD AT WAR", "tags": TAGS, "tagsY": 0.2, "fromX": 0.5, "fromY": 0.4, "targetX": 0.45, "targetY": 0.42,
                                           "fromZoom": 1, "zoom": 1.3, "moveSeconds": 1.2, "pinX": 0.447, "pinY": 0.468}, {"kind": "zoom-through", "duration": 0.3}),
        ("run", 0, "hf-image-camera", mp, {**SAFE, "title": "RUN BY REAL PLAYERS", "tags": TAGS, "tagsY": 0.2, "fromX": 0.45, "fromY": 0.42, "targetX": 0.447, "targetY": 0.468,
                                           "fromZoom": 1.3, "zoom": 2.0, "moveSeconds": 0.8}, None),
        ("Join", 0, "hf-screen-focus", sk, {**card, "title": "JOIN AS A CITIZEN", "cropX": 0.027, "cropY": 0.157, "cropWidth": 0.946, "cropHeight": 0.132,
                                            "highlightX": 0.30, "highlightY": 0.54, "highlightWidth": 0.44, "highlightHeight": 0.17}, WL),
        # Real battle bar sits at y 578–662 px of 1624; crop 395–687 px → bar at 0.627 of the crop.
        ("Fight", 0, "hf-screen-focus", ba, {**card, "title": "FIGHT BATTLES", "cropX": 0.0, "cropY": 0.243, "cropWidth": 1.0, "cropHeight": 0.18,
                                             "highlightX": 0.0, "highlightY": 0.627, "highlightWidth": 1.0, "highlightHeight": 0.288,
                                             "counterFrom": 50, "counterTo": 69.89, "counterDecimals": 2, "counterSuffix": "%", "counterStart": 0.4,
                                             "counterDuration": 1.4, "counterBar": True, "barRegion": [0, 0.627, 0.7, 0.288]}, WR),
        ("conquer", 0, "hf-image-camera", mp, {**SAFE, "title": "CONQUER TERRITORY", "fromX": 0.447, "fromY": 0.468, "targetX": 0.737, "targetY": 0.203,
                                               "fromZoom": 1.7, "zoom": 2.3, "moveSeconds": 0.8}, WL),
        ("Found", 0, "hf-screen-focus", co, {**card, "title": "FOUND COMPANIES", "cropX": 0.04, "cropY": 0.496, "cropWidth": 0.92, "cropHeight": 0.284,
                                             "highlightX": 0.2, "highlightY": 0.27, "highlightWidth": 0.32, "highlightHeight": 0.17}, WR),
        ("trade", 0, "hf-screen-focus", co, {**card, "maxHeight": 0.62, "title": "TRADE & BUILD", "cropX": 0.04, "cropY": 0.0998, "cropWidth": 0.8, "cropHeight": 0.0567,
                                             "highlightX": 0.01, "highlightY": 0.04, "highlightWidth": 0.98, "highlightHeight": 0.92,
                                             "card2Crop": [0.04, 0.2106, 0.92, 0.2432], "card2Highlight": [0.03, 0.73, 0.82, 0.2]}, WL),
        ("Run", 0, "hf-screen-focus", po, {**card, "title": "RUN FOR OFFICE", "cropX": 0.0267, "cropY": 0.2204, "cropWidth": 0.946, "cropHeight": 0.0517,
                                           "highlightX": 0.78, "highlightY": 0.05, "highlightWidth": 0.15, "highlightHeight": 0.9}, WR),
        ("write", 0, "hf-screen-focus", po, {**card, "maxHeight": 0.62, "title": "WRITE THE LAWS", "cropX": 0.04, "cropY": 0.3325, "cropWidth": 0.92, "cropHeight": 0.0651,
                                             "highlightX": 0.02, "highlightY": 0.05, "highlightWidth": 0.96, "highlightHeight": 0.9,
                                             "card2Crop": [0.04, 0.4064, 0.92, 0.077], "card3Crop": [0.04, 0.4913, 0.92, 0.08]}, WL),
        ("lead", 0, "hf-screen-focus", sk, {**card, "title": "LEAD YOUR NATION", "cropX": 0.027, "cropY": 0.157, "cropWidth": 0.946, "cropHeight": 0.132,
                                            "highlightX": 0.29, "highlightY": 0.70, "highlightWidth": 0.5, "highlightHeight": 0.17}, WR),
        ("No", 0, "hf-color-card", None, {"title": "NO PAY TO WIN", "label": "WAR ERA"}, {"kind": "zoom-through", "duration": 0.25}),
        ("100", 0, "hf-color-card", None, {"title": "FREE", "counterFrom": 0, "counterTo": 100, "counterSuffix": "%", "counterDuration": 0.85, "counterY": 0.4}, None),
        ("Choose", 0, "hf-brand-outro", logo, {"title": "CHOOSE YOUR SIDE", "items": TAGS, "cta": "WARERA.IO · JOIN FREE", "glow": 0.8}, WL),
    ]
    out, last = [], 0
    for kw, after, scene, media, props, tr in beats:
        i = wi(kw, max(after, last))
        last = i + 1
        b = {"wordIndex": i, "keyword": WORDS[i]["text"], "sceneId": scene, "props": props, "transition": tr}
        if media:
            b["mediaAssetId"] = media
        out.append(b)
    p = {"voiceClipId": "vo", "trackId": "visual", "words": WORDS, "beats": out}
    json.dump(p, open(f"{W}/keyword-plan.json", "w"), indent=1)
    return p


def visual():
    t = cli("get", "--project", P)["timeline"]
    vis = [c for c in t["clips"] if c.get("motion", {}).get("htmlPackageId", "").startswith("hf-")]
    json.dump(vis, open(f"{W}/visual-clips.json", "w"), indent=1)
    return t, vis


def finish():
    """Captions under punch-ins only, exact end frame, brand font, measured ducking."""
    t, vis = visual()
    outro = max(vis, key=lambda c: c["start"])
    ops = [{"type": "update_clip", "clipId": outro["id"], "changes": {"duration": 1020 / 30 - outro["start"]}}]
    wins = [(c["start"], c["start"] + c["duration"]) for c in vis if c["motion"]["htmlPackageId"] == "hf-screen-focus"]
    inwin = lambda w: any(a <= w["start"] < b - 0.05 for a, b in wins)
    cues, cur = [], []
    for w in WORDS:
        if not inwin(w):
            if cur: cues.append(cur); cur = []
            continue
        cur.append(w)
        if w["text"][-1] in ".,?!":
            cues.append(cur); cur = []
    if cur: cues.append(cur)
    ops.append({"type": "add_captions", "sourceClipId": "vo", "stylePreset": "word-pop", "maxWordsPerCaption": 3,
                "cues": [{"start": c[0]["start"], "end": c[-1]["end"], "text": " ".join(x["text"] for x in c),
                          "words": [{"text": x["text"], "start": x["start"], "end": x["end"]} for x in c]} for c in cues]})
    edit(ops, "ops-finish")
    t = cli("get", "--project", P)["timeline"]
    cap = [x["id"] for x in t["tracks"] if x["name"] == "Captions"][0]
    edit([{"type": "update_clip", "clipId": c["id"], "changes": {"y": 0.79, "height": 0.13, "accentColor": RED, "fontSize": 84}}
          for c in t["clips"] if c["trackId"] == cap], "ops-captions")
    out = cli("brand-font", P, "--revision", str(rev()), "--file", f"{A}/fonts/saira.woff2", "--family", "Saira", "--license", "SIL Open Font License 1.1")
    print("brand-font ->", out.get("revision") or out.get("project", {}).get("revision"))
    json.dump({"voiceClipIds": ["vo"], "musicClipIds": ["music"]}, open(f"{W}/duck.json", "w"))
    d = cli("duck-music", "--file", f"{W}/duck.json", "--project", P, "--revision", str(rev()))
    print("duck margin", round(d["comparison"]["marginDb"], 1), "->", round(d["after"]["marginDb"], 1), "met", d["targetMet"])
    edit(d["operations"], "ops-duck")
    print(json.dumps(cli("check", "--project", P))[:300])


def review(times="1,3.6,5.6,8,10.6,12.6,15,15.6,17.4,18.6,20.4,22.6,24,25.6,27.5,29.2,31,33.6"):
    import collections
    r = rev()
    ct = cli("check-text", "--project", P, "--revision", str(r))
    print(collections.Counter((i["severity"], i["code"]) for i in ct["issues"]))
    for i in ct["issues"]:
        if i["code"] != "TEXT_CONTRAST_REVIEW": print(" ", i["clipId"][:10], round(i["time"], 2), i["code"], i.get("value"))
    cli("snapshot", "--project", P, "--revision", str(r), "--output", f"{W}/review-r{r}", "--times", times)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{W}/review-r{r}/frame-%03d.png", "-vf", "scale=240:427,tile=9x2:padding=4",
                    "-frames:v", "1", f"{W}/review-r{r}/sheet.png"], env=ENV, check=True)
    print(f"{W}/review-r{r}/sheet.png")


if __name__ == "__main__":
    step = sys.argv[1]
    if step == "setup":
        setup(); audio()
    elif step == "plan":
        plan()
        r = cli("keyword-scenes", P, "--revision", str(rev()), "--file", f"{W}/keyword-plan.json", "--dry-run", check=False)
        json.dump(r, open(f"{W}/keyword-dryrun.json", "w"), indent=1)
        print(json.dumps({k: v for k, v in r.items() if k not in ("operations",)}, indent=1)[:4000])
    elif step == "apply":
        r = cli("keyword-scenes", P, "--revision", str(rev()), "--file", f"{W}/keyword-plan.json")
        print("applied ->", r.get("revision") or r.get("project", {}).get("revision"))
    elif step == "finish":
        finish()
    elif step == "review":
        review(*sys.argv[2:])
