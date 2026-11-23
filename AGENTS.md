# AGENTS.md — roofit.solar

**Iga agent loeb selle faili enne mis tahes muudatust.** Seejärel loe oma raja faili (tabel allpool) ja [docs/agents/STATUS.md](docs/agents/STATUS.md).

## Mida me ehitame

Klient sisestab aadressi → süsteem leiab hoone ja **mõõdab katuse automaatselt**: tahud (pindala, kalle, asimuut), servad (hari, nurgahari, neel, räästas, otsaserv, seinaliide), vihmaveesüsteem (rennid, nurgad, otsakorgid, lehtrid, torud), takistused → arvutab **Roofiti päikesepaneelide paigutuse** (paneelid, kWp, aastatoodang) → Roofiti töötaja näeb kõike admin-vaates ja teeb pakkumise.

- Meisterplaan: [docs/mvp-plan.md](docs/mvp-plan.md)
- Mõisted ja arvutusreeglid (**kohustuslik**): [docs/domain/roof-measurements.md](docs/domain/roof-measurements.md)
- API leping (**ainus liides FE ja BE vahel**): [packages/contracts/openapi.yaml](packages/contracts/openapi.yaml)

## Repo

```
apps/web                 Next.js — klient + admin            → frontendi rada
apps/api                 Fastify REST + pg-boss worker        → backendi rada
packages/contracts       OpenAPI, genereeritud tüübid, fixture'id, MSW mockid → Lead
packages/roof-geometry   puhas TS: katus, servad, rennid, paigutus           → BE-geomeetria
docs/                    plaanid, agentide kontekst, otsused (ADR), valideerimine
e2e/                     täislahenduse E2E                    → Integraator
tools/fixtures           fixture'ite generaator (roof-geometry → contracts/fixtures) → Lead
```

## Rollid, failid ja raja failid

| Roll | Raja fail | Võib muuta | Ei tohi muuta |
|---|---|---|---|
| **Lead** (lepingu omanik) | [foundation.md](docs/agents/foundation.md) | Faas 0-s kõike; hiljem `packages/contracts/**`, juurkonfiguratsiooni, `docs/mvp-plan.md`, `docs/decisions/**` | pärast M0-i `apps/**` sisu |
| **BE-uurija** | [backend.md](docs/agents/backend.md) BE-0 | `docs/decisions/**`, `apps/api/test-data/**`, `spikes/**` | muud koodi |
| **BE-API** | [backend.md](docs/agents/backend.md) | `apps/api/**` | `apps/web/**`, `packages/contracts/**`, `packages/roof-geometry/**` |
| **BE-geomeetria** | [backend.md](docs/agents/backend.md) BE-5 | `packages/roof-geometry/**` | kõike muud |
| **FE-alus** | [frontend.md](docs/agents/frontend.md) FE-0, FE-9 | `apps/web/**` (ühised osad) | `apps/api/**`, `packages/**` |
| **FE-klient** | [frontend.md](docs/agents/frontend.md) FE-1–4 | `apps/web/src/app/(public)/**`, `apps/web/src/features/customer/**`, `apps/web/messages/et/customer.json`; `src/components/ui`, `src/lib` ainult täiendada | admin-kaustad, `apps/api/**`, `packages/**` |
| **FE-admin** | [frontend.md](docs/agents/frontend.md) FE-5–8 | `apps/web/src/app/admin/**`, `apps/web/src/features/admin/**`, `apps/web/messages/et/admin.json`; `src/components/ui`, `src/lib` ainult täiendada | kliendi kaustad, `apps/api/**`, `packages/**` |
| **Integraator** | [integration.md](docs/agents/integration.md) | `e2e/**`, `docker-compose*.yml`, `.github/**`, `deploy/**`, `docs/validation/**` | rakenduste ja pakettide koodi (vead → `INT-fix` read) |

**Kõik** võivad muuta: [STATUS.md](docs/agents/STATUS.md) (oma read ja logi lõppu lisamine), [contract-changes.md](docs/agents/contract-changes.md) (ettepanekud).

## Kuldreeglid

