export const MONTAGE_TASTE_POLICY = `MONTAGE TASTE v1:
Use a task-specific reference, never a universal recolored grid. Derive a coherent palette from the actual icon/UI, choose a distinct bundled typeface and use owned real imagery for the opening hook when available. UI crops stay inside card edges, with no decorative outlines. Keep meaningful content, faces and subtitles unobstructed.
Product facts need a dated listing/source receipt. Evergreen films exclude prices, discounts and invented claims. Respect confirmed output languages; propose the listing language when unspecified and flag mismatched UI/narration rather than silently changing a user's choice.
Write narration to the target length. Generated narration is one intact take at speed=1: rewrite/re-record under the existing approval workflow instead of cutting words or accelerating it. Confirm names/pronunciations before recording. A transcript can catch missing/misheard names but cannot prove stress or voice quality.
Name generated images with film, subject and intended timecode. Deliver one chosen final file; intermediate reviews are not alternative final deliverables. Mix to -14 LUFS (±1), true peak ≤-1.5 dBTP; verify the encoded file.
For existing recordings, preserve speech and user timing unless a precise cut/cleanup is authorized. Word-aligned 1–3 word captions, a strong early quote, emphasis punch-ins at 4–6 s, keyword B-roll and sparse SFX are hypotheses to evaluate on selected recordings, not automatic destructive rules. Never move a quote out of context or remove fillers from a generated narration take.
Review the current revision using an actual 8–12-frame contact sheet, sourced content, language and audio evidence. Passing JSON/layout checks do not prove taste, meaning, motion or pronunciation. Repair real defects, at most two rounds; disclose unknown evidence. A paid reviewer, transcription or retake needs the normal quote/consent and a durable receipt. Never silently change to a more expensive model.`;
export const MONTAGE_CRITERIA = [
  { id: "clean_ui", question: "Are UI cards free of store-art background, cut-off words/corners and unnecessary outlines?", evidence: "contact_sheet" },
  { id: "distinct_treatment", question: "Does this film have its own treatment instead of a recolored previous template?", evidence: "contact_sheet_and_reference" },
  { id: "readable_text", question: "Is text readable and clear of the important subject?", evidence: "contact_sheet" },
  { id: "explains_value", question: "Does the film explain what the product/content is and why it matters?", evidence: "contact_sheet_and_script" },
  { id: "language_match", question: "Do visible UI, titles and narration match the confirmed output languages?", evidence: "contact_sheet_and_transcript" },
  { id: "opening_hook", question: "Is there a relevant visual/question/strong phrase in the opening frame?", evidence: "contact_sheet" },
  { id: "voice_integrity", question: "Is the intended narration complete and intact, with names checked and no swallowed words?", evidence: "final_audio_transcript_and_listening" },
  { id: "sourced_facts", question: "Are factual claims supported by dated sources and are evergreen prices/discounts absent?", evidence: "dated_source_receipts" },
] as const;
