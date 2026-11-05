# Agent workflows / Агентські сценарії

Seven original Apache-2.0 skills accompany the shared editor:

| Skill | English | Українською |
| --- | --- | --- |
| [start](start/SKILL.md) | Guided first film from a product, reference or recording | Перший ролик із продукту, референсу або свого запису |
| [video](video/SKILL.md) | Idea or materials → editable film | Ідея або матеріали → редагований ролик |
| [reel](reel/SKILL.md) | One focused short vertical story | Коротка вертикальна історія з однією думкою |
| [product-video](product-video/SKILL.md) | Source-grounded product demonstration | Демонстрація продукту з перевіреними джерелами |
| [edit](edit/SKILL.md) | Targeted non-destructive edits | Конкретні правки зі збереженням решти монтажу |
| [style](style/SKILL.md) | Original visual rules and application | Власні правила стилю та їх застосування |
| [carousel](carousel/SKILL.md) | Coherent static or animated slides | Узгоджені статичні або анімовані слайди |

The repository includes `.agents/skills/start` for Codex and `.claude/skills/start` for Claude Code, both pointing to the maintained start workflow. Invoke `$start` in Codex or `/start` in Claude Code from the Kit folder. These locations follow the [Codex skill documentation](https://learn.chatgpt.com/docs/build-skills) and [Claude Code skill documentation](https://code.claude.com/docs/en/skills). The CLI `v4v start` and MCP `get_started` use the same capability-aware welcome.

Each main skill folder can be read directly. Install the desired folder with the skill mechanism supported by your agent client, or give the agent the file directly. Slash-command support depends on the client; these files do not install a universal `/video` command by themselves. Connect the local MCP server or V4V separately and read its capability guide.

Кожна папка самодостатня. Встанови її через механізм skills свого клієнта або надай агенту файл напряму. Підтримка команд `/video` тощо залежить від клієнта; самі файли не реєструють універсальні slash-команди. MCP підключається окремо. Інструкції працюють із чинними можливостями й не запускають платні дії лише через наявність ключа.

The nine roles may be performed sequentially by one agent or person; the skills do not automatically spawn agents. The implemented [structured factory](../docs/factory.md) saves role outputs, revisions, actual frame/audio evidence and at most two repair cycles. Three real local MCP agent scenarios and their recovery/GUI round trips are recorded in the [implementation ledger](../docs/IMPLEMENTATION.md); this evidence is separate from Markdown validation of the skills. Human beta sessions in external agent clients and final pronunciation/editorial acceptance remain open.

Read the installed server's [versioned motion and troubleshooting guides](../docs/agent-guides.md) for scene schemas, executable examples and recovery. A guide or successful tool call never replaces reviewing actual frames, motion and speech.
