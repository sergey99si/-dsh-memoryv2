# AUDIT-LIVE-2026-12-09 — фактическое состояние DSH и сверка с документами

**Дата:** 09.12.2026 · **Режим:** строго read-only (снятие фактов; единственная запись — этот файл).
**Среда:** DSH `0.2.2-rc.5`, Windows, профиль `desktop`, плагин `dsh-memory` `0.2.0`.
**Метки:** `[CONFIRMED]` — пересчитано/прочитано в коде или живом файле; `[MEASURED]` — снято из журнала/состояния; `[INFERENCE]` — вычислено из измеренного; `[UNVERIFIED]` — доступа нет; `[CONFLICT]` — расхождение.

---

## 1. Резюме

1. Живое состояние снято: DSH `0.2.2-rc.5`, профиль — **7 бандлов**, включая экспериментальный `@local/dsh-p1-sets`; `dsh-d2-compaction-test` **не подключён**.
2. **`p1-mask-host` активен на уровне Host** и применяет маску к `standard`: в живом запросе **131 инструмент** (55 non-MCP + 76 MCP), 108 265 симв. схем. Это объясняет спор 131 vs 135: 135 — `standard` без маски, 131 — с host-маской P1.
3. `cordis.patch.yml` на диске **`9B3E9A11…`**, а документы C3/B1 называют эталоном `93F20A38…` → **[CONFLICT]**, файл не правился.
4. Память: **rev 62**, task `d1a` — `completed/closed`, 13 invariant, 40 decisions, 11 openQuestions. Числа 45 и 60 — исторические снимки.
5. Код плагина чист от тестовых символов (`collapseBaselines`, `singleBaseline`, `baseline-tombstone`, `surfaceBaselineSeqs` — 0 вхождений); SHA совпадают с эталонами.
6. Сессия `060a3944` совпала с эталонным SHA; `9212590f` и `2840daa4` изменены (открытием/журналом), тестовые копии на месте.
7. B1 как отдельного патча нет — он заменён `pendingManifest`; «NOT TESTED» относится к B1-delta/compaction-recovery, «PASS» — к текущей логике A/B/C (объекты разные).
8. **Система НЕ в чистом рабочем состоянии:** активна P1-маска на `standard`, установлен `p1-sets`, остались каталоги/бэкапы D1/D2/T14/T15, профиль расходится с документированным эталоном.

---

## 2. Текущие факты (A1–A13)

