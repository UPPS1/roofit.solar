# Üleandmine järgmisele agendile

**Kuupäev:** 2026-11-22 · **Haru:** `be/inads-lod2-local` · **Kood:** `0286c98` · **Push'i ei ole.**

Kood on commit'is `0286c98` (`feat: restore roof pieces that LOD2 clips at the wall`, 52 faili). Ära push'i, kui kasutaja ei palu.

See fail on tänane seis. [apps/api/HANDOFF.md](apps/api/HANDOFF.md) ja [apps/web/HANDOFF.md](apps/web/HANDOFF.md) on 2026-11-21 ja kirjeldavad varasemat mock-seisu. Ära lähtu neist localhosti käivitamisel.

Loe enne muudatust: [AGENTS.md](AGENTS.md), oma raja fail ja [docs/agents/STATUS.md](docs/agents/STATUS.md). Kasutaja on palunud selle töö lõpuni üle rollipiiride (API, web, roof-geometry). Ära jää rollipiiri taha, kui ta palub sama asja jätkata.

---

## 1. Kus töötada

Ainus tööpuu on `C:\Users\matti\Documents\roofit.solar`. Kõrvalkaust `roofit.solar\roofit.solar` ja `.claude\worktrees\` ei ole see repo. Ära kirjuta sinna.

Haru on ees `origin/main`-ist (House X, PR #43, `fef77ba`) pluss kohalik In-ADS/LOD2 merge ja `0286c98`. Kohalik `main` on maas. Ära vaheta jooksvat saiti `main`-i peale.

`0286c98` ei sisalda `.env`-i, andmebaasi, LOD2-faile, lidariruutu ega Tori katusealuseid. Need jäävad ainult sellele masinale. Commit'ist jäid ka välja `.claude/worktrees/`, `roofit.solar/roofit.solar` ja `spikes/roof-data/__pycache__/`.

PowerShell ei võta `&&`. Ära pane `node -e` / `tsx -e` sisse `$`-muutujaid: PowerShell sööb need ära. Kirjuta skriptifail ja kustuta see pärast.

## 2. Mis töötab localhostis

Mock on väljas. Veeb `pnpm dev:web` (:3000), API `pnpm dev:api` (:4000, `WORKER_INLINE=true`). Postgres ei ole Docker, vaid embedded-postgres:

`node $env:LOCALAPPDATA\roofit-pg\start.mjs` · `postgresql://roofit:roofit@localhost:5432/roofit`

Ära tapa postgrestit ega veebi, kui sa just neid ei taaskäivita. API tuleb taaskäivitada, kui muutub `.env`: `tsx watch` loeb `.env`-i ainult protsessi käivitumisel (`apps/api/src/server.ts`).

`.env` (ära trüki teisi võtmeid): `GEOCODER=inads`, `BUILDINGS=lod2`, `ROOF_COMPLETION=1`, `AI_REFINEMENT=manual`, `NEXT_PUBLIC_API_MOCK=0`.

Admin, kontrollitud 2026-11-22, vastus 200: http://localhost:3000/admin/login · `admin@roofit.test` / `password123`. Sama on `.env`-is `SEED_ADMIN_EMAIL` ja `SEED_ADMIN_PASSWORD`. Ainult see masin.

## 3. Kus 3D-mudelit näha

Päris mudel tuleb pärast aadressiotsingut lehele `http://localhost:3000/paring/<id>?token=…`.

http://localhost:3000/demo/katus on Pilliroo 11 **fixture**. See ei loe andmebaasi ega `ROOF_COMPLETION`-it.

Juba mõõdetud päringud (uuesti mõõdetud 2026-11-22, pärast päripäeva-parandust):

| Päring | Hoone | Tulemus |
|---|---|---|
| `616486b9-a2d9-4f68-90ec-556f9e4fb224` ja `a620cc47-38da-495c-b1fa-6e33e1510c64` | `ehr-120667867`, 2 tahku, fotodega viilkatus | ainult `OBSTACLES_UNKNOWN`. Räästaid ei pikendatud: lidariruutu ei ole |
| `f5e0b901-fe25-44f4-9d59-8ed3cd7d51b7` ja `463ba2ac-cce7-439e-bed0-a6332771bad0` | `ehr-103001626`, 9 tahku | `OBSTACLES_UNKNOWN` + `PARTIAL_COVERAGE`. Kontuur on päriselt nõgus, ruutu ei ole, kuju ei muutunud |

Admin: `http://localhost:3000/admin/paringud/<id>`. Kliendileht hoiatusi ei loetle. `PARTIAL_COVERAGE` on admini mõõtmistabelis: „Osa hoonest pole andmetes kaetud.“

Pilliroo 11 (`ehr-121388566`, etak `9046288`) ei ole ühegi päringu küljes. Selle nägemiseks otsi avalehelt „Pilliroo 11, Tammiste“.

## 4. Terviklik katus (`0286c98`)

LOD2 jääb mõõdetud katuseks. Väljaspool ETAK-i seina joont võib lisada kas räästa (sama tasand, läheb mõõtu ja paneelidesse) või eraldi katte (`role: 'cover'`, id `C1`, `C2`, joonistatakse, automaatsest paneelide arvust väljas). Ilma punktide või ametliku katusealuse hulknurgata ei leiutata meetreid.

