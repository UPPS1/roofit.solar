# Üleandmine järgmisele backendi sessioonile

**Kuupäev:** 2026-11-21 · **Roll:** backend (BE-uurija → BE-geomeetria → BE-API) · **Haru:** `claude/sweet-davinci-a05ubz`

Kasutaja palve: **tee ainult backendi**. Frontendi ja Faas 0 teeb eraldi meeskond (Lead = FE-meeskond, haru `frontend`).

Loe enne alustamist: [AGENTS.md](../../AGENTS.md), [docs/agents/backend.md](../../docs/agents/backend.md), [docs/agents/STATUS.md](../../docs/agents/STATUS.md) (logi lõpp), [ADR 0001](../../docs/decisions/0001-roof-data-source.md).

---

## 1. Kus me oleme

| Rada | Olek |
|---|---|
| BE-0 andmeallikas (M1) | valmis. ADR 0001 `accepted`: **Maa- ja Ruumiameti LOD2** (`lod2-ee`), In-ADS aadressiotsing, LiDAR pärast MVP-d, Google Solar API-t ei kasutata |
| BE-0.1 testaadressid | `ülevaatusel`: ootab, et **kasutaja** vaataks 15 aadressi üle (`apps/api/test-data/addresses.json`) |
| BE-5 katusegeomeetria (`packages/roof-geometry`) | **valmis kõik 5.1–5.8** (merge'itud) |
| BE-1 API karkass | **valmis, PR [UPPS1/roofit.solar#12](https://github.com/UPPS1/roofit.solar/pull/12) avatud** (STATUS: `ülevaatusel`) |
| BE-2.1 Prisma skeem | **töös** (vt §2) |
| BE-2.2, 2.3, BE-3, BE-4, BE-6, BE-7, BE-8 | vaba |

Merge'itud PR-id: #1–#3 (BE-0), #5–#7, #9, #11 (BE-5). FE-meeskonna #4, #8, #10 (Faas 0, M0 valmis).

## 2. Pooleli: BE-2.1 Prisma skeem

**Tehtud (selles commit'is):**
- `apps/api/prisma/schema.prisma`: mudelid `User`, `Session`, `Product`, `RoofRequest`, `RoofMeasurement`, `PanelLayout` + enumid. JSONB lepingu kujul. Indeksid `createdAt`, `measurementStatus`, `salesStatus`, `(contactEmail, createdAt)`. `publicTokenHash` (sha256 hex, unique). `Session.tokenHash`.
- `apps/api/prisma.config.ts` (Prisma 7: URL configis, mitte skeemis; laeb juur-`.env`-i `process.loadEnvFile`-iga).
- Sõltuvused (`apps/api/package.json`): `prisma`, `@prisma/client`, `@prisma/adapter-pg` 7.10.1, `@node-rs/argon2` 2.2.2.
- `npx prisma validate` ja `npx prisma generate` töötavad. Klient genereeritakse kausta `src/generated/prisma/` (gitis ei ole: `apps/api/.gitignore`).

**Järgmised sammud (BE-2.1 lõpuni):**
1. Käivita Postgres (vt §4), siis `cd apps/api && npx prisma migrate dev --name init`. Lisa tekkinud migratsiooni SQL-i lõppu osaline unikaalne indeks: `CREATE UNIQUE INDEX "panel_layouts_one_current" ON "panel_layouts" ("requestId") WHERE "isCurrent";` (Prisma ei oska seda skeemis väljendada).
2. Skriptid:
   - `apps/api/package.json`: `"db:migrate": "prisma migrate deploy"`, `"db:migrate:dev": "prisma migrate dev"`, `"db:generate": "prisma generate"`, `"postinstall": "prisma generate"` (CI vajab klienti typecheck'iks, kui kood seda impordib).
   - Juur-`package.json`: `"db:migrate": "pnpm --filter @roofit/api db:migrate"` ja `"db:seed": "pnpm --filter @roofit/api db:seed"` (AGENTS.md järgi lisab need BE-2.1/2.2).
3. `src/db.ts`: `new PrismaClient({ adapter: new PrismaPg({ connectionString }) })`, import kaustast `./generated/prisma/client`. `config.ts`-is muuta `DATABASE_URL` vähemalt `NODE_ENV !== 'test'` korral kohustuslikuks (praegu valikuline).
4. Valmis kui: `pnpm db:migrate` loob skeemi puhtale andmebaasile. Kontrolli: `dropdb` → `createdb` → `pnpm db:migrate`.

**Siis BE-2.2 (seed, `prisma/seed.ts`):**
- Tooted: `packages/contracts/fixtures/products.json`.
- Admin env-ist: `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (argon2id, `@node-rs/argon2`). Kui pole seatud, jäta vahele koos hoiatusega.
- Päringud: `packages/contracts/fixtures/requests/*.json` (`RoofRequestDetail` kujul, kõik olekud, 6 koos mõõtmise ja paigutusega). `publicTokenHash = sha256(token)` failist `fixtures/request-tokens.json`, siis töötavad FE fixture-tokenid ka päris API vastu.
- Idempotentne: `upsert` ID järgi (fixture'ite ID-d on fikseeritud UUID-d).

**Siis BE-2.3:** `src/modules/<feature>/{repo,mapper}.ts`. Mapperi testid: DB-kirje → DTO vastab lepingule (`expectSchema`-laadne kontroll `src/plugins/contract-validator.ts`-i `compileSchema`-ga). Testandmebaas isoleeritakse eraldi andmebaasi `roofit_test` või transaktsiooni tagasivõtuga.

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
| toodang | Roofit / Lead | `simple` suuna- ja kaldetegurid on ligikaudsed; kinnitada PVGIS-iga (BE-6.2) |
| tooted | Roofit | moodulite vahe (praegu 0), NuClick mõõdud on fixture'is „ajutine“ |
| EHR 3D-kaksiku API | Lead | CC-1 viitab sellele, URL on teadmata. Kui sellel on hoone kaupa päring, võib see LOD2 hulgiimpordi asendada |

## 7. Järgmise sessiooni käivitusprompt

```
Oled roofit.solar projekti BE-API agent. Tee ainult backendi. Loe AGENTS.md, apps/api/HANDOFF.md,
docs/agents/backend.md ja docs/agents/STATUS.md (logi lõpp). Seadista keskkond HANDOFF.md §4 järgi.
Kontrolli, kas PR UPPS1/roofit.solar#12 on merge'itud, ja too main oma harusse.
Jätka BE-2.1-st (HANDOFF.md §2: migratsioon, skriptid, db.ts), siis BE-2.2 ja BE-2.3.
Iga vaheetapi lõpus: lint, typecheck, test, format:check, STATUS.md, PR. Küsi enne järgmise raja alustamist.
```
