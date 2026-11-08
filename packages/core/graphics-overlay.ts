import { z } from 'zod';
import { clipSchema, trackSchema, timelineDuration, type Timeline } from './schema.js';
import { editorOperationSchema } from './operations.js';
export const graphicsOverlaySchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9:_-]{1,80}$/),
  kind: z.enum(['picture_in_picture', 'callout', 'chapter', 'chart', 'quote']),
  start: z.number().finite().nonnegative(), duration: z.number().finite().min(.3).max(3600),
  title: z.string().trim().min(1).max(160), body: z.string().max(600).optional(),
  asset_id: z.string().max(100).optional(), source_start: z.number().finite().nonnegative().default(0),
  side: z.enum(['left', 'right']).default('right'),
  values: z.array(z.number().finite().nonnegative()).min(1).max(12).optional(),
  source: z.string().max(200).optional(),
}).strict();
/** Read-only proposal: compose actual content over footage without replacing it or inventing facts. */
export function planGraphicsOverlay(timeline: Timeline, raw: z.input<typeof graphicsOverlaySchema>, media: { id: string; kind: string; duration?: number }[]) {
  const input = graphicsOverlaySchema.parse(raw), end = timelineDuration(timeline);
  if (input.start + input.duration > end + .001) throw new Error('Keep the overlay inside the current film duration.');
  if (timeline.clips.some(c => c.id === input.id)) throw new Error('This overlay ID already exists. Edit it at the current revision instead of duplicating it.');
  const trackId = 'graphics', track = timeline.tracks.find(t => t.id === trackId);
  if (track?.locked || track?.hidden) throw new Error('Choose an unlocked visible graphics track.');
  const operations: z.infer<typeof editorOperationSchema>[] = track ? [] : [{ type: 'add_track', track: trackSchema.parse({ id: trackId, name: 'Graphics', kind: 'visual' }) }];
  const portrait = timeline.height > timeline.width, width = portrait ? .42 : .36, height = portrait ? .24 : .42;
  const box = { x: input.side === 'right' ? .94 - width : .06, y: .12, width, height };
  const common = { id: input.id, trackId, start: input.start, duration: input.duration, name: input.title, ...box, fadeIn: Math.min(.25, input.duration / 4), fadeOut: Math.min(.2, input.duration / 4) };
  if (input.kind === 'picture_in_picture') {
    const asset = media.find(item => item.id === input.asset_id);
    if (!asset || !['image', 'video'].includes(asset.kind)) throw new Error('Choose an actual image or video from this project for picture-in-picture.');
    if (asset.kind === 'video' && asset.duration && input.source_start + input.duration > asset.duration + .01) throw new Error('The picture-in-picture exceeds its source duration.');
    operations.push({ type: 'add_clip', clip: clipSchema.parse({ ...common, kind: asset.kind, assetId: asset.id, trimStart: input.source_start, fit: 'contain', volume: 0 }) });
  } else {
    if (input.kind === 'chart' && (!input.values || !input.source)) throw new Error('Charts require actual supplied values and their source.');
    const chapter = input.kind === 'chapter';
    operations.push({ type: 'add_clip', clip: clipSchema.parse({ ...common, ...(chapter ? { x: .06, y: .65, width: .88, height: .24 } : {}), kind: 'motion', motion: {
      blockId: input.kind === 'chart' ? 'chart' : input.kind === 'quote' ? 'quote' : 'title', styleId: timeline.style?.id || 'signal-type',
      ...(input.kind === 'chart' || input.kind === 'quote' ? {} : { htmlPackageId: 'hf-type-reveal' }),
      props: input.kind === 'chart' ? { title: input.title, values: input.values, source: input.source } : input.kind === 'quote' ? { quote: input.title, author: input.body || '' } : { title: input.title, subtitle: input.body || '' },
    } }) });
  }
  operations.forEach(op => editorOperationSchema.parse(op));
  return { operations, note: 'Read-only proposal. Apply these operations at the current revision, then inspect actual frames. Keep faces, important UI and subtitles clear; adjust the box after looking. Original footage and audio are preserved. No demo content or invented statistics.' };
}
