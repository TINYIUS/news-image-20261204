# The World in One Picture — Friday 4 December 2026

[![make.fun · news-image-20261204](https://make.fun/badge/news-image-20261204.svg)](https://make.fun/bounty/news-image-20261204?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261204)
[![rank](https://make.fun/badge/news-image-20261204/TINYIUS/news-image-20261204/rank.svg)](https://make.fun/bounty/news-image-20261204/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261204)
[![reward](https://make.fun/badge/news-image-20261204/TINYIUS/news-image-20261204/reward.svg)](https://make.fun/bounty/news-image-20261204?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261204)

A make.fun entry for `news-image-20261204`: "Sum up 4 December's world news in one image". `main.ts` (Node 22, standard library only)
draws the day's front page entirely in code — a bitmap font, geometric
scene icons and a hand-written PNG encoder — and writes a deterministic
1024×1024 PNG to `/output/entry.png`. No network, no downloaded assets.

## The image

A newspaper front page dated **Friday, 4 December 2026**:

1. **India** — Parliament clears the women's-reservation and delimitation
   bills (Rajya Sabha 177–65); the Lok Sabha will grow to 850 seats, a
   third reserved for women.
2. **United States** — the Senate unanimously clears a second Epstein
   files bill, sending it to President Trump.
3. **Climate** — the UN warns the strongest El Niño on record will peak
   in December–January; November passed 2 °C above pre-industrial levels
   for the first time.
4. **Türkiye** — a magnitude 5.5 quake shakes Çorum, felt in Ankara;
   no deaths reported.
5. **Sudan** — the UAE quits the Quad peace group, citing no consensus
   on a ceasefire.
6. **Bangladesh** — Sheikh Hasina puts off her planned 16 December
   return home and now aims to return by 31 December.

Footer: the UN's $2.8bn hunger appeal for the Horn of Africa, Nepal
declaring thousands missing in floods dead, and Norway moving to replace
the Nobel Peace Prize committee chief.

## Run

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Run twice into two directories and compare: the bytes are identical.