| # | Параметр | Ожидание | Факт | Источник | Метка | Вердикт |
|---|---|---|---|---|---|---|
| A1 | Версия DSH | 0.2.2-rc.5 | `@deepseek-ai/dsh 0.2.2-rc.5` | asar `package.json` (распакован) | CONFIRMED | PASS |
| A2 | `cordis.patch.yml` | `93F20A38…DDA36` | **`9B3E9A117027B952DAA33D6DE7C7AA5CBBB57B00FE2B0BBDF5F2A317482D2BE0`** (34 503 Б) | `Get-FileHash` | CONFLICT | не совпал; diff не делался (read-only), файл не правился |
| A2 | `package.json` профиля | — | `66EB6097E1ED00A81C9FCC4E1F618D66C4C2A1605D85211ADF33A3DBEC1C47D9` | Get-FileHash | MEASURED | факт |
| A2 | `pnpm-lock.yaml` | — | `78EDA59ED1CEC9C427C7EC2E761D40F4E6589378380446BAB5BDE50A305C9C99` | Get-FileHash | MEASURED | факт |
| A3 | Бандлы (ожидание 8) | base, web, memory, video, capcut, groq, d2, p1 | **7**: base, web-app, memory, video, capcut, groq, **p1-sets**; d2 **нет** | `profiles/desktop/package.json` | MEASURED | CONFLICT с ожиданием |
| A3 | `dsh-tool-result-archive` в dependencies | есть, но не в bundles | **в dependencies отсутствует**, в bundles нет; каталог плагина на диске есть | package.json + `C:\Users\Andrey\dsh-plugins` | CONFIRMED | не активен |
| A4 | `@local` в node_modules | 4 | `dsh-capcut-agent-windows`, `dsh-groq-analyst`, `dsh-mcp-video-editor` (symlink), `dsh-p1-sets` (junction) | `node_modules\@local` | MEASURED | факт |
| A5 | `selectedDefault` | standard | `selectedDefault: standard` (L911); `default: standard` (L910) | profile patch L907-911 | CONFIRMED | PASS |
| A6 | `spill-policy.maxInlineTokens` | 6000 | **6000** (L927-930) | profile patch | CONFIRMED | PASS (12500 — только старый комментарий-история, L916) |
| A7 | Pruner Host/standard | 8192/4096/1024 | `thresholdChars: 8192`, `headChars: 4096`, `tailChars: 1024`; переопределений в профиле нет | asar `dsh-base/cordis.patch.yml` L435-438 | CONFIRMED | PASS |
| A8 | compaction-basic | 0.8 / 65536 / header 256000 | defaults `.8`, headroom `65536` (`compaction-basic.js` L15,63); живой header `maxTokens 256000` | код + header c4d4e5f6 seq 69 | CONFIRMED | порог `min(0.8×1048576, 1048576−256000−65536)=727040` — подтверждён |
| A9 | Инструменты в запросе | 135 (или маска) | **131** = 55 non-MCP + 76 MCP; схемы **108 265 симв.**; `deepseek-account/deepseek-flash`; `maxTokens 256000`; `contextBreakdown` в header **отсутствует** | сессия `c4d4e5f6` (header seq 14 initial, seq 69 resume) | MEASURED | 131 — с host-маской P1 (см. §3.2); 135 — standard без маски |
| A9 | toolsTokens | 26 535 (для 105 988) | в header поля нет; оценка `108 265 / 3,994 ≈ 27 107` | пересчёт по коэффициенту этап2 L20 | INFERENCE | toolsTokens не публикуется |
| A10 | Состояние памяти | — | **rev 62**; task `d1a` `completed/closed`; invariants 13; decisions 40; openQuestions 11; progress — T15 | `.dsh-memory/state/current.json` | MEASURED | 45 и 60 — устаревшие снимки |
| A11 | Остатки тестов | чисто | **P1-маска активна** (`p1-mask-host`, patch p1-sets L551-554); bundle `p1-sets`; d2-бандла нет, но каталог `dsh-d2-compaction-test` и каталоги d1/t14/t15/tool-result-archive есть; p1-пресеты (`p1-core/video/capcut/both`); бэкапы профиля `bak-d3a`, `bak-p0b`, `bak-p1`, `bak-pre-spill`; бэкапы плагина `bak-b1`, `bak-pending`, `bak-v1b`, `bak-d3a` | package.json, patch, каталоги | CONFIRMED | **НЕ чисто** |
| A12 | SHA сессий | `060a3944=917713D8`, `9212590f=671FC3C9`, `2840daa4=143D6691` | `060a3944` = **917713d8…** (совпал); `9212590f` = **4813389f…** (≠); `2840daa4` = **c35fe91f…** (≠, 60,7 МБ); копии `8d4c4943`=f9f796bb…, `9c30e742`=ab407317… на месте | SHA живых `.jsonl.zstd` | MEASURED | 1 совпал, 2 изменены (ожидаемо открытием) |
| A13 | SHA кода плагина | index 426DF8AD, inject 6AFC2C1B, config 4A0833D2 | **все три совпали**; тестовые символы — **0 вхождений** | Get-FileHash + grep | CONFIRMED | PASS |

---

## 3. Противоречия

