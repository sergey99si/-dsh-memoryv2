# «Favorites (IE)» from the ZAPAD profile — only factory bookmarks

01.12.2026, 12:10. There were 22 files in the folder: **19 `.url` shortcuts** and 3 `.ini`.

## What was found inside

All 19 links — **the factory Internet Explorer set**, not your bookmarks:

| Link | What |
|---|---|
| `fwlink/?LinkId=129702` … `54729` | MSN Russia: news, sports, entertainment, celebrities |
| `fwlink/?LinkId=72681` … `72700` | Windows Live: Mail, Spaces, Gallery, Connection |
| `fwlink/?LinkId=121315`, `50893`, `72186`, `140813` | Web fragments collection, IE add-ons, homepage, Microsoft Store |
| `ieonline.microsoft.com` | Recommended nodes |
| `mail.ru/cnt/7861` | Mail.Ru |
| `agent.mail.ru/…` | Mail.Ru Agent — «use for communication!» |

Checked each one: **no personal links** — none, except the standard set that IE installs itself upon first launch.

## Why these aren't your bookmarks

Your actual bookmarks from this profile are already indexed. In `закладки-индекс.csv` 15 entries from ZAPAD — and they are completely different:

```
http://trendnet.ru/fw/
http://trendnet.ru/products/instructions/model/tew_651br_…
http://192.168.10.1/login.cgi
http://alvelcom.donet.ru/wiki/VPN_FAQ
http://forum.ip-home.net/index.php?showtopic=1657
http://www.stroymar.ru/contacts/
… and another 9
```

This is router TRENDnet settings, VPN, forums — that is, what you actually saved. The 19 files in this folder — «MSN Sports» and «Windows Live Spaces», which died together with the services.

## What I did

1. **Saved the list** of all 19 links in `tools\bookmarks\zapad-favorites-ie-list.txt` — in case you want to check what was there.
2. **Deleted the folder to the Recycle Bin** (not permanently).

## What remains in «From the ZAPAD profile»

| Object | What |
|---|---|
| `Contacts` | contacts (folder) |
| `Chrome Bookmarks.json` | **Chrome bookmarks** — this is already real, may not be in the index |
| `µTorrent.lnk` | torrent client shortcut |
| Audio recording of the radio «Not very mature» (MO…) | transmission file |

## Suggestion

`Chrome Bookmarks.json` — it's worth checking: if bookmarks from it didn't get into the general index, I'll add them. Say — compare and supplement.
