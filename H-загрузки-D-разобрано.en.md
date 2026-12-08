# «08 Downloads (disassemble)» — disassembled

01.12.2026, 18:20. Was: **321,502 files, 68.9 GB** in 22 folders. Folder deleted — empty.

## What was found inside

This is not "downloads" in the usual sense, but a warehouse of projects and code:

| Folder | Volume | What was there |
|---|---:|---|
| `Downloads` | 31.4 GB | fonts (4,471), WordPress themes, `wordpress-5.4.2`, `salient-12.1.2`, `PHOTO SHOP PLUGINS` |
| `Downloads 7` | 10.3 GB | 4 "non-functional" projects: `abogen-main`, `vortex-works`, `AI-Bookmarks`, `Projekt` — 166 thousand files of code |
| `Downloads 2` | 6.1 GB | archive of the `rustranschina.ru` site (46 thousand files) |
| `Downloads 4` | 6.1 GB | `Office Tool`, drivers, photos for banners |
| `BaiduNetdiskDownload` | 4.9 GB | drivers 驱动, `ApolloLake-setup`, part of the Windows 10 image |
| `Downloads 3` | 4.5 GB | `heroui-project` (14 thousand files of code) |
| `DOWNLOADS 5` | 3.3 GB | **two versions of MailWizz** (2.1.19 and 2.1.10, 64 thousand files) + 871 `.sql` dumps |
| `New Folder (4)` | 1.2 GB | JSON and PDF |
| `Telegram Desktop` | 0.8 GB | Telegram cache |

## Where everything went

| Section | Objects | Examples |
|---|---:|---|
| **01 Programs** | ~250 folders | `PHOTO SHOP PLUGINS` (15.5 GB), `SOFTWARE` (2.1 GB), `Office Tool`, `MiniTool`, `SeaTools`, `Batch PDF Pro`, `Print Conductor`, `Ethereum-Wallet`, `VSPlayer`, `PGPro`, drivers `V3旗舰版驱动` |
| **07 Sites and code** | 234 thousand files | MailWizz ×2, `rustranschina.ru site archive`, `heroui-project`, `wordpress`, `salient`, `TabSessionManager` |
| **03 Databases and data** | 871 `.sql` | database dumps (373 MB) |
| **05 Media** | ~540 files | photos for banners, Instagram story templates |
| **06 Documents** | ~1,700 files | PDF, DOC, XLS + 25 fonts from the root |
| **02 OS images** | 3 folders | part of the Windows 10 image, `Microsoft Office` |
| **04 Projects** | 9 folders | `LAMP PROJECT`, banners |
| **_Old System** | ~380 objects | Telegram cache, temporary folders, "non-functional" projects | 

## Summary of the library

| Section | Files | Volume |
|---|---:|---:|
| 01 Programs | 160 055 | **138,0 GB** |
| 02 OS Images and Office | 2 787 | 11,9 GB |
| 03 Databases and Data | 269 720 | 50,0 GB |
| 04 Client Projects | 1 867 | 21,6 GB |
| 05 Media | 22 985 | **181,1 GB** |
| 06 Documents and Books | 40 371 | 16,0 GB |
| 07 Websites and Code | 234 462 | 12,7 GB |
| 09 Old Systems | 0 | empty |
| **08 Downloads** | **0** | **section removed** |
| _Archive Duplicates | 9 | 3,3 GB |
| _Trash from Root | 42 | 0,02 GB |
| _Old System (to be deleted) | 371 905 | **67,3 GB** |

## Honesty about the Work Process

The script had to be rewritten twice:

1. **First Run** moved 2 729 objects, but left 8 237 files — the logic only traversed the top-level folders, skipping nested subfolders.
2. **Second Run** gave an empty plan — the same error: the `Downloads` folder was considered "already processed" because its subfolder `SHRIFTS` was in the explicit destinations list.
3. **Third Variant** — subfolder traversal with keyword-based classifier — worked: 283 folders were processed, 0 errors.

237 `FileNotFoundError` errors in the first run — attempts to move files that had already left with the parent folder. No data loss occurred.

## What Remains on D:

| Object | Volume | What |
|---|---:|---|
| `_Old System (to be deleted)` | **67,3 GB** | old Windows, AppData, cache, non-working projects |
| `_Archive Duplicates (to be deleted)` | 3,3 GB | 9 redundant archives |
| `_Trash from Root (to be deleted)` | 0,02 GB | 42 shortcuts and temporary files |

**Free space on D: 420,2 GB** — ~70 GB will be freed when we delete these three folders.

## What Can Be Done Next

1. **Delete three folders 'to be deleted'** — 70,6 GB. Say "yes" — I'll move them to the Recycle Bin.
2. **Check `01 Programs\Downloads — software`** — there are 190 unpacked portable programs without descriptions; we can process and sign them.
3. **MailWizz and websites** — in `07 Websites and Code` there are now 234 thousand files; we can merge two versions of MailWizz (2.1.19 and 2.1.10) and keep one.