| # | Что | Разрешено? | Чем доказано |
|---|---|---|---|
| 1 | revision 45 vs 60 | **ДА**: оба — исторические снимки; живое состояние **rev 62** | C3-аудит L137 (45), C3-MODEL L4 (60), `current.json` rev 62 |
| 2 | Инструменты 131 vs 135 | **ДА**: 135 — `standard` без маски; 131 — сейчас, потому что host-строка `p1-mask-host` (p1-sets patch L551-554) применяет маску глобально | header `c4d4e5f6` seq 69: 131/76; этап2 L26: 135 объявлено |
| 3 | spill 6000 vs 12500 | **ДА**: живой конфиг 6000 (L927-930); 12500 — старый комментарий-замер (L916) | profile patch |
| 4 | D3 «не реализован» vs D3-A/откат | **ДА**: dedup D3 **не реализован**; P0/PREFLIGHT — проверки, не реализация; `reports/README` L118 корректен в этой части | D3-спецификация, D3-P0-результат, D3-PREFLIGHT |
| 5 | B1 «compaction NOT TESTED» vs «PASS» | **ДА**: B1-as-such отсутствует; PASS относится к текущей логике A/B/C, NOT TESTED — к B1-delta recovery | B1-результат L7, L54; B1-протокол-дельта L183 |
| 6 | 3,01 vs 4,13 симв./ток | **ДА**: 3,01 — 278 запросов (P0-B-протокол L124); 4,13 — 593 окна (P0-B-граничный L68); результат L70 прямо отменяет 3,01 | P0-B-протокол, P0-B-граничный-результат |
| 7 | Профиль 93F20A38 vs 9B3E9A11 | **НЕТ (CONFLICT)**: на диске **9B3E9A11**, документы называют эталоном 93F20A38; read-only, не правил | Get-FileHash; C3-аудит L3/L114; B1-протокол-дельта L3 |
| 8 | `reports/` vs корень | **ДА, устарел**: 43 en-файла против 390 в корне; нет `D3-спецификация`, `D3-P0-*`, `D3-PREFLIGHT-*`, `P0-B-*`, `C3-*`, `B1-результат`, `D4*` | списки файлов |

---

## 4. Первичные цифры (раздел B)

| # | Цифра | Значение | Источник | Метка |
|---|---|---|---|---|
| B1 | tools схем | **134** (ранний аудит) → **135** (этап2) | Аудит-DSH L36, L80; этап2 L24-26 | MEASURED |
| B2 | токены tools | **26 535** | Аудит-DSH L36; этап2 L24 | MEASURED |
| B3 | символов схем | **105 988**; коэффициент **3,994 симв./ток** | этап2 L20 | CONFIRMED (деление) |
| B4 | surface (long session) | **514 442 ток.**; **973 128 симв.** | Аудит-DSH L38; повторной L95 | MEASURED |
| B5 | tool results | **282 259 симв. = 83,8 %** поверхности | этап2 L111-117 | MEASURED |
| B6 | память | **546 инъекций / 659 310 симв. / 348 543 ток.**; **67,8 %** | повторной L103-105 | MEASURED |
| B7 | коэффициент памяти | **1,892 симв./ток** (659 310 / 348 543) | повторной L95 | CONFIRMED (деление) |
| B8 | Groq | лимит **128 tools**; 3 отказа провайдера; DeepSeek работает с 135 | этап2 L97-107; Groq-док L14/L155 (8000 TPM) | CONFIRMED |
| B9 | identity | `sha256(projectId, branch, head, stateRev, doc hashes)` | отчёты + inject.js (см. D3-спец.) | CONFIRMED (код) |

**Не пересчитано заново** (журналы большие): доли и суммы взяты как `[MEASURED]` из первичных отчётов; независимый пересчёт tool-results не выполнялся — `[UNVERIFIED независимо]`.

---

## 5. Провайдеры и окна (раздел C)

| Провайдер/документ | Факт | Статус | Источник |
|---|---|---|---|
| Groq | 128 tools — лимит провайдера; free 8 000 TPM / 1 000 OTPM | CONFIRMED отказами | Groq-tools-limit L14, L155; этап2 L97-107 |
| OmniRouter `/v1/models` | 255 моделей, только `id/object/created_at/…`; окна **нет** | CONFIRMED | OmniRouter L35-40 |
| OmniRouter `/api/public/models` | `context_length` 255/255, `max_prompt_tokens`, `max_completion_tokens`, `supports_tools` | API-CONFIRMED | OmniRouter L48-52 |
| Model Registry | groq 4 записи (api-verified), omnirouter 225 (api-confirmed) | MEASURED | Model-Registry L25-28 |
| P0-A инвентаризация | 18 реально использованных маршрутов; `deepseek-flash` — 764 из ~900 запросов; 27 отказов | MEASURED | P0-A L18-37 |
| Окна по моделям | `groq-4.20 = 2 000 000`, `gpt-6-luna = 1 050 000`, … | DECLARED (router) | Model-Registry L32-39 |

---

## 6. История pendingManifest (раздел D)

