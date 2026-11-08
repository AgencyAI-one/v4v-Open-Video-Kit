import { expect, it } from 'vitest';
import { emptyTimeline, clipSchema } from '../packages/core/schema.js';
import { applyEditorOperations } from '../packages/core/operations.js';
import { planGraphicsOverlay } from '../packages/core/graphics-overlay.js';
import { getStartedGuide } from '../packages/core/agent-guide.js';
const timeline = { ...emptyTimeline(), version: 2 as const, width: 960, height: 540, clips: [clipSchema.parse({ id: 'source', kind: 'video', assetId: 'recording', trackId: 'visual', start: 0, duration: 20 })] };
it('adds real editable overlays while preserving source, duration and audio, with no invented chart data', () => {
  const media = [{ id: 'recording', kind: 'video', duration: 20 }];
  for (const kind of ['callout', 'chapter', 'picture_in_picture'] as const) {
    const result = planGraphicsOverlay(timeline, { id: kind, kind, start: 2, duration: 4, title: 'Actual chapter', asset_id: 'recording', source_start: 3 }, media);
    const changed = applyEditorOperations(timeline, result.operations);
    expect(changed.clips[0]).toEqual(timeline.clips[0]); expect(changed.clips).toHaveLength(2);
    const overlay = changed.clips[1]; expect(overlay.width).toBeLessThan(1);
    if (kind === 'picture_in_picture') { expect(overlay.volume).toBe(0); expect(overlay.assetId).toBe('recording'); }
    else expect(overlay.motion?.htmlPackageId).toBe('hf-type-reveal');
  }
  expect(() => planGraphicsOverlay(timeline, { id: 'bad', kind: 'chart', start: 0, duration: 3, title: 'Growth' }, media)).toThrow('actual supplied values');
  expect(() => planGraphicsOverlay(timeline, { id: 'bad', kind: 'picture_in_picture', start: 0, duration: 3, title: 'Real insert', asset_id: 'missing' }, media)).toThrow('actual image or video');
});
it('offers novice-friendly purposes, free text and aspect ratio separately, without re-asking supplied choices', () => {
  const env = { kind: 'local' as const, renderReady: true, projectCount: 0, captureAvailable: true, phoneUploadAvailable: false, paidAnalysisAvailable: false, credits: null, galleryRecipeIds: [] };
  const start = getStartedGuide({ path: 'recording', language: 'uk' }, env);
  expect(start.videoBrief.types.map(t => t.value)).toEqual(expect.arrayContaining(['presentation', 'advertisement', 'podcast', 'tutorial']));
  expect(start.videoBrief.customTypeAllowed).toBe(true); expect(start.videoBrief.questions).toHaveLength(2);
  expect(getStartedGuide({ video_type: 'My own format', aspect_ratio: '16:9' }, env).videoBrief.questions).toEqual([]);
});
