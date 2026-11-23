import { z } from "zod";
import { captionWordSchema } from "./schema.js";

export const narrationAlignmentSchema = z.object({
  script: z.string().trim().min(1).max(16000),
  words: z.array(captionWordSchema).min(1).max(2000),
  pronunciation: z.array(z.object({ written: z.string().trim().min(1).max(100), spoken: z.string().trim().min(1).max(100) }).strict()).max(80).default([]),
}).strict();

const numberWords: readonly [readonly string[], readonly string[], readonly string[]][] = [
  [
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "),
    ["", "", ..."twenty thirty forty fifty sixty seventy eighty ninety".split(" ")],
    ["", ..."one two three four five six seven eight nine".split(" ").map(word => word + " hundred")],
  ],
  [
    "нуль один два три чотири п'ять шість сім вісім дев'ять десять одинадцять дванадцять тринадцять чотирнадцять п'ятнадцять шістнадцять сімнадцять вісімнадцять дев'ятнадцять".split(" "),
    ["", "", ..."двадцять тридцять сорок п'ятдесят шістдесят сімдесят вісімдесят дев'яносто".split(" ")],
    ["", ..."сто двісті триста чотириста п'ятсот шістсот сімсот вісімсот дев'ятсот".split(" ")],
  ],
];
const tokens = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[’‘ʼ]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];
const numericPhrases = new Map<string, string>();
for (const [language, [units, tens, hundreds]] of numberWords.entries()) {
  for (let n = 20; n < 1000; n++) {
    const lower = n % 100, unit = n % 10, hundred = Math.floor(n / 100);
    const low = lower < 20 ? lower ? units[lower] : "" : [tens[Math.floor(lower / 10)], unit ? units[unit] : ""].filter(Boolean).join(" ");
    const phrase = [hundreds[hundred], low].filter(Boolean).join(" ");
    numericPhrases.set(phrase, String(n));
    if (language === 0 && hundred && lower) numericPhrases.set(hundreds[hundred] + " and " + low, String(n));
  }
  units.forEach((word, n) => numericPhrases.set(word, String(n)));
}
numericPhrases.set("дві", "2");
numericPhrases.set("одна", "1");
type Token = { value: string; from: number; to: number };

function normalize(input: string[], aliases: Map<string, string>) {
  const raw = input.flatMap((text, i): Token[] => tokens(text).map(value => ({ value, from: i, to: i })));
  const max = Math.max(5, ...[...aliases.keys()].map(key => key.split(" ").length));
  const result: Token[] = [];
  for (let i = 0; i < raw.length;) {
    let size = Math.min(max, raw.length - i), value: string | undefined;
    for (; size > 0; size--) {
      const phrase = raw.slice(i, i + size).map(item => item.value).join(" ");
      value = aliases.get(phrase) ?? numericPhrases.get(phrase);
      if (value !== undefined) break;
    }
    const consumed = size || 1;
    result.push({ value: value ?? raw[i].value, from: raw[i].from, to: raw[i + consumed - 1].to });
    i += consumed;
  }
  return result;
}

/** Map equivalent text spans onto measured words. Unmatched script text receives no guessed timestamps. */
export function alignNarrationWords(raw: z.input<typeof narrationAlignmentSchema>) {
  const input = narrationAlignmentSchema.parse(raw), script = input.script.split(/\s+/), aliases = new Map<string, string>();
  if (input.words.some((word, i) => word.end <= word.start || i > 0 && word.start < input.words[i - 1].start)) throw new Error("Use ordered source words with positive durations.");
  for (const [i, pair] of input.pronunciation.entries()) {
    for (const phrase of [pair.written, pair.spoken]) {
      const normalized = tokens(phrase).join(" ");
      if (!normalized || aliases.has(normalized) && aliases.get(normalized) !== `alias:${i}`) throw new Error("Use distinct, nonempty pronunciation aliases.");
      aliases.set(normalized, `alias:${i}`);
    }
  }
  const a = normalize(script, aliases), b = normalize(input.words.map(word => word.text), aliases);
  const width = b.length + 1;
  if (!a.length || !b.length || a.length * b.length > 4_000_000) throw new Error("Use a smaller section containing script and source words.");
  const steps = new Uint8Array((a.length + 1) * width);
  let prev = Uint16Array.from({ length: width }, (_, col) => col);
  for (const [i, word] of a.entries()) {
    const row = new Uint16Array(width);
    row[0] = i + 1;
    for (let j = 1; j < width; j++) {
      const match = word.value === b[j - 1].value, diagonal = prev[j - 1] + (match ? 0 : 2), skipScript = prev[j] + 1, skipSource = row[j - 1] + 1;
      const best = Math.min(diagonal, skipScript, skipSource);
      row[j] = best;
      steps[(i + 1) * width + j] = diagonal === best ? match ? 1 : 2 : skipScript === best ? 3 : 4;
    }
    prev = row;
  }
  const matches = [], unmatchedScript = new Set<number>(), unmatchedSource = new Set<number>();
  const record = (used: Set<number>, span: Token) => { for (let index = span.from; index <= span.to; index++) used.add(index); };
  for (let i = a.length, j = b.length; i || j;) {
    const step = i && j ? steps[i * width + j] : i ? 3 : 4;
    if (step === 1) {
      const written = a[--i], spoken = b[--j];
      matches.push({ text: script.slice(written.from, written.to + 1).join(" "), scriptFrom: written.from, scriptTo: written.to,
        sourceFrom: spoken.from, sourceTo: spoken.to, start: input.words[spoken.from].start, end: input.words[spoken.to].end });
    } else {
      if (step === 2 || step === 3) record(unmatchedScript, a[--i]);
      if (step === 2 || step === 4) record(unmatchedSource, b[--j]);
    }
  }
  const sorted = matches.reverse().filter(span => {
    for (let i = span.scriptFrom; i <= span.scriptTo; i++) if (unmatchedScript.has(i)) return false;
    for (let i = span.sourceFrom; i <= span.sourceTo; i++) if (unmatchedSource.has(i)) return false;
    return true;
  });
  const aligned: typeof sorted = [];
  for (const span of sorted) {
    const last = aligned.at(-1);
    if (last && (last.scriptTo >= span.scriptFrom || last.sourceTo >= span.sourceFrom)) {
      last.scriptTo = Math.max(last.scriptTo, span.scriptTo);
      last.sourceTo = Math.max(last.sourceTo, span.sourceTo);
      last.text = script.slice(last.scriptFrom, last.scriptTo + 1).join(" ");
      last.end = Math.max(last.end, span.end);
    } else aligned.push(span);
  }
  const unmatched = (list: Set<number>, text: string[]) => [...list].sort((a, b) => a - b).map(index => ({ index, text: text[index] }));
  return { status: unmatchedScript.size || unmatchedSource.size ? "review" : "matched",
    words: aligned, unmatchedScript: unmatched(unmatchedScript, script), unmatchedSource: unmatched(unmatchedSource, input.words.map(word => word.text)) };
}