1. **B1** был точечной правкой условия манифеста (`source === 'compact' || 'clear'`), 793 строки, SHA `B9311CB9…`; бэкап `index.js.bak-b1-20261207-222302` (35 628 Б). Гейт оказался недостижим (`agent/created` не даёт `compact`).
2. **V1b** (дедуп baseline) → аудит показал: манифест не подтверждался; детектор должен быть `surfaceHasAnyBaseline`, а не `!alreadyDelivered` (Аудит-manifest-после-V1b).
3. **pendingManifest** (план v3): флаг ставится на `compaction/summary`, manifest несёт `compactionId`, подтверждение — по появлению в `agent.session.surface.nodes`; лимит попыток не вводится.
4. **Фаза 1** реализована (index.js 986 строк, `426DF8AD…`); **Фаза 2** после рестарта: 0 baseline / 0 manifest, recall 1 — дедуп по identity работает.
5. **Итог:** B1-as-such отсутствует; «compaction recovery NOT TESTED» (B1-протокол-дельта L183) — про B1-delta, а не про текущую логику, где A/B/C = PASS (B1-результат L15-17, L54).

---

## 7. Остатки тестов и целостность

| Объект | Факт | Вердикт |
|---|---|---|
| `p1-mask-host` (Host) | активен; маска применяется к любой сессии, включая `standard` | **экспериментальный остаток, влияет на стандарт** |
| `@local/dsh-p1-sets` | в bundles; 4 пресета p1-* | установлен |
| `dsh-d2-compaction-test` | не в bundles; каталог плагина и `d2-base`-артефакты на диске | не активен, остатки |
| `dsh-d1-pruner-test`, `dsh-t14-base`, `dsh-t15-bundle` | каталоги на диске | не активны |
| `dsh-tool-result-archive` | каталог есть, в dependencies профиля **нет** | не активен |
| `dsh-memory-b1` | отдельный каталог-бэкап | остаток |
| код dsh-memory | тестовых символов нет; SHA совпадают | чист |
| бэкапы профиля | `bak-d3a`, `bak-p0b`, `bak-p1`, `bak-pre-spill` (все 34 503 Б) | остатки |
| тестовые сессии | `e1111d9e` (7,7 МБ), копии `4cee28a6`, `8b993796`, `69752980` | не архивированы/не удалены |

---

## 8. Открытые вопросы / требует отдельного разрешения