1. **Leping on tõde.** FE ja BE räägivad ainult `openapi.yaml` kaudu. Lepingut muudab ainult Lead. Teised kirjutavad ettepaneku.
2. **Genereeritud faile ei muudeta käsitsi** (`packages/contracts/src/generated/**`, `apps/web/vendor/roofit-contracts/**`). Käivita `pnpm contract:gen` ja `pnpm contracts:vendor`.
3. **Üks vaheetapp = üks haru = üks PR.** Ära alusta vaheetappi, mille sõltuvused pole STATUS.md-s `valmis`.
4. **Ära puuduta teise rolli faile.** Kui leiad seal vea, kirjuta STATUS.md logisse (omanik + kirjeldus) ja jätka oma tööga.
5. **Iga vaheetapi lõpus on rohelised** `pnpm lint`, `pnpm typecheck` ja `pnpm test` (vähemalt sinu paketis). Ära keela teste ega lintereeglit, et rohelist saada.
6. **Ühikud ja koordinaadid:** meetrid, m², kraadid; API-s GeoJSON WGS84 `[lon, lat]`; arvutused EPSG:3301; asimuut 0° = põhi, päripäeva. UI ümardab, API mitte.
7. **Mõisted ainult sõnastikust** (`roof-measurements.md` §1). Uus mõiste → lisa esmalt sinna (ettepanekuna Leadile).
8. **Saladused ainult `.env`-is** (pole gitis). Uus muutuja → lisa `.env.example`-sse kommentaariga.
9. **Keel:** kood, identifikaatorid ja commit'id inglise keeles; dokumentatsioon ja UI-tekstid eesti keeles (UI-tekstid i18n-failides).
10. **Kui pole kindel**, ära oleta vaikselt. Vali plaanis märgitud vaikeväärtus, kirjuta oletus PR-i kirjeldusse ja STATUS.md logisse.

## Töövoog (iga vaheetapp)

