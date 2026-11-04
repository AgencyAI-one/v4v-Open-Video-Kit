import type { Timeline } from "./schema.js";
import { timelineDuration } from "./schema.js";
import { creativeStyle } from "./library.js";
import { checkTimeline } from "./check.js";
import { styleProfileSchema } from "./style-profile.js";
import { z } from "zod";
import { factoryBriefSchema, factorySourcesSchema, factoryScriptSchema, factoryFactsSchema, factoryStoryboardSchema, factoryFrameReviewSchema, type FactoryRun, type FactorySubmission } from "./factory-schema.js";

export type FactoryProject = { timeline: Timeline; assets: Array<{ id: string; hasAudio: boolean }> };
export type FactoryValidationPorts = {
  artifact: (stage: FactorySubmission["stage"]) => Promise<unknown>;
  project: (id: string, revision: number) => Promise<FactoryProject>;
  assembly: () => Promise<{ project: FactoryProject }>;
  verifyEvidence: () => Promise<void>;
  timelineHash: (timeline: Timeline) => string;
  invalid: (message: string) => never;
};
type Invalid = FactoryValidationPorts["invalid"];
const unique = (invalid: Invalid, values: string[], label: string) => { if (new Set(values).size !== values.length) invalid(`Duplicate ${label}.`); };
const refs = (invalid: Invalid, values: string[], known: Set<string>, label: string) => { for (const value of values) if (!known.has(value)) invalid(`Unknown ${label}: ${value}.`); };
const plannedStyle = (id: string) => { if (!styleProfileSchema.shape.id.safeParse(id).success) creativeStyle(id); };
export const factoryHasAudio = (project: FactoryProject) => project.timeline.clips.some(clip => ["audio", "video", "shot"].includes(clip.kind) && clip.volume > 0 && !project.timeline.tracks.find(track => track.id === clip.trackId)?.muted && !project.timeline.tracks.find(track => track.id === clip.trackId)?.hidden && project.assets.some(asset => asset.hasAudio && asset.id === (clip.assetId || clip.shot?.resultAssetId)));