1. **P1-маска на `standard`**: снять host-строку `p1-mask-host` (или отключить bundle `p1-sets`), чтобы вернуть 135 инструментов. Требует правки профиля/бандлов — **не выполнялось**.
2. **`cordis.patch.yml` vs эталон 93F20A38**: определить, какой SHA считать рабочим; текущий 9B3E9A11 отличается. Требует diff/решения.
3. **Сессии `9212590f`, `2840daa4` изменены** (SHA ≠ эталон): подтвердить, что это ожидаемое открытие, а не порча.
4. **D2-бандл и тестовые сессии** (`69752980`, `e1111d9e`, копии) — архивация/откат отдельным разрешением.
5. **D3-PREFLIGHT Stage 4** (живой replay replace) — не подтверждён; требуется либо контрольная копия/иной способ, либо оставить NOT TESTED.
6. **reports/** — 43 устаревших en-документа; нужна синхронизация с корнем (отдельная задача).

---

## 9. Достоверность и целостность

### 9.1 Прочитанные файлы (SHA-256)

| Файл | SHA-256 |
|---|---|
| cordis.patch.yml | 9B3E9A117027B952DAA33D6DE7C7AA5CBBB57B00FE2B0BBDF5F2A317482D2BE0 |
| package.json (профиль) | 66EB6097E1ED00A81C9FCC4E1F618D66C4C2A1605D85211ADF33A3DBEC1C47D9 |
| pnpm-lock.yaml | 78EDA59ED1CEC9C427C7EC2E761D40F4E6589378380446BAB5BDE50A305C9C99 |
| workspace.json | 0C24D0603B95A81C2DB8F7269886B6C9CE346932F6A32DD0D271FC45448584DC |
| dsh-memory/lib/index.js | 426DF8AD2818EE163AF407E524DF021042BF9ADA7D957466A7640B62E1370EF1 |
| dsh-memory/lib/inject.js | 6AFC2C1BD1359BF15AB4207914858937D683CFDFA088C2B2132E18DCFD5F7BBD |
| dsh-memory/core/config.js | 4A0833D243A7A96453FFDF0EDAFA5D22C378BD7E9A0043EEC6F57763ABABDAC1 |
| Аудит-контекста-DSH.md | 4713B6EC21EB6A4902CE8E933D40C10F2AE8DC00D1660DBDDCE44F0D7E7C89E4 |
| Аудит-контекста-этап2.md | 67616539E2845BFBB4688B583DDDFDE39516D646F18D86525748113357E538CA |
| Аудит-повторной-инъекции-dsh-memory.md | E72E72A4BDD27E865844F573900813DC3EDA54432A0FD880B1AA76BD3078250D |
| B1-результат.md | 251B5C4B7550F1B6A3B1E06116CFDEBF5744FACE568571E7DE43375A13882277 |
| B1-протокол-дельта-baseline.md | BDC23BB818529031470DCDBAB9C900CCD9EA89774D5CE8A54B710DE524267F53 |
| Groq-tools-limit.md | D3D7EFE337DFAA1472420E56FE335938DB61EE1E84C0AC71FA194EA86AFB8E37 |
| OmniRouter-контекстные-окна.md | D3768E2B66F6F5F52A2A87A395998A3CD86EBBB212CF2F5A15B11D519652D584 |
| Model-Registry.md | 4CF21023184164C1F00876CDAB3A4665769939684F6EA58DA73E5A5BB43A20C2 |
| P0-A-инвентаризация-окон.md | BBE221340F648C07BBAB1D40E573C649B0B41A0ECF88CB79EF585B28F4AF12E3 |
| P0-B-протокол.md | 598C00DED0B41D59EFB3A3E1131003C6A628ED5F13A19CD514384E9A0C750D65 |
| P0-B-граничный-результат.md | 2CA3F931B48591E354D00788D7DF8791A415F948B4212E60C678BCF65F5AD8EC |
| План-pendingManifest.md | 26F3FE02D55505F80C7E19C6C77E5983F04EAB9B0389A83B272A623D702439AD |
| Фаза1-pendingManifest-отчёт.md | 81EE5A4174CA787592315F0EC798F2232C9EBDC6DA87F8FA40E788328BCB78AC |
| Фаза2-проверка-после-перезапуска.md | 2FC6DE46F56AC3AB66DC92A69D81D348C26A637BF0F778F935156309BF4F2CC1 |
| Аудит-manifest-после-V1b.md | 62A68009B4AA7E30DC2C3D7D5B96A66463EC3AD1FBF675874B83B72D1A9940CD |
| D3-спецификация.md | 9AD6256B0CE449CC81C498B3F6C653BA5E7AC32D1CB271120BED9EC017114781 |
| D3-P0-результат.md | FB1EE5BF011215EFDDBA2C853C5570CBA013276287FD190B403790773F71C534 |
| D4-сводный-аудит.md | 50FD6E1799E8B3A3C21AAB33D9DD8782351804B70A0D615DD6E111D914C0822B |
| reports/README.md | 18E71807F5AE00A6B2164DCD855B68757047EB14D08AC2F801F357B956DF0343 |
| asar base cordis.patch.yml | извлечён в `временное\_asar\base-patch.yml` (вспомогательный артефакт, профиль не менялся) |

### 9.2 Изменённые файлы

| Файл | Статус |
|---|---|
| `Отчёты\AUDIT-LIVE-2026-12-09.md` | **создан (единственная запись)** |
| профиль (3 файла), workspace.json, код плагина (3 файла) | **не изменялись** — SHA до и после совпадают (см. 9.1) |

### 9.3 Итоговый ответ

**Система НЕ в чистом рабочем состоянии.** Главные остатки:
1. host-маска `p1-mask-host` активна на `standard` → 131 инструмент вместо 135;
2. установлен `@local/dsh-p1-sets` (экспериментальный);
3. профиль `9B3E9A11…` расходится с документированным эталоном `93F20A38…`;
4. каталоги/бэкапы D1/D2/T14/T15/tool-archive и неархивированные тестовые сессии;
5. D3-PREFLIGHT Stage 4 (живой replay replace) не подтверждён.

Код `dsh-memory`, профиль, конфигурация и сессии в ходе аудита **не изменялись**.
