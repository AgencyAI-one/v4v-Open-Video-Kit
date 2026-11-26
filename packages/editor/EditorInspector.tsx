"use client";
import { EditorMessage, useEditorTranslator } from "./i18n.js";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { editorMaxSeconds, reflowCaptionLayer, type EditorClip, type EditorMedia, type Timeline } from "../core/schema.js";
import { ACTIVE_WORD_EFFECTS, TEXT_STYLE_PRESETS, TEXT_ANIMATIONS, textStyleSchema, textPreset, type TextPresetId } from "../core/text-style.js";
import { EDITOR_FONT_CATALOG, editorFontWeight } from "../core/fonts.js";
import { TextStylePicker } from "./TextStylePicker.js";
import { Icon } from "./EditorIcon.js";
import { useEditorHost } from "./host.js";
import { MotionFields } from "./MotionFields.js";
import s from "./editor.module.css";
function NumberField({
  label,
  value,
  min = 0,
  max = 600,
  step = 0.1,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(Math.round(value * 1000) / 1000));
  useEffect(() => setDraft(String(Math.round(value * 1000) / 1000)), [value]);
  return (
    <label className={s.field}>
      <span>{<EditorMessage text={label} />}</span>
      <input
        type="number"
        value={draft}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() && Number.isFinite(Number(draft)))
            onChange(Math.max(min, Math.min(max, Number(draft))));
          else setDraft(String(value));
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
function NameField({ label, value, maxLength, onChange }: { label: string; value: string; maxLength: number; onChange: (name: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return <label className={s.field}><span>{<EditorMessage text={label} />}</span><input value={draft} maxLength={maxLength}
    onChange={event => setDraft(event.target.value)}
    onBlur={() => { const name = draft.trim(); if (name && name !== value) onChange(name); else setDraft(value); }}
    onKeyDown={event => {
      if (event.key === "Enter") event.currentTarget.blur();
      if (event.key === "Escape") { setDraft(value); event.stopPropagation(); }
    }} /></label>;
}

function InspectorSection({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className={s.inspectorSection} open={open}>
    <summary>{<EditorMessage text={title} />}<Icon name="back" size={13} /></summary>
    <div className={s.inspectorSectionBody}>{children}</div>
  </details>;
}

export function EditorInspector({
  media = [],
  timeline,
  clip,
  onChange,
  onTimeline,
  onReplace,
  onGenerate,
  onCaptions,
}: {
  media?: EditorMedia[];
  timeline: Timeline;
  clip?: EditorClip;
  onChange: (changes: Partial<EditorClip>) => void;
  onTimeline: (changes: Partial<Timeline>) => void;
  onReplace: () => void;
  onGenerate: () => void;
  onCaptions: () => void;
}) {
  const uiT = useEditorTranslator();

  const host = useEditorHost();
  const inspector = useRef<HTMLElement>(null);
  const [wordsPerCaption, setWordsPerCaption] = useState(3);
  const [reflowError, setReflowError] = useState("");
  useEffect(() => { inspector.current?.scrollTo({ top: 0 }); }, [clip?.id]);
  const layer = timeline.tracks.find((t) => t.id === clip?.trackId);
  const locked = layer?.locked;
  if (!clip)
    return (
      <aside ref={inspector} className={s.inspector}>
        <div className={s.panelHeading}>
          <h2><EditorMessage text={"Project"} /></h2>
          <Icon name="settings" size={17} />
        </div>
        <label className={s.field}>
          <span><EditorMessage text={"Canvas format"} /></span>
          <select
            value={`${timeline.width}:${timeline.height}`}
            onChange={(e) => {
              const [width, height] = e.target.value.split(":").map(Number);
              onTimeline({ width, height });
            }}
          >
            <option value="1080:1920">{uiT("9:16 · Vertical")}</option>
            <option value="1920:1080">{uiT("16:9 · Landscape")}</option>
            <option value="1080:1080">{uiT("1:1 · Square")}</option>
            <option value="1080:1350">{uiT("4:5 · Portrait")}</option>
            {!["1080:1920", "1920:1080", "1080:1080", "1080:1350"].includes(
              `${timeline.width}:${timeline.height}`,
            ) ? (
              <option value={`${timeline.width}:${timeline.height}`}>{uiT("Custom")}</option>
            ) : null}
          </select>
        </label>
        <label className={s.field}>
          <span><EditorMessage text={"Frame rate"} /></span>
          <select
            value={timeline.fps}
            onChange={(e) =>
              onTimeline({ fps: Number(e.target.value) as 24 | 25 | 30 | 60, ...(e.target.value === "60" ? { version: 2 as const } : {}) })
            }
          >
            <option value="24">{uiT("24 fps")}</option>
            <option value="25">{uiT("25 fps")}</option>
            <option value="30">{uiT("30 fps")}</option>
            <option value="60">{uiT("60 fps")}</option>
          </select>
        </label>
        <label className={s.field}>
          <span><EditorMessage text={"Background"} /></span>
          <input
            type="color"
            value={timeline.background}
            onChange={(e) => onTimeline({ background: e.target.value })}
          />
        </label>
        <div className={s.inspectorEmpty}>
          <Icon name="settings" size={30} />
          <strong><EditorMessage text={"Fine-tune your story"} /></strong>
          <p><EditorMessage text={"Select a clip to trim it, adjust its sound, or change its position."} /></p>
        </div>
        <div className={s.shortcutList}>
          <span><EditorMessage text={"Play / pause"} /><kbd><EditorMessage text={"Space"} /></kbd>
          </span>
          <span><EditorMessage text={"Split clip"} /><kbd>S</kbd>
          </span>
          <span><EditorMessage text={"Undo"} /><kbd>⌘ Z</kbd>
          </span>
          <span><EditorMessage text={"Save project"} /><kbd>⌘ S</kbd>
          </span>
        </div>
      </aside>
    );
  const temporal = clip.kind === "video" || clip.kind === "audio";
  return (
    <aside ref={inspector} className={s.inspector}>
      <div className={s.panelHeading}>
        <h2><EditorMessage text={"Clip properties"} /></h2>
        <span className={s.kindLabel}>{clip.kind}</span>
      </div>
      {locked ? (
        <p className={s.panelMessage}><EditorMessage text={"This layer is locked. Unlock it in the timeline to edit."} /></p>
      ) : null}
      <fieldset disabled={locked} className={s.inspectorFields}>
        {clip.motion ? <MotionFields clip={clip} media={media} onChange={onChange} /> : null}
        <div className={s.clipIdentity}>
          <NameField key={clip.id} label={clip.kind === "text" || clip.kind === "image" ? uiT("Overlay name") : uiT("Clip name")}
            value={clip.name} maxLength={160} onChange={name => onChange({ name })} />
          {layer ? <NameField key={layer.id} label={uiT("Layer name")} value={layer.name} maxLength={80}
            onChange={name => onTimeline({ tracks: timeline.tracks.map(track => track.id === layer.id ? { ...track, name } : track) })} /> : null}
        </div>
        {clip.kind === "text" ? <>
          <InspectorSection title={uiT("Text & appearance")} open>
            <label className={s.field}>
              <span><EditorMessage text={"Text"} /></span>
              <textarea
                key={`${clip.id}-${clip.text}`}
                defaultValue={clip.text}
                rows={3}
                maxLength={4000}
                onBlur={(e) => onChange({ text: e.target.value, wordTimings: e.target.value === clip.text ? clip.wordTimings : [] })}
              />
            </label>
            <TextStylePicker value={TEXT_STYLE_PRESETS.find(preset => Object.entries(textPreset(preset.id, timeline)).every(([key, value]) => clip[key as keyof EditorClip] === value))?.id || "custom"} onChange={id => onChange(textPreset(id, timeline))} />
            <div className={s.fieldRow}>
              <NumberField
                label={uiT("Font size")}
                value={clip.fontSize}
                min={8}
                max={240}
                step={1}
                onChange={(fontSize) => onChange({ fontSize })}
              />
              <label className={s.field}>
                <span><EditorMessage text={"Color"} /></span>
                <input
                  type="color"
                  value={clip.color}
                  onChange={(e) => onChange({ color: e.target.value })}
                />
              </label>
            </div>
            <div className={s.fieldRow}>
              <NumberField label={uiT("Stroke width")} value={clip.strokeWidth} min={0} max={24} step={1} onChange={strokeWidth => onChange({ strokeWidth })} />
              <label className={s.field}><span><EditorMessage text={"Stroke color"} /></span><input type="color" value={clip.strokeColor} onChange={e => onChange({ strokeColor: e.target.value })} /></label>
            </div>
            <div className={s.fieldRow}>
              <label className={s.field}><span><EditorMessage text={"Font"} /></span><select aria-label={uiT("Font")} value={clip.useBrandFont ? "brand" : clip.customFont ? "custom" : clip.fontFamily} onChange={e => onChange(e.target.value === "brand" ? { useBrandFont: true, customFont: undefined } : { useBrandFont: undefined, customFont: undefined, fontFamily: e.target.value as EditorClip["fontFamily"], fontWeight: editorFontWeight(e.target.value as EditorClip["fontFamily"], clip.fontWeight) as EditorClip["fontWeight"] })}>{timeline.brand?.customFont ? <option value="brand">{timeline.brand.customFont.family}{uiT("· brand font")}</option> : null}{clip.customFont ? <option value="custom" disabled>{clip.customFont.family}{uiT("· saved font")}</option> : null}{EDITOR_FONT_CATALOG.map(font => <option key={font.id} value={font.id}>{<EditorMessage text={font.label} />}{font.bundled ? "" : uiT(" · device font")}</option>)}</select></label>
              <label className={s.field}><span><EditorMessage text={"Weight"} /></span><select aria-label={uiT("Weight")} value={editorFontWeight(clip.fontFamily, clip.fontWeight)} onChange={e => onChange({ fontWeight: Number(e.target.value) as EditorClip["fontWeight"] })}>{([400, 500, 600, 700, 800, 900] as const).filter(weight => weight === editorFontWeight(clip.fontFamily, weight)).map(weight => <option key={weight} value={weight}>{({ 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold", 900: "Black" })[weight]}</option>)}</select></label>
            </div>
            <div className={s.fieldRow}>
              <NumberField label={uiT("Letter spacing (em)")} value={clip.letterSpacing} min={-0.06} max={0.2} step={0.01} onChange={letterSpacing => onChange({ letterSpacing })} />
              <NumberField label={uiT("Line height")} value={clip.lineHeight} min={0.9} max={1.8} step={0.05} onChange={lineHeight => onChange({ lineHeight })} />
            </div>
            <label className={s.field}>
              <span><EditorMessage text={"Text alignment"} /></span>
              <select aria-label={uiT("Text alignment")} value={clip.textAlign ?? "center"} onChange={e => onChange({ textAlign: e.target.value as EditorClip["textAlign"] })}>
                <option value="left">{uiT("Align left")}</option>
                <option value="center">{uiT("Align center")}</option>
                <option value="right">{uiT("Align right")}</option>
              </select>
            </label>
            <label className={s.checkField}><input type="checkbox" checked={clip.textShadow} onChange={e => onChange({ textShadow: e.target.checked })} /><EditorMessage text={"Text shadow"} /></label>
            {clip.textShadow ? <div className={s.fieldRow}>
              <label className={s.field}><span><EditorMessage text={"Shadow color"} /></span><input type="color" value={clip.shadowColor} onChange={e => onChange({ shadowColor: e.target.value })} /></label>
              <NumberField label={uiT("Shadow softness")} value={clip.shadowBlur} max={40} step={1} onChange={shadowBlur => onChange({ shadowBlur })} />
            </div> : null}
            <label className={s.checkField}>
              <input
                type="checkbox"
                checked={clip.textBackground}
                onChange={(e) => onChange({ textBackground: e.target.checked })}
              /><EditorMessage text={"Text background"} /></label>
            {clip.textBackground ? <div className={s.fieldRow}>
              <label className={s.field}><span><EditorMessage text={"Background color"} /></span><input type="color" value={clip.backgroundColor} onChange={e => onChange({ backgroundColor: e.target.value })} /></label>
              <NumberField label={uiT("Background opacity")} value={clip.backgroundOpacity} min={0} max={1} step={0.05} onChange={backgroundOpacity => onChange({ backgroundOpacity })} />
            </div> : null}
            {clip.textBackground ? <div className={s.fieldRow}>
              <label className={s.field}><span><EditorMessage text={"Background fit"} /></span><select aria-label={uiT("Background fit")} value={clip.backgroundFit} onChange={e => onChange({ backgroundFit: e.target.value as EditorClip["backgroundFit"] })}><option value="text">{uiT("Fit each line")}</option><option value="box">{uiT("Full text box")}</option></select></label>
              <NumberField label={uiT("Corner radius")} value={clip.backgroundRadius} max={80} step={1} onChange={backgroundRadius => onChange({ backgroundRadius })} />
            </div> : null}
            <label className={s.checkField}><input type="checkbox" checked={clip.textTransform === "uppercase"} onChange={e => onChange({ textTransform: e.target.checked ? "uppercase" : "none" })} /><EditorMessage text={"Uppercase text"} /></label>
            <button type="button" className={s.secondaryButton} onClick={() => onTimeline({ clips: timeline.clips.map(target => target.kind === "text" && target.trackId === clip.trackId ? { ...target, ...textStyleSchema.strip().parse(clip), fontSize: clip.fontSize } : target) })}><EditorMessage text={"Apply style to this layer"} /></button>
          </InspectorSection>
          {clip.wordTimings.length > 0 ? <InspectorSection title={uiT("Words & timing")}>
            <p className={s.mutedHint}><EditorMessage text={"Edit individual words here to keep their timing. Times are seconds from this caption’s start. Choose a spoken word effect under Motion & sound to highlight or animate each word."} /></p>
            <label className={s.field}><span><EditorMessage text={"Words per caption"} /></span><select aria-label={uiT("Words per caption")} value={wordsPerCaption} onChange={e => setWordsPerCaption(Number(e.target.value))}>{[1, 2, 3, 4, 6, 8].map(count => <option key={count} value={count}>{count} {count === 1 ? uiT("word") : uiT("words")}</option>)}</select></label>
            <button type="button" className={s.secondaryButton} onClick={() => {
              try { const next = reflowCaptionLayer(timeline, clip.trackId, wordsPerCaption); setReflowError(""); onTimeline({ clips: next.clips }); }
              catch (error) { setReflowError((error as Error).message); }
            }}><EditorMessage text={"Split this layer into short captions"} /></button>
            {reflowError ? <p role="alert" className={s.panelMessage}>{reflowError}</p> : null}
            {clip.wordTimings.map((word, index) => <div key={`${clip.id}-${index}`}>
              <NameField label={uiT("Word {p0}", {p0: String(index + 1)})} value={word.text} maxLength={200} onChange={text => {
                const wordTimings = clip.wordTimings.map((item, i) => i === index ? { ...item, text } : item);
                onChange({ text: wordTimings.map(item => item.text).join(" "), wordTimings });
              }} />
              <div className={s.fieldRow}>
                <NumberField label={uiT("Word {p0} start (s)", {p0: String(index + 1)})} value={word.start} max={word.end} step={0.01}
                  onChange={start => onChange({ wordTimings: clip.wordTimings.map((item, i) => i === index ? { ...item, start } : item) })} />
                <NumberField label={uiT("Word {p0} end (s)", {p0: String(index + 1)})} value={word.end} min={word.start} max={clip.duration} step={0.01}
                  onChange={end => onChange({ wordTimings: clip.wordTimings.map((item, i) => i === index ? { ...item, end } : item) })} />
              </div>
            </div>)}
          </InspectorSection> : null}
          <InspectorSection title={uiT("Motion & sound")}>
            <label className={s.field}><span><EditorMessage text={"Spoken word effect"} /></span><select aria-label={uiT("Spoken word effect")} value={clip.activeWordEffect} onChange={e => onChange({ activeWordEffect: e.target.value as EditorClip["activeWordEffect"] })}>{ACTIVE_WORD_EFFECTS.map(effect => <option key={effect} value={effect}>{effect === "none" ? uiT("None") : effect === "pop" ? uiT("Grow + color") : effect === "spin" ? uiT("Twist + color") : effect === "swing" ? uiT("Swing + color") : effect === "shake" ? uiT("Shake + color") : effect === "box" ? uiT("Word marker") : effect === "underline" ? uiT("Underline") : effect === "glow" ? uiT("Neon glow") : uiT("Color highlight")}</option>)}</select></label>
            <label className={s.field}><span><EditorMessage text={"Animation"} /></span><select aria-label={uiT("Animation")} value={clip.textAnimation} onChange={e => onChange({ textAnimation: e.target.value as EditorClip["textAnimation"] })}>{TEXT_ANIMATIONS.map(animation => <option key={animation} value={animation}>{animation}</option>)}</select></label>
            <div className={s.fieldRow}>
              <NumberField label={uiT("Motion strength")} value={clip.animationIntensity} min={0} max={1} step={0.05} onChange={animationIntensity => onChange({ animationIntensity })} />
              <label className={s.field}><span><EditorMessage text={"Accent color"} /></span><input type="color" value={clip.accentColor} onChange={e => onChange({ accentColor: e.target.value })} /></label>
            </div>
            {clip.activeWordEffect === "box" ? <label className={s.field}><span><EditorMessage text={"Active word text"} /></span><input type="color" value={clip.activeWordColor} onChange={e => onChange({ activeWordColor: e.target.value })} /></label> : null}
            {(clip.textAnimation === "karaoke" || clip.activeWordEffect !== "none") && !clip.wordTimings.length ? <p className={s.panelMessage}><EditorMessage text={"Spoken-word effects need timed words from transcription or JSON. Imported SRT keeps cue timing only."} /></p> : null}
            <label className={s.checkField}><input type="checkbox" checked={clip.audioReactive} onChange={e => onChange({ audioReactive: e.target.checked })} /><EditorMessage text={"React to sound"} /></label>
            {clip.audioReactive ? <label className={s.field}><span><EditorMessage text={"Sound source"} /></span><select aria-label={uiT("Sound source")} value={clip.audioSourceClipId || ""} onChange={e => onChange({ audioSourceClipId: e.target.value || undefined })}><option value="">{uiT("All audible tracks")}</option>{timeline.clips.filter(source => source.kind === "audio" || source.kind === "video").map(source => <option key={source.id} value={source.id}>{source.name}</option>)}</select><small><EditorMessage text={"Motion follows audio volume, including trims, speed, fades and mute."} /></small></label> : null}
          </InspectorSection>
        </> : null}
        <InspectorSection title={uiT("Timing & audio")} open={temporal}>
        <div className={s.fieldRow}>
          <NumberField
            label={uiT("Start (s)")}
            value={clip.start}
            max={editorMaxSeconds(timeline) - clip.duration}
            onChange={(start) => onChange({ start })}
          />
          <NumberField
            label={uiT("Duration (s)")}
            value={clip.duration}
            min={0.1}
            max={Math.min(
              editorMaxSeconds(timeline) - clip.start,
              temporal && clip.sourceDuration
                ? (clip.sourceDuration - clip.trimStart) / clip.speed
                : editorMaxSeconds(timeline),
            )}
            onChange={(duration) =>
              onChange({
                duration,
                fadeIn: Math.min(clip.fadeIn, duration / 2),
                fadeOut: Math.min(clip.fadeOut, duration / 2),
              })
            }
          />
        </div>
        {temporal ? (
          <>
            <div className={s.fieldRow}>
              <NumberField
                label={uiT("Trim in (s)")}
                value={clip.trimStart}
                max={
                  clip.sourceDuration
                    ? Math.max(
                        0,
                        clip.sourceDuration - clip.duration * clip.speed,
                      )
                    : 86400
                }
                onChange={(trimStart) => onChange({ trimStart })}
              />
              <NumberField
                label={uiT("Speed")}
                value={clip.speed}
                min={0.25}
                max={4}
                step={0.25}
                onChange={(speed) =>
                  onChange({
                    speed,
                    duration: (clip.duration * clip.speed) / speed,
                    fadeIn: 0,
                    fadeOut: 0,
                  })
                }
              />
            </div>
            <label className={s.field}>
              <span><EditorMessage text={"Volume"} /><b>{Math.round(clip.volume * 100)}%</b>
              </span>
              <input
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={clip.volume}
                onChange={(e) => onChange({ volume: Number(e.target.value) })}
              />
            </label>
          </>
        ) : null}
        </InspectorSection>
        <InspectorSection title={uiT("Fades & transitions")}>
        <div className={s.fieldRow}>
          <NumberField
            label={uiT("Fade in (s)")}
            value={clip.fadeIn}
            max={clip.duration - clip.fadeOut}
            onChange={(fadeIn) => onChange({ fadeIn })}
          />
          <NumberField
            label={uiT("Fade out (s)")}
            value={clip.fadeOut}
            max={clip.duration - clip.fadeIn}
            onChange={(fadeOut) => onChange({ fadeOut })}
          />
        </div>
        <p className={s.mutedHint}><EditorMessage text={"Overlap clips on separate layers and fade the upper clip in for a dissolve."} /></p>
        </InspectorSection>
        {clip.kind !== "audio" ? (
          <InspectorSection title={uiT("Layout")}>
            <div className={s.fieldRow}>
              <NumberField
                label="X (%)"
                value={clip.x * 100}
                min={-100}
                max={200}
                step={1}
                onChange={(x) => onChange({ x: x / 100 })}
              />
              <NumberField
                label="Y (%)"
                value={clip.y * 100}
                min={-100}
                max={200}
                step={1}
                onChange={(y) => onChange({ y: y / 100 })}
              />
            </div>
            <div className={s.fieldRow}>
              <NumberField
                label={uiT("Width (%)")}
                value={clip.width * 100}
                min={1}
                max={300}
                step={1}
                onChange={(width) => onChange({ width: width / 100 })}
              />
              <NumberField
                label={uiT("Height (%)")}
                value={clip.height * 100}
                min={1}
                max={300}
                step={1}
                onChange={(height) => onChange({ height: height / 100 })}
              />
            </div>
            <div className={s.fieldRow}>
              <NumberField
                label={uiT("Rotate (°)")}
                value={clip.rotation}
                min={-360}
                max={360}
                step={1}
                onChange={(rotation) => onChange({ rotation })}
              />
              <label className={s.field}>
                <span><EditorMessage text={"Fit"} /></span>
                <select
                  value={clip.fit}
                  onChange={(e) =>
                    onChange({ fit: e.target.value as EditorClip["fit"] })
                  }
                >
                  <option value="contain">{uiT("Contain")}</option>
                  <option value="contain-blur">{uiT("Contain with blurred fill")}</option>
                  <option value="cover">{uiT("Fill")}</option>
                </select>
              </label>
            </div>
            <label className={s.field}>
              <span><EditorMessage text={"Opacity"} /><b>{Math.round(clip.opacity * 100)}%</b>
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={clip.opacity}
                onChange={(e) => onChange({ opacity: Number(e.target.value) })}
              />
            </label>
          </InspectorSection>
        ) : null}
        <InspectorSection title={uiT("Review & notes")}>
        <div className={s.reviewButtons}>
          <button
            className={clip.review === "keep" ? s.activeFilter : ""}
            onClick={() =>
              onChange({
                review: clip.review === "keep" ? "unreviewed" : "keep",
              })
            }
          >
            <Icon name="check" size={14} /><EditorMessage text={"Keep"} /></button>
          <button
            className={clip.review === "replace" ? s.activeFilter : ""}
            onClick={() =>
              onChange({
                review: clip.review === "replace" ? "unreviewed" : "replace",
              })
            }
          ><EditorMessage text={"Needs work"} /></button>
        </div>
        <label className={s.field}>
          <span><EditorMessage text={"Review notes"} /></span>
          <textarea
            key={`${clip.id}-${clip.note}`}
            defaultValue={clip.note}
            rows={2}
            maxLength={2000}
            placeholder={uiT("What should change in the next take?")}
            onBlur={(e) => onChange({ note: e.target.value })}
          />
        </label>
        </InspectorSection>
        <div className={s.inspectorActions}>
        {clip.assetId ? (
          <>
            <button className={s.secondaryButton} onClick={onReplace}>
              <Icon name="media" size={15} /><EditorMessage text={"Replace from Library"} /></button>
            {host.capabilities.generation ? <button className={s.secondaryButton} onClick={onGenerate}>
              <Icon name="sparkle" size={15} />
              {host.cloudGeneration ? uiT("Create a new Cloud shot") : uiT("Generate a replacement")}
            </button> : null}
          </>
        ) : null}
        {temporal ? (
          <button className={s.secondaryButton} onClick={onCaptions}>
            <Icon name="captions" size={15} /><EditorMessage text={"Create subtitles"} /></button>
        ) : null}
        </div>
      </fieldset>
    </aside>
  );
}
