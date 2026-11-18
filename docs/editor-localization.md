# Host interface languages

`EditorHost` accepts an optional `locale` and `translate(message, values)` callback. The default is English. The callback receives English source text, with named interpolation tokens for dynamic values. V4V supplies its own language-file dictionary, so every new application language also works in the shared editor.

`EditorMessage` and `useEditorTranslator()` localize authored interface text, accessible labels, validation feedback and catalog descriptions. `EDITOR_UI_MESSAGE_KEYS` is the message manifest for host catalog generation. Legacy Ukrainian teaching copy is normalized to English source messages before calling the host translator.

Translation is a presentation concern: existing project titles, user prompts, clip text, source media, timeline data and generation-language choices retain their original values. Hosts must preserve the locale in `projectUrl` and `generationHref` navigation callbacks. Standalone hosts can provide their own dictionaries without changing core/renderer schemas.
