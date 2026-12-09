# Groq и лимит инструментов DSH — диагностика

Дата: 06.12.2026, 23:05 МСК. Режим: **только диагностика**, ничего не изменялось
(ни профиль, ни реестр, ни MCP-серверы). Все числа сняты с работающего экземпляра.

---

## 0. Короткий вывод

| Вопрос | Ответ |
|---|---|
| Инструментов в области видимости сессии | **134** (58 встроенных + 76 MCP) |
| Их стоимость в токенах (замер DSH) | **26 131 токен** |
| Лимит Groq free | **8 000 TPM** (вход) и **1 000 OTPM** (выход) |
| Сколько инструментов уходит в Groq | **все 134** — маршрут без `toolUpdate` не поддерживает отложенные объявления |
| Можно ли фильтровать только для Groq штатно | **нет** — фильтр `tools.restrict()` работает на область агента, не на провайдера |
| Итог | один массив инструментов сам по себе в **3,3 раза** больше минутного лимита Groq → любой запрос с инструментами отклоняется (`413`) |

---

## 1. Полный список зарегистрированных инструментов

### 1.1 Встроенные инструменты DSH — 58

| Группа | Инструменты | Кол-во |
|---|---|---|
| Файлы и поиск | `read`, `read_image`, `write`, `edit`, `glob`, `grep` | 6 |
| Команды и окружение | `pwsh`, `working_directory`, `load_workspace_dependencies` | 3 |
| Задания (фоновые) | `job_kill`, `job_list`, `job_output` | 3 |
| Сеть | `web_search`, `web_fetch` | 2 |
| Память проекта | `memory_bootstrap`, `memory_forget`, `memory_intent`, `memory_lifecycle`, `memory_metrics`, `memory_read`, `memory_recall`, `memory_remember`, `memory_search`, `memory_status` | 10 |
| Состояние работы | `state_get`, `state_update`, `state_handoff` | 3 |
| Документы / архитектура | `docs_check`, `docs_sync`, `architecture_check` | 3 |
| Проект | `project_init`, `project_inspect` | 2 |
| Агенты и команда | `subagent`, `subagent_fork`, `send_message`, `list_agents`, `wait_agent`, `list_subagent_models`, `team_task_create`, `team_task_get`, `team_task_list`, `team_task_update` | 10 |
| Цели и планы | `create_goal`, `get_goal`, `update_goal`, `todo_write` | 4 |
| Расписание | `schedule_create`, `schedule_edit`, `schedule_list`, `schedule_view` | 4 |
| Скиллы и плагины | `skill`, `plugin_manager` | 2 |
| MCP-ресурсы | `list_mcp_resources`, `list_mcp_resource_templates`, `read_mcp_resource` | 3 |
| Прочее | `ask_user_question`, `present`, `workflow` | 3 |
| **Итого** | | **58** |

### 1.2 MCP-серверы

| Сервер | Транспорт | Инструментов | JSON-схемы | ≈ токенов |
|---|---|---:|---:|---:|
| `video-editor` (CapCut/OpenCut) | stdio, node `dist/index.js` | **59** | 55 567 симв. | **13 891** |
| `capcut-agent-windows` | stdio, python `server.py` | **17** | 8 877 симв. | **2 219** |
| **Итого MCP** | | **76** | **64 444 симв.** | **16 110** |

Способ замера: прямой опрос серверов по протоколу MCP (`initialize` → `tools/list`)
через stdio, ровно с теми же `command/args/env`, что в `cordis.patch.yml` профиля.

---

## 2. Количество инструментов по каждому MCP-серверу

### video-editor — 59

