# Portable projects

Studio's **Projects → Download project with media** creates a standard `.v4v.zip`. **Open project ZIP** creates a new project, preserving the timeline, styles, media and provenance. It never overwrites the current project. Save current edits first. V4V and local Studio use the same archive format; account permissions and sharing are not transferred.

```sh
v4v bundle export --project demo --output demo.v4v.zip --revision 3 --json
v4v bundle import demo.v4v.zip --id imported --json
```

`export_editor_bundle` and `import_editor_bundle` accept a `.zip` path in their existing `directory` argument. MCP paths remain confined to the configured workspace. MCP and CLI ZIP exports create missing parent directories. MCP never replaces an existing file; CLI file exports refuse to replace one unless `--overwrite` is supplied.

A ZIP contains `bundle.json` (the versioned disk project manifest) and `assets/<sha256>` files. Media paths are content hashes; renewable playback URLs, credentials and host filesystem paths are absent. Provenance may contain the original public source URL. Import verifies hashes, declared sizes, media types, durations and dimensions before creating the project. V4V assigns account-local media IDs and remaps every reference, including nested motion/shot media, logos and covers.

ZIP uploads and expanded contents are limited to 100 MiB; the manifest is limited to 4 MiB. Unexpected paths, duplicate names, unlisted files, invalid media and missing references are rejected. ZIP compression uses [fflate (MIT)](https://github.com/101arrowz/fflate), pinned in the lockfile. Compressed uploads are checked against their expanded size before decompression. Video/audio are stored without redundant compression on export.

For larger local projects, keep using directory bundles (up to 4 GiB):

```sh
v4v bundle export --project demo --output ./portable-directory --json
v4v bundle import ./portable-directory --id restored --json
```

File bundles contain the original media; share them only with intended recipients. Import is local and free; it does not call a generation provider.

## Hosted V4V MCP transfer

V4V's server integration can expose `get_project_transfer_guide` / `v4v://project-transfer`; discover the deployed tools first. Its `export_editor_bundle(project_id, revision)` prepares a short-lived binary `download_request`. Execute the exact request and save the response; preparing a transfer is not proof that the ZIP has been downloaded. Current project revision and access are checked during download, and `X-Content-SHA256` identifies the actual returned bytes.

On V4V, `import_editor_bundle({})` prepares a scoped `upload_request`. POST the original ZIP as binary `application/zip`, then call `import_editor_bundle(transfer_id)` to recover the new project. Keep the same transfer after a lost acknowledgement; a completed import returns its existing project. Do not send large base64 through model context or send local filesystem paths to a hosted server. V4V explicitly rejects the local `directory` argument. Clients without file-byte access can use Studio's ZIP import.

The transfer header token is private, expires after 15 minutes and does not require forwarding the main API key. Import needs write access, export needs read access to the project; revocation is rechecked during transfer. Sharing permissions do not travel with the archive. The local package and ZIP format remain unchanged in 0.1.31; availability of these hosted tools depends on the V4V deployment.
