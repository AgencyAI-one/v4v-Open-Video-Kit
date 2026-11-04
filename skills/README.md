# Agent workflows / Агентські сценарії

Six original Apache-2.0 skills accompany the shared editor:

| Skill | English | Українською |
| --- | --- | --- |
| [video](video/SKILL.md) | Idea or materials → editable film | Ідея або матеріали → редагований ролик |
| [reel](reel/SKILL.md) | One focused short vertical story | Коротка вертикальна історія з однією думкою |
| [product-video](product-video/SKILL.md) | Source-grounded product demonstration | Демонстрація продукту з перевіреними джерелами |
| [edit](edit/SKILL.md) | Targeted non-destructive edits | Конкретні правки зі збереженням решти монтажу |
| [style](style/SKILL.md) | Original visual rules and application | Власні правила стилю та їх застосування |
| [carousel](carousel/SKILL.md) | Coherent static or animated slides | Узгоджені статичні або анімовані слайди |

Each folder is self-contained. Install the desired folder with the skill mechanism supported by your agent client, or give the agent the file directly. Slash-command support depends on the client; these files do not install a universal `/video` command by themselves. Connect the local MCP server or V4V separately and read its capability guide.

Кожна папка самодостатня. Встанови її через механізм skills свого клієнта або надай агенту файл напряму. Підтримка команд `/video` тощо залежить від клієнта; самі файли не реєструють універсальні slash-команди. MCP підключається окремо. Інструкції працюють із чинними можливостями й не запускають платні дії лише через наявність ключа.

The nine roles may be performed sequentially by one agent or person; the skills do not automatically spawn agents. The implemented [structured factory](../docs/factory.md) saves role outputs, revisions, actual frame/audio evidence and at most two repair cycles. Three real local MCP agent scenarios and their recovery/GUI round trips are recorded in the [implementation ledger](../docs/IMPLEMENTATION.md); this evidence is separate from Markdown validation of all six skills. Human beta sessions in external agent clients and final pronunciation/editorial acceptance remain open.

Read the installed server's [versioned motion and troubleshooting guides](../docs/agent-guides.md) for scene schemas, executable examples and recovery. A guide or successful tool call never replaces reviewing actual frames, motion and speech.