| Модуль | Кол-во | Инструменты |
|---|---:|---|
| `tools/project.ts` | 7 | `create_project`, `open_project`, `close_project`, `save_project`, `delete_project`, `duplicate_project`, `list_projects` |
| `tools/timeline.ts` | 11 | `add_track`, `remove_track`, `add_clip`, `add_video_clip`, `move_clip`, `trim_clip`, `split_clip`, `delete_clip`, `set_clip_speed`, `set_track_volume`, `set_track_visibility` |
| `tools/text.ts` | 5 | `add_text`, `update_text`, `delete_text`, `set_text_style`, `set_text_position` |
| `tools/effects.ts` | 10 | `list_effects`, `get_effect`, `add_effect`, `add_filter`, `add_transition`, `remove_transition`, `add_sticker`, `add_animation`, `remove_effect`, `apply_face_effect` |
| `tools/audio.ts` | 7 | `add_audio_clip`, `split_audio`, `adjust_volume`, `adjust_track_volume`, `fade_in`, `fade_out`, `denoise` |
| `tools/export.ts` | 5 | `export_project`, `list_export_profiles`, `set_export_params`, `get_render_status`, `list_render_tasks` |
| `tools/inspect.ts` | 8 | `get_project_state`, `get_timeline`, `get_track_info`, `get_clips`, `get_texts`, `get_materials`, `get_effects`, `get_open_project_ids` |
| `tools/generation.ts` | 2 | `create_video`, `render_project` |
| `tools/shots.ts` | 2 | `get_shot`, `list_shots` |
| `tools/voice.ts` | 1 | `generate_voice` |
| `tools/exchange.ts` | 1 | `export_timeline_xml` |

### capcut-agent-windows — 17

`service_status`, `project_create`, `project_open`, `media_analyze`, `folder_scan`,
`project_backup`, `project_sync_capcut`, `project_render_preview`, `subtitles_add`,
`whisper_transcribe`, `auto_montage`, `timeline_get`, `timeline_add_track`,
`timeline_add_clip`, `timeline_add_text`, `timeline_delete_segment`, `timeline_validate`

### Что ещё есть в реестре плагинов, но не даёт инструментов

`plugin_manager list_plugins` показывает **208** записей. Часть tool-плагинов
смонтирована с `enabled: false` и инструментов не добавляет:
`tool-bash`, `tool-pwsh`, `tool-jobs`, `tool-fs`, `tool-fs-search`, `tool-skill`,
`tool-todo`, `tool-goal`, `tool-web`, `tool-subagent`, `tool-subagent-fork`,
`tool-subagent-control`, `tool-workflow`, `tool-result-pruner`, `tool-plugin-manager`,
`tool-executor-ptc`. То есть **реестр ≠ область видимости**: зарегистрировано больше,
видно в сессии — 134.

---

## 3. Общее количество инструментов в области видимости основной сессии

```
58 встроенных
+ 76 MCP (59 video-editor + 17 capcut-agent-windows)
= 134 инструмента
```

Проверка через собственный токен-метр DSH (проекция `contextBreakdown`
сессии `session-2840daa4`):

| Компонент запроса | Токенов |
|---|---:|
| system prompt | 3 140 |
| **tools (все 134)** | **26 131** |
| messages (история) | 95 033 |
| surface (всего) | 98 173 |

Арифметика сходится с прямым замером MCP: 16 110 (MCP) + 10 021 (58 встроенных)
= **26 131** — ровно столько, сколько показывает токен-метр. Значит, в запросе
действительно все 134 инструмента, и встроенные стоят в среднем **173 токена**,
MCP-шные — **212 токенов** на инструмент.

---

## 4. Какие именно инструменты попадают в запрос Groq

**Все 134** — тот же массив, что и для DeepSeek. Причина в том, что массив
инструментов не зависит от провайдера: он собирается один раз в заголовке
запроса (`header.tools`) и передаётся в адаптер как есть.

Проверенный путь:

1. `dsh-agent-loop/src/agent.ts:741-749` — сборка запроса:
   ```ts
   const request = markAgentLoopRequest(Object.freeze({
     ...header.config,
     messages: boundaryMessages,
     toolHistory: session.toolHistory(),
     ...header.tools !== undefined ? { tools: header.tools } : {},
     sessionId: this.session.id,
     signal,
   }))
   ```
