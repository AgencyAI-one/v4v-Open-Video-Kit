export function editorProjectPath(projectId: string) {
  return `/video-editor?${new URLSearchParams({ project: projectId })}`;
}