- Reeglid: `packages/roof-geometry/src/complete-roof.ts`. Testid: `test/complete-roof.test.ts` (6, rohelised).
- `isConcave` saab rõnga `ensureCounterClockwise` kaudu. Ilma selleta on päripäeva nelinurk vale `PARTIAL_COVERAGE`. Ära võta seda ära.
- Paigutus jätab katte vahele (`role === 'cover'` või id `/^C\d+$/`), kui `includeFacetIds` seda ei nimeta. Uut `excludedReason` väärtust ei lisata.
- Ühendus: `apps/api/src/completion/apply.ts` → `withRoofCompletion`. Loeb `process.env.ROOF_COMPLETION`, mitte ainult Zodi. Kohad: `providers/roof-data/lod2.ts`, `modules/layouts/roof-model.ts`, `modules/buildings/roof-preview.ts`, `jobs/refine-roof.ts`. Viga tagastab algse mudeli. Fixture-mõõtmine ei lõpeta katust.
- Puuduv LAZ-ruut ei laadi midagi alla ja jätab LOD2 kuju. Hoiatus tuleb ikka, kui kontuur on nõgus ja katet ei lisatud.
- Pärast `packages/roof-geometry/src` muudatust ehita dist uuesti, muidu API kasutab vana buildi: `pnpm exec tsup src/index.ts --format esm --dts --clean` paketis `packages/roof-geometry`.

Andmed, mis on juba kohal ja mida ei pea uuesti tõmbama:

- Eesti hooned LOD2: `%LOCALAPPDATA%\roofit-lod2`, andmebaasis umbes 856 000 rida.
- Tori katusealused: 614 rida tabelis `roofed_areas`. Migratsioon `apps/api/prisma/migrations/20261122090000_roofed_areas` on andmebaasil `roofit` rakendatud. Allikas oli `C:\Users\matti\AppData\Local\Temp\katusealused_lod1-Tori_vald.gml`.
- Pilliroo ruut: `%LOCALAPPDATA%\roofit-laz\469533_2024_madal.laz`. Välispunktide vahemälu: `%LOCALAPPDATA%\roofit-laz\outside\<buildingId>.json` (2229 punkti).

Pilliroo kontroll (ära oota, et punane ring täitub): 30 m raadiuses 0 katusealust. Räästad pikenevad umbes 0,3–1,5 m. Katet ei võetud vastu (suur punt `cover-large`, üle 60% maja pindalast). `partialCoverage` jääb tõeks. Ära lõdvenda 60% piiri, kui kasutaja ei palu: see hoiab naabri katuse ja õue eraldi.

Käsud: `pnpm --filter @roofit/api data:fetch-laz <buildingId>`, `pnpm --filter @roofit/api data:import-roofed-areas <file.gml>`. Python on `python` (3.14), paketid `laspy`, `lazrs`, `numpy`, `scipy` on paigaldatud. `spikes/roof-data/lidar_roof.py --outside` vajab impordi ajal scipy-t. Paljas CityGML-i hoonefragment tuleb mähkida `xmlns`-idega (`gml`, `core`, `bldg`, `gen`, `xAL`); see on `apps/api/src/lidar/outside-points.ts`-is.

## 5. Katusekest ja astmesein (`0286c98`)

LOD2 on pealtvaade. Katuse joon jääb mõõdetud rõngale. Räästas tähendab, et seinad ja viilu tipp liiguvad sissepoole (`apps/web/src/features/customer/roof-shell.ts`, sein maksimaalselt 80% kaugusest tsentroidini, plaadi paksus 0,1 m). Paneelid jäävad algsele tahutasandile.

Jagatud serv, mille otste kõrgused erinevad üle 0,3 m, joonistatakse seinana kahe kõrguse vahele, mitte maani. `Roof3D.tsx` (beež/oranž avalik ja admin) ja `LayoutOverlay3D.tsx` (fotodega kliendivaade).

## 6. Fotod (`0286c98`)

Eraldi fassaadipaneeli ei ole. Fotod lähevad olemasolevasse „lisa fotosid oma katusest“ paneeli. Ära muuda selle paneeli kujundust ega teksti. Halba fotot ei lükata tagasi. Madal kindlus joonistatakse ikka. UI-tekst on eesti keeles i18n-failis.

`POST`/`GET /v1/roof-requests/:id/facade?token=` on tahtlikult väljaspool OpenAPI-t. Ära lisa lepingusse uut välja, kui kasutaja ei palu. Välimus salvestub `apps/api/data/photos/facade/`. Ära kirjelda fotodelt inimesi, nägusid, numbrimärke ega loetavat aadressiteksti. Ära trüki `ANTHROPIC_API_KEY`-d ega avalikke tokeneid.

## 7. Mida mitte teha

- Ära muuda genereeritud faile (`packages/contracts/src/generated/**`). Fassaad ja katteroll ei vajanud lepingu muudatust.
- Ära muuda plaani faile `c:\Users\matti\.cursor\plans\`.
- Ära laadi alla kogu Eesti lidariruute. Ruut tõmmatakse ainult majale, mida parasjagu vaadatakse, käsuga `data:fetch-laz`. Mõõtmine ise ei laadi.
- Uuesti mõõtmine ei ole GET. Olek `measured|needs_manual_review|failed` → `remeasure` → `queued`, siis töö `measure-roof`. Job vahele jätab kõik, mis ei ole `queued`.

## 8. Järgmine mõistlik samm

Kui kasutaja tahab näha muutust praegusel fotomajal (`ehr-120667867`) või 9-tahulisel majal (`ehr-103001626`), tõmba ainult selle hoone LAZ-ruut ja mõõda see päring uuesti. Ilma ruuduta jääb kuju LOD2-ks. Pilliroo aste jääb tühjaks ka ruuduga: punkte seal ei võetud kattena vastu.
