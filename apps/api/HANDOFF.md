# Üleandmine järgmisele backendi sessioonile

> 2026-11-22 seis on [HANDOFF.md](../../HANDOFF.md). See fail on 2026-11-21 ega kirjelda localhosti (In-ADS, LOD2, katuse lõpetamine, fassaad).



**Kuupäev:** 2026-11-21 · **Roll:** backend (BE-uurija → BE-geomeetria → BE-API) · **Haru:** `claude/loving-einstein-kpzo3e`

Kasutaja palve: **tee ainult backendi**. Frontendi ja Faas 0 teeb eraldi meeskond (Lead = FE-meeskond, haru `frontend`).

Loe enne alustamist: [AGENTS.md](../../AGENTS.md), [docs/agents/backend.md](../../docs/agents/backend.md), [docs/agents/STATUS.md](../../docs/agents/STATUS.md) (logi lõpp), [ADR 0001](../../docs/decisions/0001-roof-data-source.md).

---

## 1. Kus me oleme

| Rada | Olek |
|---|---|
| BE-0 andmeallikas (M1) | valmis. ADR 0001 `accepted`: **Maa- ja Ruumiameti LOD2** (`lod2-ee`), In-ADS aadressiotsing, LiDAR pärast MVP-d, Google Solar API-t ei kasutata |
| BE-0.1 testaadressid | `ülevaatusel`: ootab, et **kasutaja** vaataks 15 aadressi üle (`apps/api/test-data/addresses.json`) |
| BE-5 katusegeomeetria (`packages/roof-geometry`) | **valmis kõik 5.1–5.8** (merge'itud) |
| BE-1 API karkass | **valmis** (PR [UPPS1/roofit.solar#12](https://github.com/UPPS1/roofit.solar/pull/12) oli veel avatud; selle haru sisaldab seda tööd) |
| BE-2 andmebaas (2.1 skeem, 2.2 seed, 2.3 repositooriumid) | **valmis kõik 3** (vt §2) |
| BE-3 aadressid ja hooned, BE-4 päringud ja töösabajärjekord | valmis (sessioon loving-einstein, merge'itud) |
| BE-6.1 `measure-roof` päris LOD2-ga | **ülevaatusel** (sessioon sweet-davinci): LOD2 import, `BUILDINGS=lod2`, õiged korduskatsed, vt §2c |
| BE-6.2 toodangu hinnang | **ülevaatusel** (sessioon sweet-davinci): PVGIS koos `simple` varuvariandiga, vt §2c |
| BE-7.1 autentimine | **ülevaatusel** (sessioon sweet-davinci): login/logout/me, sessiooniküpsis, `requireStaff` lisandub kaitstud operatsioonidele automaatselt, vt §2d |
| BE-6.3 paigutuse ümberarvutus, tooted | **ülevaatusel** (sessioon sweet-davinci): vt §2e |
| BE-7.2–7.4, BE-8 | vaba |

Merge'itud PR-id: #1–#3 (BE-0), #5–#7, #9, #11 (BE-5). FE-meeskonna #4, #8, #10 (Faas 0, M0 valmis).

## 2. Tehtud: BE-2 andmebaas (2.1, 2.2, 2.3)

**BE-2.1 skeem ja migratsioon**
- `apps/api/prisma/schema.prisma`: `User`, `Session`, `Product`, `RoofRequest`, `RoofMeasurement`, `PanelLayout`. JSONB lepingu kujul.
- Migratsioon `prisma/migrations/20261121144139_init`. Lõpus on **käsitsi lisatud** osaline unikaalne indeks `panel_layouts_one_current` („üks kehtiv paigutus päringu kohta“) — Prisma ei oska seda skeemis väljendada. `prisma migrate dev` ei näe selles triivi, aga **kui muudad skeemi ja genereerid uue migratsiooni, kontrolli, et indeks jääb alles.**
- Skriptid: juurest `pnpm db:migrate` (`migrate deploy`), `pnpm db:seed`; `apps/api`-s ka `db:migrate:dev`, `db:generate`. `postinstall` käivitab `prisma generate` (CI vajab klienti).
- `src/db.ts`: `createDb(config)` → klient `PrismaPg` adapteriga. **Tüübid:** `Db` = `Prisma.TransactionClient` (repositooriumid võtavad selle — töötab ka testi transaktsioonis), `DbConnection` = täisklient.
- `DATABASE_URL` on nüüd **kohustuslik, kui `NODE_ENV !== 'test'`**.

**BE-2.2 seed** — `pnpm db:seed`
- Loogika on `src/seed.ts`-is (typecheck'itud ja testitav), `prisma/seed.ts` on õhuke sisend. Koodist: `seed(db, { email, password })`.
- Andmed lepingu fixture'itest: 2 toodet, 2 töötajat (`staff.json`) + admin env-ist (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, argon2id), 10 päringut (kõik olekud, 6 koos mõõtmise ja paigutusega).
- `publicTokenHash = sha256(token)` — **FE fixture-tokenid töötavad ka päris API vastu.**
- Idempotentne (upsert unikaalse võtme järgi). Nullitavad JSON-veerud: kasuta `Prisma.DbNull`, mitte `null`.

**BE-2.3 repositooriumid ja mapperid**
- `src/modules/{roof-requests,products,auth}/{repo,mapper}.ts`. Marsruudis: `createRoofRequestRepo(app.db)`.
- `app.db` tuleb `src/plugins/db.ts`-st (registreeritakse ainult siis, kui `DATABASE_URL` on seatud; ühendus suletakse `onClose`-is).
- Mapperid vastendavad DB-kirje lepingu DTO-ks: `toDetail`, `toListItem`, `toPublic`, `toMeasurement`, `toLayout`, `toProduct`, `toStaffUser`.
- **Testandmebaas:** eraldi andmebaas `roofit_test` (`TEST_DATABASE_URL`, muidu `DATABASE_URL` + `_test`). `test/global-setup.ts` loob selle, migreerib ja seemnendab üks kord jooksu kohta. Kirjutavad testid: `withRollback(db, async (tx) => …)` (`test/helpers/db.ts`). Lugevad testid kasutavad seemnes olevaid andmeid.
- **`pnpm --filter @roofit/api test` vajab nüüd töötavat Postgresit** (vt §4). CI-s on Postgres-service olemas ja `DATABASE_URL` seatud, nii et CI ei vaja muudatusi.
- DTO kontroll testis: `expectMatchesSchema(value, 'RoofRequestDetail')` (`test/helpers/contract.ts`).

**Järgmine töö:** BE-3.1 (geokodeerija liides) või BE-7.1 (autentimine) — mõlemad sõltuvad BE-2.3-st. Vt `docs/agents/backend.md`.

## 2b. MVP käivitamine (kliendi voog, päris API)

Backend katab kliendi voo täielikult. Admini (BE-7) ja päris LOD2 mõõtmist (BE-6.1) **ei ole** — kasutaja palve oli „ainult hädavajalik MVP“.

```bash
pg_ctlcluster 16 main start      # vt §4
pnpm install
pnpm db:migrate && pnpm db:seed
WORKER_INLINE=true pnpm dev:api  # :4000, worker samas protsessis
pnpm dev:web                     # :3000, /api/* proksitakse :4000-le (apps/web/next.config.ts)
```

Kontrollitud käsitsi kogu ahel **läbi frontendi proksi** (`http://localhost:3000/api/...`), ilma ühegi koodimuudatuseta:
`GET /api/v1/addresses/search?q=Tamme` → `GET /api/v1/buildings?lat=&lng=` → `POST /api/v1/roof-requests` → `GET /api/v1/roof-requests/{id}?token=` → `measured`, `92,376 m², 19 paneeli, 3,42 kWp, 3249 kWh`.

**Piirangud, mida demol teada (ainult fixture):** mõõtmine tuleb fixture'itest, seega päris katusemõõdud annavad ainult 6 fixture-hoonet (`fixture-bld-*`, `ehr-121388566`); muu hoone → `needs_manual_review` / `NO_ROOF_DATA`. Aadressiotsing on `GEOCODER=fixture` (10 aadressi). **Päris majad:** `GEOCODER=inads` + `BUILDINGS=lod2` + import (vt §2c ja [README.md](README.md)). `inads` + fixture või tühi LOD2 tabel → `GET /buildings` `[]`.

## 2c. Päris LOD2 andmed (BE-6.1)

`BUILDINGS=lod2` korral tulevad hoonekandidaadid ja katuse geomeetria imporditud Maa- ja Ruumiameti LOD2-st (ADR 0001). Mõõtmine: `lod2ToRoofModel` → `measureRoof` → vaikepaigutus (esimene aktiivne toode). Toorandmed salvestatakse `RoofMeasurement.raw`-sse.

```bash
# 1. import: --demo (15 testaadressi) või omavalitsuse CityGML (zip lahti pakkida)
pnpm --filter @roofit/api data:import-lod2 --demo
pnpm --filter @roofit/api data:import-lod2 /path/to/hooned_lod2-Tartu_linn.gml
# 2. päris aadressid + päris hooned + päris katused (.env: GEOCODER=inads BUILDINGS=lod2)
WORKER_INLINE=true pnpm dev:api
```

Windows (`C:\Users\matti\Documents\roofit.solar`) ja zip-i lahtipakkimine: [apps/api/README.md](README.md). `cmd.exe` ei laienda `*.gml` — anna kaust või `--demo`. Zip-i otse importida ei saa.

- Allalaadimine: `https://geoportaal.maaruum.ee/index.php?lang_id=2&plugin_act=otsing&andmetyyp=hooned_lod2&dl=1&f=hooned_lod2-<Omavalitsus>-citygml.zip&page_id=837` (nt `Tartu_linn`, `Tallinn`, `V%C3%B5ru_linn`). Kõik failid on lehel `https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html`.
- Import loeb faili voona ja on idempotentne (upsert hoone ID järgi). Võru linn (35 MB, 4363 hoonet) võtab 3,3 s; Tallinn (568 MB) võtab hinnanguliselt ~1 min.
- Hoone ID on `ehr-<EHR-kood>` (ilma EHR-koodita `lod2-<gml id>`).
- **Kontrollitud:** kõik 4363 Võru linna hoonet läbisid mõõtmise ja paigutuse. **4330 (99,2%) mõõdeti automaatselt**, 33 (0,8%) said `GeometryError`-i ja läksid käsitsi teele (`GEOMETRY_INVALID`), ootamatuid vigu 0. Keskmine aeg 55 ms hoone kohta, aeglaseim 13 s (väga suur hoone, töö ajalõpp on 120 s).
- Läbi elava API kontrollitud: `GET /v1/buildings` Võru tn 70 → `ehr-104038430`, `distanceM: 0`. `POST` → `measured`: 306 m² kaldes, 157 NuClick 180 moodulit, 28,26 kWp.
- **Korduskatsed:** `JobContext { attempt, lastAttempt }` tuleb pg-bossi `retryCount`-ist. Tehniline viga jätab oleku `measuring`, järgmine katse jätkab ja alles viimane katse paneb `failed` + `PROVIDER_ERROR`. Puuduv hoone (`NO_ROOF_DATA`), kasutuskõlbmatu geomeetria (`GEOMETRY_INVALID`) ja hoone vahelejätmine (`CUSTOMER_SKIPPED_BUILDING`) lähevad kohe `needs_manual_review`-sse ilma korduskatseta.

**Toodang (BE-6.2):** `PRODUCTION_ESTIMATOR=pvgis` (vaikimisi) | `simple`. PVGIS 5.3 (`re.jrc.ec.europa.eu`, tasuta, võtit pole):
- päring tahu kaupa peakpower = 1 kWp, `loss=14`, `mountingplace=building` (Roofiti integreeritud moodulid);
- asimuut teisendatakse `aspect = asimuut − 180` (PVGIS: 0 = lõuna, −90 = ida);
- vahemälu võti on (lat/lon 3 kohta, kalle ja aspect 1°), TTL 24 h;
- ajalõpp 5 s; mis tahes viga → kogu paigutus `simple`-le ja eeldustesse kirjutatakse põhjus.

`src/providers/production/` (`createProductionEstimator`, `withProduction(layout, facets, {lat,lng}, estimator)`, mida saab kasutada ka BE-6.3 ümberarvutuses). Testid kasutavad salvestatud vastuseid (`test/fixtures/pvgis/recordings.json`, taasesitus `test/helpers/pvgis.ts`). Uuesti salvestamine: `NODE_USE_ENV_PROXY=1 npx tsx test/fixtures/pvgis/record.ts` (`apps/api`-s). Elavas API-s Võru tn 70: PVGIS 21 559 kWh vs `simple` 22 541 kWh (−4,4%). Pilvekonteineris vajab Node'i `fetch` proksi jaoks `NODE_USE_ENV_PROXY=1`, muidu läheb PVGIS-i päring alati varuvariandile.

## 2d. Töötajate sisselogimine (BE-7.1)

- `POST /v1/auth/login` → argon2id kontroll. Tundmatu e-posti korral kontrollitakse näiv räsi, et aeg ei reedaks, kas konto on olemas. Vastus on alati sama 401.
- Sessioon salvestatakse tabelisse `sessions`, kus on ainult tokeni SHA-256 (`src/modules/auth/repo.ts`). Küpsis `rf_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, 7 päeva, tootmises ka `Secure`.
- Piirang: 5 katset minutis IP kohta ja e-posti kohta → 429 + `Retry-After`. Loendurid on protsessi mälus, nagu `POST /v1/roof-requests` puhul.
- `POST /v1/auth/logout` on idempotentne ja vastab alati 204 (lepingus 401 pole), küpsis kustutatakse.
- **Kaitstud operatsioonid:** kui operatsioonil on lepingus `security: cookieAuth` ja dokumenteeritud 401, lisab `app.operation(...)` ise `onRequest: app.requireStaff`-i (`src/plugins/contract.ts`). Sessioon kontrollitakse enne valideerimist, nii et küpsiseta päring saab alati 401. Handleris on töötaja `req.staff`-is (BE-7.2–7.4, BE-6.3 jaoks: `updatedBy = req.staff.id`). Ilma `authPlugin`-ita (andmebaasita) kaitstud operatsiooni registreerimine ebaõnnestub käivitusel.
- Kohalik sisselogimine: `.env`-is `SEED_ADMIN_EMAIL` ja `SEED_ADMIN_PASSWORD` → `pnpm db:seed`. Fixture-töötajad sisse logida ei saa (neil on juhuslik räsi).
- **Testid käivad nüüd failikaupa järjest** (`vitest.config.ts`, `fileParallelism: false`): flow- ja auth-testid kirjutavad päris ridu, repositooriumi testid loevad ridu kokku. Paralleelselt nägid nad üksteise ridu. Kogu komplekt võtab ~16 s.

## 2e. Paigutuse ümberarvutus ja tooted (BE-6.3)

- `GET /v1/products`: aktiivsed tooted andmebaasist (`powerWp` järgi).
- `POST /v1/admin/roof-requests/{id}/layout` (ainult töötaja): `src/modules/layouts/`.
  - **Katusemudel:** LOD2-mõõtmisel parsitakse uuesti `raw.cityGml`. Muul juhul (fixture-mõõtmised, seed) ehitatakse mudel lepingu kujust: tahu polügoon + `vertexHeightsM` (CC-1), takistused, jalajälg (`roof-model.ts`). Mõlemad annavad salvestatud paigutuse täpselt tagasi. Seda kontrollib test kõigil 6 seed-katusel ja päris LOD2 katusel.
  - Toodang tuleb `PRODUCTION_ESTIMATOR` järgi, hoone jalajälje keskpunktis.
  - Vana paigutus jääb ajalukku (`isCurrent = false`). Samaaegne salvestus (P2002) → 409 `LAYOUT_CONFLICT`.
  - **409:** `MEASUREMENT_RUNNING` (`queued`/`measuring`), `NO_MEASUREMENT`, `MEASUREMENT_INCOMPLETE` (tippude kõrgused puuduvad).
  - **422:** lepinguvead, tundmatu või mitteaktiivne `productId`, tundmatu `includeFacetIds`.
- Testiabi: `test/helpers/auth.ts` (`createTestStaff`, `loginCookie`) admin-endpointide testimiseks.

## 3. Oluline kood, mida järgmine sessioon kasutab

- **Uus endpoint:** `app.operation('<operationId>', handler)` mooduli `routes.ts`-is, registreeri see `src/app.ts`-is. Meetod ja tee tulevad `openapi.yaml`-ist. Päring ja vastus valideeritakse automaatselt (testides `strict`).
- **Vead:** `src/errors.ts` (`NotFoundError`, `ConflictError`, `UpstreamError`, `ValidationError`, `TooManyRequestsError`, …) → `application/problem+json`. Valideerimisvea staatus valitakse automaatselt: 422 → 400 → 404.
- **Testid:** `test/helpers/app.ts` (`buildTestApp(env, setup)` koos logide püüdmisega), `test/helpers/contract.ts` (`expectMatchesContract(res, operationId, status)`).
- **Geomeetria (BE-6 jaoks):** `@roofit/roof-geometry`:
  - `lod2ToRoofModel(cityGmlXml, { asOf })` → `measureRoof(model)` → lepingu `RoofMeasurement` (ilma `id`/`measuredAt`);
  - `layoutPanels(model, product, params)` → `PanelLayout` (ilma `id`/`createdAt`);
  - `GeometryError` (`code: 'GEOMETRY_INVALID'`) → `needs_manual_review`.
  
  Vt `packages/roof-geometry/README.md`.
- **LOD2 andmed:** omavalitsuste CityGML-failid lehelt `https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html`. Hoone leitakse EHR-koodi järgi. `posList` järjekord on **N, E, H**. Import (BE-3.3/BE-6): vt ADR 0001 „Tagajärjed“.
- **In-ADS geokodeerija (BE-3.1):** `https://inaadress.maaamet.ee/inaadress/gazetteer?address=<q>&results=<n>` (ka pöördotsing `?x=&y=`). Hoone aadressi `tunnus` on EHR-kood.

## 4. Keskkond (pilvesessioon on ajutine, korda iga uue konteineri alguses)

```bash
pnpm install                     # pärast iga pull'i! muidu: "Cannot find type definition file for 'node'"
pg_ctlcluster 16 main start      # Postgres 16 on konteineris juba olemas
su postgres -c "psql -c \"CREATE ROLE roofit LOGIN PASSWORD 'roofit' CREATEDB;\" -c \"CREATE DATABASE roofit OWNER roofit;\""
cd apps/api && npx prisma generate
```

- `DATABASE_URL=postgresql://roofit:roofit@localhost:5432/roofit` (sama mis `docker-compose.yml`-is ja `.env.example`-s).
- Testid kasutavad eraldi andmebaasi `roofit_test`, mille `test/global-setup.ts` loob ise (rollil `roofit` on `CREATEDB`). Pärast skeemi muutmist: `dropdb roofit_test` ja järgmine testijooks loob selle uuesti.
- Skeemi nullist: `su postgres -c "psql -c 'DROP DATABASE IF EXISTS roofit;' -c 'CREATE DATABASE roofit OWNER roofit;'"` → `pnpm db:migrate` → `pnpm db:seed`.
- Docker'it konteineris pole, seepärast `pnpm db:up` ei tööta. Kasuta ülaltoodud kohalikku Postgresi.
- Võrk: pilvekeskkonnas **roofit.solar** on lubatud `inaadress.maaamet.ee`, `kaart.maaamet.ee`, `geoportaal.maaamet.ee`, `geoportaal.maaruum.ee`, `developers.google.com`, `cloud.google.com` + paketiregistrid. Node'i `fetch` vajab proksi jaoks `NODE_USE_ENV_PROXY=1` (spike-skriptid).
- Pythoni spike'id (`spikes/roof-data/`): `pip install laspy lazrs numpy scipy`.

## 5. Töövõtted ja lõksud

- **Push ainult harusse `claude/sweet-davinci-a05ubz`.** Pärast PR-i merge'i: `git fetch origin && git merge --ff-only origin/main` (või `git merge origin/main`) ja uus PR. **Force-push on keelatud** (auto mode blokeeris). Kasuta merge'i.
- Iga vaheetapp: lukusta STATUS.md-s (`töös` + commit) → töö → `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check` → STATUS `ülevaatusel` + logikirje → PR repo malli järgi (`.github/pull_request_template.md`). Pärast merge'i märgi rida `valmis`.
- AGENTS.md reeglid: kood ja commit'id inglise keeles, dokumentatsioon eesti keeles. Leping on tõde. `openapi.yaml`-i ega `packages/contracts/**`-i ära muuda (ettepanek: `docs/agents/contract-changes.md`). Uus env-muutuja → `.env.example` kommentaariga.
- Commit'i lõppu: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ja `Claude-Session: …` (vt süsteemi juhist).

## 6. Avatud küsimused ja ettepanekud

| | Kellele | Mis |
|---|---|---|
| CC-2 | Lead (FE) | genereerida fixture'id `@roofit/roof-geometry`-ga (toodangu tegurid, `eaveHeightM` määratlus, torude pikkus lõigu kaupa, `pilliroo-11` jalajälg). Kontroll: `pnpm --filter @roofit/roof-geometry fixtures:check` |
| CC-3 | Lead (FE) | `login` ja `listRoofRequests` vajavad 400/422 vastust lepingus |
| §3.2/§3.3 | Lead | täpsustused STATUS logis: horisontaalsuse kaldereegel, lame tahu serv jalajälje sees → `wall`, torude pikkus lõigu kaupa |
| BE-0.1 | kasutaja | vaata 15 testaadressi üle, ideaalis lisa Roofiti käsitsi mõõdetud objektid (INT-4.1) |
| CI | Integraator | CI ei jooksuta migratsioone; kaaluge `pnpm db:migrate` sammu (Postgres-service on olemas). Testid seadistavad oma andmebaasi ise. |
| toodang | Roofit / Lead | `simple` suuna- ja kaldetegurid on ligikaudsed; kinnitada PVGIS-iga (BE-6.2) |
| tooted | Roofit | moodulite vahe (praegu 0), NuClick mõõdud on fixture'is „ajutine“ |
| EHR 3D-kaksiku API | Lead | CC-1 viitab sellele, URL on teadmata. Kui sellel on hoone kaupa päring, võib see LOD2 hulgiimpordi asendada |

## 7. Järgmise sessiooni käivitusprompt

```
Oled roofit.solar projekti BE-API agent. Tee ainult backendi. Loe AGENTS.md, apps/api/HANDOFF.md,
docs/agents/backend.md ja docs/agents/STATUS.md (logi lõpp). Seadista keskkond HANDOFF.md §4 järgi.
BE-1 ja BE-2 on valmis. Vali STATUS.md-st oma rolli esimene vaba vaheetapp, mille sõltuvused on
valmis (BE-3.1 geokodeerija või BE-7.1 autentimine), märgi see töös ja commit'i.
Iga vaheetapi lõpus: lint, typecheck, test, format:check, STATUS.md, PR. Küsi enne järgmise raja alustamist.
```