/** Identical stage gates for local and account-backed coordinators. Ports must verify real owned snapshots/evidence. */
export async function validateFactoryStage(run: FactoryRun, submission: FactorySubmission, ports: FactoryValidationPorts) {
  const invalid = ports.invalid;
  if (submission.stage === "brief") { for (const style of submission.artifact.styles) plannedStyle(style); return; }
  if (submission.stage === "sources") { unique(invalid, submission.artifact.sources.map(source => source.id), "source IDs"); return; }
  const sources = factorySourcesSchema.parse(await ports.artifact("sources")), sourceIds = new Set(sources.sources.map(source => source.id));
  const checkScript = (script: z.infer<typeof factoryScriptSchema>) => { unique(invalid, script.scenes.map(scene => scene.id), "scene IDs"); for (const scene of script.scenes) refs(invalid, scene.sourceIds, sourceIds, "script source"); };
  if (submission.stage === "script") { checkScript(submission.artifact); return; }
  if (submission.stage === "facts") {
    const facts = submission.artifact; unique(invalid, facts.claims.map(claim => claim.id), "claim IDs"); checkScript(facts.approvedScript);
    for (const claim of facts.claims) { refs(invalid, claim.sourceIds, sourceIds, "claim source"); if (claim.status === "verified" && !claim.sourceIds.length) invalid("A verified claim needs a source."); }
    const verified = new Set(facts.claims.filter(claim => claim.status === "verified").map(claim => claim.id)); for (const scene of facts.approvedScript.scenes) refs(invalid, scene.claimIds, verified, "verified claim");
    return;
  }
  const brief = factoryBriefSchema.parse(await ports.artifact("brief")), facts = factoryFactsSchema.parse(await ports.artifact("facts"));
  if (submission.stage === "storyboard") {
    const board = submission.artifact; plannedStyle(board.styleId); if (!brief.styles.includes(board.styleId)) invalid("Storyboard style must come from the brief.");
    unique(invalid, board.scenes.map(scene => scene.id), "storyboard scene IDs"); const scriptIds = facts.approvedScript.scenes.map(scene => scene.id);
    if (JSON.stringify(scriptIds) !== JSON.stringify(board.scenes.map(scene => scene.id))) invalid("Storyboard scenes must match the approved script in order.");
    let end = 0; for (const scene of board.scenes) { if (Math.abs(scene.start - end) > 1 / brief.fps) invalid("Storyboard timing must be contiguous."); end = scene.start + scene.duration; refs(invalid, scene.sourceIds, sourceIds, "storyboard source"); }
    if (Math.abs(end - brief.duration) > 1 / brief.fps) invalid("Storyboard duration differs from the brief."); return;
  }
  if (submission.stage === "assembly") {
    const { projectId, revision, sceneClips } = submission.artifact, snapshot = await ports.project(projectId, revision), board = factoryStoryboardSchema.parse(await ports.artifact("storyboard"));
    try { creativeStyle(board.styleId, snapshot.timeline.styleProfiles); } catch { invalid("The storyboard's style profile must be embedded in the assembled timeline."); }
    const [w, h] = brief.aspect.split(":").map(Number);
    if (Math.abs(snapshot.timeline.width / snapshot.timeline.height - w / h) > .01 || snapshot.timeline.fps !== brief.fps || Math.abs(timelineDuration(snapshot.timeline) - brief.duration) > 1 / brief.fps) invalid("Montage format, fps or duration differs from the approved brief.");
    if (factoryHasAudio(snapshot) !== (brief.audio !== "silent")) invalid("Montage audio differs from the approved brief. Supply the requested sound or explicitly revise the brief.");
    unique(invalid, sceneClips.map(scene => scene.sceneId), "assembly scene IDs");
    if (sceneClips.length !== board.scenes.length) invalid("Map every storyboard scene to editable clips.");
    for (const scene of board.scenes) {
      const mapping = sceneClips.find(item => item.sceneId === scene.id); if (!mapping) invalid(`Missing scene ${scene.id}.`);
      refs(invalid, mapping!.clipIds, new Set(snapshot.timeline.clips.map(clip => clip.id)), "montage clip");
      if (!snapshot.timeline.clips.some(clip => mapping!.clipIds.includes(clip.id) && clip.kind !== "audio" && !snapshot.timeline.tracks.find(track => track.id === clip.trackId)?.hidden && clip.start < scene.start + scene.duration && clip.start + clip.duration > scene.start)) invalid(`Scene ${scene.id} has no visible clip in its time range.`);
    }
    return;
  }
  const { project } = await ports.assembly();
  if (!run.evidence || run.evidence.iteration !== run.iteration || run.evidence.timelineHash !== ports.timelineHash(project.timeline)) invalid("Prepare actual preview evidence before reviewing this revision.");
  await ports.verifyEvidence();
  if (submission.stage === "frame-review") {
    const review = submission.artifact; unique(invalid, review.findings.map(finding => finding.id), "finding IDs");
    for (const time of review.inspectedTimes) if (!run.evidence!.frames.some(frame => Math.abs(frame.time - time) < .000001)) invalid("A reviewed frame must exist in the recorded evidence.");
    for (const frame of run.evidence!.frames) if (!review.inspectedTimes.some(time => Math.abs(frame.time - time) < .000001)) invalid("Inspect every recorded preview frame before submitting the review.");
    for (const finding of review.findings) { if (finding.time >= timelineDuration(project.timeline)) invalid("Review finding is outside the movie."); if (finding.clipId) refs(invalid, [finding.clipId], new Set(project.timeline.clips.map(clip => clip.id)), "review clip"); }
    return;
  }
  if (submission.stage === "judgement" && submission.artifact.decision === "accept") {
    const judge = submission.artifact, review = factoryFrameReviewSchema.parse(await ports.artifact("frame-review")), checks = checkTimeline(project.timeline, project.assets.map(asset => asset.id));
    if (!checks.ok || review.findings.some(finding => finding.severity === "P0") || judge.criteria.some(criterion => !criterion.passed)) invalid("Blocking findings or failed criteria cannot be accepted.");
    const warnings = new Set(judge.acceptedWarnings.map(warning => warning.code)); for (const issue of [...checks.issues, ...review.findings]) if (!warnings.has(issue.code)) invalid(`Review or repair warning ${issue.code} explicitly.`);
    if (!judge.motionReviewed || factoryHasAudio(project) && !judge.audioReviewed) invalid("Acceptance needs a recorded motion review and an audio review for audible sources.");
    if (brief.audio !== "silent" && (!run.evidence?.audio || run.evidence.audio.silent)) invalid("Acceptance needs a measured, non-silent audio mix for this revision. Prepare fresh review evidence.");
  }
}
