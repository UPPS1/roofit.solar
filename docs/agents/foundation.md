# Faas 0 — vundament (Lead-agent)

## Agendi kontekst

| | |
|---|---|
| **Roll** | Lead / lepingu omanik. Loob aluse, millel FE ja BE saavad paralleelselt töötada. Hiljem haldab lepingumuudatusi. |
| **Loe enne** | [AGENTS.md](../../AGENTS.md), [mvp-plan.md](../mvp-plan.md), [roof-measurements.md](../domain/roof-measurements.md), `packages/contracts/openapi.yaml` |
| **Sinu kaustad Faas 0-s** | kogu repo (rajad pole veel alanud) |
| **Sinu kaustad pärast M0-i** | `packages/contracts/**`, `docs/mvp-plan.md`, `docs/decisions/**`, juurkonfiguratsioon (`package.json`, `turbo.json`, `tsconfig.base.json`) |
| **Väljund, millest teised sõltuvad** | töötav monorepo, lepingu v0.1 genereeritud tüübid, fixture'id, MSW mockid, Prism mock, CI, käsud AGENTS.md-s |
| **Ära tee** | Ära kirjuta äriloogikat ega UI-d. Karkassid peavad olema tühjad, aga käivituvad. |
| **Paralleelselt sinuga** | BE-uurija teeb BE-0 (andmeallika spike) ja ei puutu repo koodi |

Faas 0 tehakse **järjestikku** ja **ühe agendiga**. Kõik vaheetapid on väikesed, et iga sammu saaks eraldi üle vaadata.

---

## 0.1 Monorepo skelett — S

**Tee**
- `pnpm` workspaces: `apps/*`, `packages/*`. Juur-`package.json` koos `packageManager` väljaga, Node 22 (`.nvmrc`).
- Turborepo: `turbo.json` ülesannetega `build`, `dev`, `lint`, `typecheck`, `test`.
- `tsconfig.base.json` (`strict: true`, `noUncheckedIndexedAccess: true`), ESLint (flat config) + Prettier, `.editorconfig`.
- `.gitignore`, `.env.example` (kõik muutujad kommentaaridega, väärtused tühjad või ohutud vaikeväärtused).

**Valmis kui**
- [ ] `pnpm install && pnpm lint && pnpm typecheck` töötab (tühjal repol) ilma vigadeta.
- [ ] `.env.example` on olemas, `.env` on `.gitignore`-s.

## 0.2 Rakenduste karkassid — S

**Tee**
- `apps/web`: Next.js (App Router, TypeScript, Tailwind, `src/` kaust). Avaleht kuvab „roofit.solar — tulekul“. `next.config` sisaldab rewrite'i `/api/:path*` → `${API_URL}/:path*`.
- `apps/api`: Fastify, `src/server.ts`, `GET /health` → `{ "status": "ok" }`, port `4000`.
- `packages/contracts`: tühi pakett (`src/index.ts`), ehitus `tsup`-iga.
- `packages/roof-geometry`: tühi pakett + Vitest + üks näidistest.
- Pakettide nimed: `@roofit/web`, `@roofit/api`, `@roofit/contracts`, `@roofit/roof-geometry`.
- Juurkäsud: `pnpm dev:web`, `pnpm dev:api`, `pnpm test`.

**Valmis kui**
- [ ] `pnpm dev:web` → http://localhost:3000 näitab lehte.
- [ ] `pnpm dev:api` → `curl localhost:4000/health` tagastab `{"status":"ok"}`.
- [ ] `pnpm --filter @roofit/roof-geometry test` on roheline.

> Pärast 0.2 võib **BE-geomeetria agent alustada BE-5-ga** (vt STATUS.md).

## 0.3 Leping v0.1 — S

**Tee**
- `packages/contracts/openapi.yaml`: võta selle plaani mustand ja paranda lindi leitud vead.
- Lint: `@stoplight/spectral-cli` (`.spectral.yaml`: `spectral:oas` + reegel, et igal operatsioonil on `operationId`). Käsk `pnpm contract:lint`.
- Tüübid: `openapi-typescript` → `packages/contracts/src/generated/schema.d.ts`. Käsk `pnpm contract:gen`. Faili päisesse kommentaar `// GENERATED — do not edit`.
- Ekspordi `packages/contracts/src/index.ts`-st:
  - `paths`, `components` tüübid ja mugavusaliased (`export type RoofRequestDetail = components['schemas']['RoofRequestDetail']` jne kõigi skeemide kohta)
  - `createApiClient(baseUrl)` (`openapi-fetch` peal)
  - `openapiDocument` (parsitud YAML backendi valideerimiseks)
- CI-kontroll: `pnpm contract:gen && git diff --exit-code` (genereeritud failid peavad olema ajakohased).

**Valmis kui**
- [ ] `pnpm contract:lint` ilma vigadeta.
- [ ] `pnpm contract:gen` loob tüübid, `pnpm typecheck` on roheline.
- [ ] Näidisfail `apps/web` või `apps/api` impordib `RoofRequestDetail` tüübi ilma vigadeta.

## 0.4 Fixture'id ja mockid — M