2. `dsh-llm/src/content.ts:439-452` — `projectToolUpdates()`. Для маршрута
   **без объявленного `toolUpdate`** (а у Groq в `cordis.patch.yml` его нет):
   ```ts
   if (toolUpdate === undefined) {
     // Unsupported routes need immediately available tools and no update messages.
     let immediateTools = tools
     if (tools?.some(tool => tool.deferLoading === true)) {
       immediateTools = tools.map(({ deferLoading: _loading, ...tool }) => tool)
     }
     return { messages: withoutDeveloperMessages(messages), tools: immediateTools }
   }
   ```
   То есть отметка `deferLoading` **снимается**, и все инструменты уходят сразу.
3. `dsh-llm-pi-ai/src/context.ts:137` — адаптер pi-ai (через него идут groq,
   omnirouter, cloudflare): `options.tools?.filter(tool => !tool.deferLoading)`
   — но после шага 2 фильтровать уже нечего.

**Практический итог:** минимальный запрос к Groq с инструментами ≈ 26 131 токен
только на схемы, без единого слова пользователя. Лимит free-тарифа — 8 000 TPM.
Поэтому:

| Замер | Что было | Вывод |
|---|---|---|
| 03.12, `gpt-oss-20b` | `413 Request too large … TPM: Limit 8000, Requested 8786` | даже небольшой вызов не влезает |
| 06.12, `qwen3.8-27b` | `429 … OTPM: Limit 1000, Requested 1173` | отдельный лимит на выход |
| полный набор инструментов | 26 131 токен | в 3,3 раза больше TPM |

Groq остаётся рабочим только для вызовов **без инструментов** — то есть через
скрипт `tools/apps/groq-ask.py` (прямой HTTP), а не как модель-исполнитель в DSH.

---

## 5. Где в исходном коде формируется массив tools для LLM

Все пути — внутри `app.asar` (`resources/app.asar` → `dsh/node_modules/@deepseek-ai/…`).

| Файл:строка | Роль |
|---|---|
| `dsh-agent-loop/src/agent.ts:741-749` | **Главное место**: формируется объект запроса, в него кладётся `tools: header.tools` и `toolHistory` |
| `dsh-agent-loop/lib/index.js:1101-1102` | То же в собранном виде |
| `dsh-agent-loop/README.md:75` | Контракт: «каждый шаг отправляет выведенную историю и **видимые схемы инструментов**» |
| `dsh-tools/src/index.ts` (проекция схем) | Реестр хранит определения, `deferLoading` сохраняется при проецировании |
| `dsh-llm/src/content.ts:439-452` | `projectToolUpdates()` — решает, что реально уйдёт провайдеру |
| `dsh-llm-pi-ai/src/context.ts:131-138` | `toolsOf()` — конвертация в формат pi-ai, отбрасывание `deferLoading` |
| `dsh-llm-deepseek/src/serialize.ts` | Свой путь для DeepSeek (`tool_addition` в system) |

Отсюда же видно, что **провайдер в этой сборке не участвует**: `header.config`
(провайдер/модель) и `header.tools` лежат рядом, но фильтрации по `header.config`
в коде нет.

---

## 6. Можно ли фильтровать инструменты отдельно для Groq

### Что есть в коде

