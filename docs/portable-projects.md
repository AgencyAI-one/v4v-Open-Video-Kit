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