1. Ava [STATUS.md](docs/agents/STATUS.md). Vali **oma rolli** esimene `vaba` vaheetapp, mille kõik sõltuvused on `valmis`.
2. Märgi see `töös`, lisa veergu „Omanik“ oma rolli või sessiooni nimi ja haru nimi. **Commit'i see muudatus kohe**, et teised näeksid lukku.
3. Loo haru (eraldi git worktree's): `fe/FE-6.2-roof-map`, `be/BE-3.2-address-search`, `geo/BE-5.3-edge-classification`, `contract/v0.2.0-…`, `int/INT-3.1-e2e`.
4. Tee töö raja faili vaheetapi kirjelduse („Tee“) järgi. Täida kõik „Valmis kui“ punktid.
5. Kontrollid rohelised → commit (`feat(web): FE-6.2 roof map overlay`) → PR. PR-i kirjeldus: vaheetapi ID, „Valmis kui“ linnukesed, oletused.
6. Uuenda STATUS.md: olek `ülevaatusel` (või `valmis`, kui merge'id ise) ja **üleandmismärge** logi lõppu:
   ```
   2026-11-24 · FE-6.2 · FE-admin · valmis
   Tehtud: RoofMap koos tahkude, servade ja takistustega, legend, hover.
   Jäi: värvid vajavad disaini ülevaatust.
   Järgmisele: valiku olek on features/admin/state/selection.ts, FE-6.3 peab seda kasutama.
   ```

## Lepingu muutmise protsess

1. Kirjuta ettepanek [contract-changes.md](docs/agents/contract-changes.md) (mall failis): mis, miks, kas lisav või murdev, mõju teisele rajale.
2. Kuni otsuseni **ära blokeeru**: FE kasutab mocki praegust kuju, BE tagastab praegust kuju. Vajadusel märgi kood `TODO(contract-CC-<n>)`.
3. Lead:
   - **lisav** (uus valikuline väli, uus endpoint, uus enum-väärtus ainult väljundis): rakendab, tõstab minor-versiooni, käivitab `contract:gen`, uuendab fixture'id ja mockid samas PR-is, märgib ettepaneku `rakendatud`.
   - **murdev** (eemaldamine, ümbernimetamine, tüübi muutus, kohustuslikuks tegemine, uus enum-väärtus sisendis): vajab logis mõlema raja nõusolekut. Pärast M2a/M2b-d ainult erandkorras.
4. Pärast lepingu muutumist: `git pull` → `pnpm install` → `pnpm contract:gen` → paranda oma pool. Lead käivitab lepingu PR-is ka `pnpm contracts:vendor` (veebi npm-koopia), muidu näeb majutatud veebirakendus vana lepingut.

## Käsud

> Faas 0 lõi käsud, millel pole märget. Märkega „(luuakse X)“ käsk tuleb vaheetapis X. Kui käsk puudub, vaata STATUS.md-st, kas see vaheetapp on valmis.
> **pnpm peab olema PATH-is** (`npm i -g pnpm@9.15.0` või `corepack enable`), muidu Turborepo ei käivitu. Node ≥ 22.

| Käsk | Mida teeb |
|---|---|
| `pnpm install` | sõltuvused |
| `pnpm dev:web:mock` | frontend MSW mockidega, backendit pole vaja · http://localhost:3000 · näidisleht `/dev/ui` · stsenaarium `?mock=<nimi>` |
| `pnpm dev:web` | frontend päris API vastu (`API_URL`) |
| `pnpm dev:api` | backend · http://localhost:4000 · Swagger `/docs` |
| `pnpm dev:worker` | taustatööde worker (või `WORKER_INLINE=true`) (luuakse BE-4.2) |
| `pnpm db:up` / `db:down` | Postgres 16 dockeris (`docker-compose.yml`) |
| `pnpm db:migrate` / `db:seed` | migratsioonid, seed (luuakse BE-2.1 / BE-2.2) |
| `pnpm contract:lint` / `contract:gen` / `contract:test` / `contract:mock` | lepingu lint, tüüpide genereerimine, fixture'ite ja mockide valideerimine, Prism mock :4010 (127.0.0.1) |
| `pnpm fixtures:build` / `fixtures:check` | genereeri `packages/contracts/fixtures/**` uuesti `@roofit/roof-geometry`-ga (`tools/fixtures`, Lead) / kontrolli, et fixture'id ja roof-geometry klapivad (CI teeb mõlemat) |
| `pnpm contracts:vendor` / `contracts:vendor:check` | ehita `@roofit/contracts` ja kopeeri see veebi npm-koopiasse `apps/web/vendor/roofit-contracts` (majutatud veeb paigaldab sealt) / kontrolli, et koopia klapib ja selles pole mock-parooli (CI) |
| `pnpm lint` / `typecheck` / `test` | kõik paketid (Turborepo) |
| `pnpm --filter @roofit/<pakett> test` | üks pakett (`web`, `api`, `contracts`, `roof-geometry`) |
| `pnpm --filter @roofit/web e2e:mock` | Playwright mockide vastu (esimesel korral `pnpm --filter @roofit/web exec playwright install chromium`) |
| `pnpm stack:up` / `stack:down` | kogu lahendus dockeris (luuakse INT-1.1) |
| `pnpm e2e` | täislahenduse E2E (luuakse INT-3.1) |

## Agendi käivitusprompt (kopeeri uude sessiooni)

Asenda `<ROLL>` (Lead, BE-uurija, BE-API, BE-geomeetria, FE-alus, FE-klient, FE-admin, Integraator):

```
Oled roofit.solar projekti <ROLL>-agent. Loe AGENTS.md, seejärel oma raja fail
(vt AGENTS.md tabel) ja docs/agents/STATUS.md. Vali STATUS.md-st oma rolli esimene
vaba vaheetapp, mille sõltuvused on valmis, märgi see töös ja commit'i. Tee see vaheetapp
lõpuni raja faili "Valmis kui" punktide järgi. Muuda ainult oma rolli faile. Lõpus jooksuta
lint, typecheck ja test, tee PR ning kirjuta STATUS.md logisse üleandmismärge.
Kui vaheetapp on valmis ja sama rolli järgmine on vaba, küsi enne jätkamist.
```
