# Šachový trenér

Šachová aplikace zdarma, bez reklam a bez účtu. Běží celá v prohlížeči (engine Stockfish 19 přes WebAssembly), data se ukládají jen lokálně.

## Co umí

- **Hra proti 14 botům** (250 – 3200 Elo), každý s vlastní povahou a hláškami. Tempo bez času i s hodinami (1, 3|2, 5, 10, 15|10, 30 min), nápovědy, vracení tahů, remíza, vzdání, odveta.
- **Trenér hodnotí každý tah** živě během partie: Brilantní `!!`, Skvělý `!`, Nejlepší, Výborný, Dobrý, Teorie, Nepřesnost `?!`, Chyba `?`, Promarněná šance, Hrubá chyba `??`. U každého tahu vysvětlí proč (visící figura, přehlédnutý mat, ztráta materiálu, vidlička, principy zahájení…), ukáže lepší tah a nechá tě to zkusit znovu.
- **Rozbor partie**: přesnost obou hráčů, odhad výkonu, graf hodnocení, počty tahů podle kategorií, skok na klíčové chyby a režim „Zkusit znovu“.
- **Úlohy** s ratingem a filtrem témat, **úlohový sprint** (3 min / 3 chyby) a **Moje chyby** – tvoje chyby z partií se automaticky mění v úlohy.
- **13 interaktivních lekcí**: pohyb figur, speciální tahy, mat, mat dámou/věží (proti enginu), vidlička, vazba, odtažný šach, mat na základní řadě, dušený mat, principy zahájení, opozice, Lucenova pozice.
- **Zahájení**: 3 800+ pojmenovaných zahájení (ECO), vyhledávání a trenažér zahájení.
- **Analýza**: volná deska, Stockfish s až 5 variantami, import/export PGN a FEN, rozbor libovolné partie z PGN, dohrání pozice proti botovi.
- **Statistiky**: rating partií a úloh, vývoj přesnosti, rozložení tahů podle trenéra, poražení boti. Záloha/obnova dat, 6 barev šachovnice.

## Spuštění

Je to statický web (žádný build). Kvůli ES modulům a Web Workeru musí běžet přes HTTP server, ne přes `file://`:

```bash
python3 -m http.server 8000
# otevři http://localhost:8000
```

### Zveřejnění na GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → vyber větev a složku `/ (root)`. Engine (lite, single-threaded) nepotřebuje žádné speciální HTTP hlavičky.

## Struktura

| Soubor | Co dělá |
| --- | --- |
| `js/engine.js` | Obal nad Stockfish workerem (UCI, fronta analýz, MultiPV) |
| `js/coach.js` | Klasifikace tahů, přesnost, vysvětlení v češtině |
| `js/bots.js` | Boti: síla, styl, knihovna zahájení |
| `js/board.js` | Šachovnice: drag & drop, klik, šipky, odznaky, proměna |
| `js/views/*` | Obrazovky (hra, rozbor, úlohy, lekce, zahájení, analýza, …) |
| `data/openings.json` | Databáze zahájení |
| `data/puzzles.json` | Úlohy vygenerované Stockfishem z partií enginů |

## Licence třetích stran

- Stockfish 19 / Stockfish.js – GPLv3 (`engine/LICENSE-stockfish.txt`)
- chess.js – BSD-2-Clause (`js/vendor/LICENSE-chess.js.txt`)
- Figury „cburnett“ – CC BY-SA 3.0 (Colin M.L. Burnett)
- Databáze zahájení lichess-org/chess-openings – CC0

Protože je přibalen Stockfish (GPLv3), při šíření aplikace dodrž podmínky GPLv3.