| Механизм | Где | Область действия | Годится для Groq? |
|---|---|---|---|
| `tools.restrict({allow, deny})` | `dsh-tools/src/index.ts:162-189` | **область агента** (`scopeOf(ctx)`); при глобальном контексте кидает ошибку: «a context-global restriction would mask every agent» | нет — это не провайдер |
| `toolFilter: ToolRestriction` | `dsh-tools/src/contracts.ts:395`, применяется в `dsh-subagent/src/child-agent.ts:218` | **субагент** | частично: только если Groq запускать как субагента |
| `deferLoading: true` на инструменте | `dsh-tools/README.md:201`, `dsh-llm/src/content.ts:445-452` | **маршрут с `toolUpdate`** (`in-history`/`addition-only`) | **нет**: Groq без `toolUpdate` → маркер снимается, инструмент уходит сразу |
| `toolUpdate` в объявлении модели | `dsh-llm-deepseek/src/config.ts:82` | только в схемах deepseek-адаптера | для pi-ai (groq) не декларируется |
| Отключить MCP-плагин в профиле | `cordis.patch.yml` | **глобально** | нельзя по условию задачи |

### Прямой ответ

**Штатного «фильтра инструментов для одного провайдера» в DSH нет.** Есть три
независимых механизма, и ни один не привязан к провайдеру:

1. **Ограничение области агента** — `tools.restrict()`. Работает только внутри
   `agent.ctx` и возвращает disposer. Именно так субагентам дают урезанный набор.
   Менять глобальный реестр при этом не нужно, MCP для DeepSeek остаётся доступным.
2. **Отложенные объявления** — `deferLoading`. Экономит токены только на
   маршрутах, объявивших `toolUpdate` (DeepSeek: `addition-only` по умолчанию).
   На Groq маркер просто стирается — экономии нет.
3. **Отключение плагина** — глобально, вместе с MCP, поэтому не подходит.

### Что технически возможно, если понадобится (не сделано)

| Вариант | Что даёт | Цена |
|---|---|---|
| Groq как **субагент** с `toolFilter` | урезанный набор только у ребёнка, реестр и MCP не тронуты | нужно задать `subagentModelSelectionPolicy` (сейчас `null` → «explicit selection is limited to the parent route»), и `toolFilter` задаётся композицией, а не параметром вызова `subagent` |
| Небольшой **плагин**, вызывающий `tools.restrict()` в области агента при выборе Groq | фильтр по модели | новый код в профиле + перезапуск |
| Разрешить `toolUpdate` для pi-ai-маршрутов и пометить тяжёлые MCP-инструменты `deferLoading` | на Groq уходили бы только нужные схемы | правка профиля и кода плагина |
| Отключить `video-editor` MCP | минус 59 инструментов и ≈13 900 токенов (26 131 → ≈12 200) | глобально: DeepSeek теряет видеомонтаж |

Даже последний вариант **не спасает Groq**: остаётся ≈12 200 токенов против
лимита 8 000. Чтобы уложиться, нужно оставить примерно 40 самых нужных
инструментов и сократить описания.

---

## Приложение: чем подтверждено

| Факт | Источник |
|---|---|
| 208 записей плагинов, часть tool-плагинов выключена | `plugin_manager list_plugins` (два запроса по 100) |
| 59 инструментов video-editor, 55 567 симв. схем | опрос MCP по stdio (`tools/list`) |
| 17 инструментов capcut, 8 877 симв. схем | то же |
| 26 131 токен на tools | проекция `contextBreakdown` сессии `session-2840daa4` |
| 3 140 / 95 033 токена system / messages | там же |
| `tools: header.tools` в запросе | `dsh-agent-loop/src/agent.ts:741-749` |
| снятие `deferLoading` на маршрутах без `toolUpdate` | `dsh-llm/src/content.ts:439-452` |
| `restrict()` только для области агента | `dsh-tools/src/index.ts:155-189` |
| `toolFilter` у субагентов | `dsh-subagent/src/child-agent.ts:218` |
| 413 TPM 8000 / Requested 8786 | `Groq-диагноз.md` (03.12) |
| 429 OTPM 1000 / Requested 1173 | журнал прогона Groq 06.12 |

Временные скрипты диагностики: `временное\probe-mcp-tools-list.py`,
`временное\extract-asar-code.py`, `временное\probe-context-breakdown.py`,
`временное\scan-asar-files.py`.
