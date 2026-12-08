# Library on D: created — 463 GB distributed across partitions

01.12.2026, 17:50. Disassembled the "full" version, but with an important correction: the library **on the D: drive**, not on H:. This move occurs within the same volume — it's renaming, not copying 463 GB. Took minutes, not hours.

## What was done

| | |
|---|---:|
| Moved objects | **370** |
| Distributed across partitions | **463.3 GB** |
| Free space on D: | 420.2 GB |
| Operation log | `D:\_LIBRARY\_move log.csv` |

## Structure

```
D:\_LIBRARY\
├── 00 Files from root D              260 files   34.7 GB
├── 01 Programs                       138 671      82.5 GB
│   ├── Video, photo and graphics        (Adobe, DaVinci, CapCut-addons, LLPlayer…)
│   ├── AI and neural networks           (Forge, StabilityMatrix, models)
│   ├── Development (code, IDE)          (VS Code, Node, SQL2019, StroySoft)
│   ├── Office and documents
│   ├── System utilities
│   ├── Social networks and browsers
│   ├── Drivers and firmware
│   └── CapCut — archive and working copy
├── 02 OS images and Office             2 453       6.5 GB
├── 03 Databases and data              269 561      49.3 GB
├── 04 Client projects                 1 029       18.6 GB
├── 05 Media — photo, video, music     20 887      159.1 GB
├── 06 Documents and books             33 611       12.5 GB
├── 07 Working websites and archives    85 174       5.3 GB
├── 08 Downloads (to be disassembled)  321 502      68.9 GB
├── 09 Old systems (to be disassembled) 231 046      61.2 GB
└── _Duplicate archives (for deletion)           9       3.3 GB
```

## CapCut — as you requested, untouched

All copies are collected in one section **`01 Programs\CapCut — archive and working copy`**:

| Object | What |
|---|---|
| `CapCut.rar` | rollback archive |
| `DefaultBoxCapCut.7z` | clean default installation |
| `8.3.0.3497` | unpacked working copy (CapCut.exe) |
| `CapCut 4.3.0.1694 Rus Portable works filters` + `.7z` | portable build and its archive |
| `CapCut Pc`, `CapCutguojiban`, `CapCut_3_1_0_1070…exe`, `CapCut_3_9_1_1489…exe`, `capcut-2-5-2-754.exe`, `capcut_99357.zip` | other versions |

**Nothing was deleted or renamed.** Archives remain next to the working copy — as requested, for rollback to a clean installation.

## Duplicates: What was removed and what was restored

The first version of the script too broadly interpreted "duplicate" and moved **13 archives** to `_Duplicates`.
Checked each:

**Restored to their place (they are needed by programs):**
- `python310.zip` → `Forge2.0-StableDif\system\python` (without it, Forge won't start)
- `python310 (2..4).zip` → StabilityMatrix (Assets, Packages)
- `python312.zip` → `abogen-main\python_embedded`

**Remaining in `_Duplicates` (truly redundant):**

| File | MB | Why redundant |
|---|---:|---|
| `DaVinci.Resolve.Studio…part2.rar` | 3 278 | alongside part1.exe and unpacked folder |
| `email_verifier_7.zip` | 24,8 | has exe |
| `pnghat-1.2.0.zip` | 22,8 | has exe |
| `csshat2-2.1.1.zip` | 15,5 | has exe |
| `email_verifier_setup.zip` | 10,8 | has exe |
| `Flashpaste_6.1.rar` | 3,4 | has exe |
| `Zinsta.rar`, `adb.7z`, `adb (2).7z` | 2,1 | inside old system |

Total 3,3 GB — can be deleted when you say so.

## What remains in root D:

| Folder | Why |
|---|---|
| `Microsoft VS Code`, `Node` | **occupied by running processes** (you're working in them) |
| `Program Files`, `WindowsApps` | system folders, risky to touch |
| `SQL2019` | couldn't move — occupied by service |
| `Загрузки 7` | didn't move: name in different encoding (Cyrillic is stored differently) |

The last three will be moved on the next run, when you close VS Code and Node.

## What's next — remains to be sorted through

Two sections — the largest and most mixed:

| Section | Volume | What inside |
|---|---:|---|
| `08 Downloads (sort through)` | **68,9 GB** | 20 folders: `Downloads`, `Downloads 2–7`, `ЗАГРУЗКИ 5`, `BaiduNetdiskDownload`, `Telegram Desktop`, `Xiaomi`, temporary folders |
| `09 Old systems (sort through)` | **61,2 GB** | `Users`, `HDD`, `WINDOWS OLD`, `Program Files`, `WindowsApps` |

They need to be cleaned by content: remove duplicate installers, extract documents and photos,
old system — to archive.

You said — I'll take on `08 Downloads` next: there are 20 folders and almost 322 thousand files.