**Tee**
- `packages/contracts/fixtures/`:
  - `measurements/<id>.json` iga [sünteetilise testkatuse](../domain/roof-measurements.md#6-sünteetilised-testkatused-kohustuslik-testikomplekt) kohta: `gable-10x8-30`, `hip-12x8-25`, `l-shape-valley`, `flat-15x10`, `gable-chimney`. Geomeetria on päris koordinaatidel (nt Tartu ümbruses), väärtused vastavad domeenidokumendi tabelile.
  - `layouts/<id>.json` iga mõõtmise vaikepaigutus.
  - `requests/` — päringud igas olekus: `queued`, `measuring`, `measured` (×5, igale katusele), `needs_manual_review`, `failed`.
  - `addresses.json` (10 soovitust), `buildings.json` (2–3 kandidaati ühe punkti ümber, üks neist `containsAddressPoint: true`), `products.json` (2 toodet, ajutised väärtused, märgitud `TODO(product-data)`), `staff.json`.
- **Fixture'ite valideerimine:** test, mis kontrollib iga fixture'i vastavust lepingu skeemile (Ajv + `openapiDocument`). Käsk `pnpm contract:test`.
- `packages/contracts/mocks/`:
  - MSW handlerid kõigile endpointidele, mis tagastavad fixture'eid.
  - **Stsenaariumid:** handler loeb päisest `x-mock-scenario` või küpsisest `mock_scenario` väärtuse (`happy`, `needs_manual`, `failed`, `slow`, `empty`, `errors`). Vaikimisi `happy`.
  - Simuleeritud olekumasin: `POST /v1/roof-requests` → järgmised GET-id annavad `queued` → `measuring` → `measured` (või stsenaariumi järgi) umbes 6 s jooksul.
  - Mock-login: `admin@roofit.test` / `password123` (ainult mockis).
- Prism: `pnpm contract:mock` → `prism mock packages/contracts/openapi.yaml -p 4010`.

**Valmis kui**
- [ ] `pnpm contract:test` on roheline: kõik fixture'id vastavad skeemile.
- [ ] MSW handlerid on eksporditud `@roofit/contracts/mocks` alt ja katavad **kõik** `operationId`-d (test kontrollib).
- [ ] `pnpm contract:mock` käivitub ja `curl localhost:4010/v1/products` vastab.

## 0.5 Infra ja CI — S

**Tee**
- `docker-compose.yml`: `postgres:16` (port 5432, volume, healthcheck). Käsk `pnpm db:up` / `pnpm db:down`.
- GitHub Actions `ci.yml`: install (pnpm cache) → `contract:lint` → `contract:gen` + diff → `lint` → `typecheck` → `test` (Postgres service konteineriga).
- `CODEOWNERS` vastavalt failiomandile (kui kasutatakse GitHubi review'sid).
- PR-mall `.github/pull_request_template.md`: vaheetapi ID, „Valmis kui“ linnukesed, STATUS.md uuendatud.

**Valmis kui**
- [ ] `pnpm db:up` käivitab Postgresi, healthcheck on roheline.
- [ ] CI jookseb PR-il roheliselt.

## 0.6 Agentide kontekst — S

**Tee**
- Kopeeri repo juurkausta: `AGENTS.md`, `CLAUDE.md`, `docs/**` sellest plaanist.
- Kontrolli, et kõik AGENTS.md-s loetletud käsud eksisteerivad. Puuduvad lisa või märgi „luuakse etapis X“.
- Täida STATUS.md: kõik Faas 0 read on `valmis`, teised `vaba`.
- Lisa `docs/decisions/README.md` (ADR-mall: kontekst, valikud, otsus, tagajärjed).
- `apps/web` kausta struktuur (tühjad kaustad `.gitkeep`-iga), et FE-agendid teaksid piire:
  `src/app/(public)`, `src/app/admin`, `src/features/customer`, `src/features/admin`, `src/components/ui`, `src/lib`.
- `apps/api` kausta struktuur: `src/modules`, `src/plugins`, `src/providers`, `src/jobs`, `test/`.

**Valmis kui**
- [ ] Uus agent, kes loeb ainult AGENTS.md-d ja oma raja faili, teab, kust alustada (kontrolli: lase ühel agendil kirjeldada oma esimest sammu).
- [ ] **M0 saavutatud** (vt mvp-plan.md §8). Lisa STATUS.md logisse rida `M0 valmis`.

---

## Pärast M0-i: lepingu omaniku kohustused

- Vaata [contract-changes.md](contract-changes.md) vähemalt iga vaheetapi vahel.
- Lisavad muudatused: rakenda, tõsta `info.version` minor-versiooni, käivita `contract:gen`, uuenda fixture'id ja mockid **samas PR-is**, kirjuta logisse.
- Murdvad muudatused: ainult mõlema raja nõusolekul (logis kirjas). Pärast M2a/M2b-d enne integratsiooni need põhimõtteliselt keelatud.

## CC-4 ja CC-5 Lepingu laiendused (ADR 0003) — S · Lead

Vaheetapid CC-4 (v0.3.0) ja CC-5 (v0.4.0): kirjeldused (Tee, Valmis kui), sõltuvused ja järjekord on [ADR 0003-s](../decisions/0003-roof-completion.md). Lukusta need [STATUS.md](STATUS.md) jaotises „Katuse täiendamine (ADR 0003)“.
