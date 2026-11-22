# Üleandmine järgmisele frontendi sessioonile

> 2026-11-22 seis on [HANDOFF.md](../../HANDOFF.md). See fail on 2026-11-21 ega kirjelda jooksvat House X lehte ega fotodega 3D-vaadet.


**Kuupäev:** 2026-11-21 · **Roll:** FE-meeskond = **Lead** (leping, fixture'id, juurkonfiguratsioon) + **FE-alus / FE-klient / FE-admin** · **Haru:** `frontend`

Backendi teeb eraldi meeskond (haru `claude/loving-einstein-kpzo3e`, vt [apps/api/HANDOFF.md](../api/HANDOFF.md)). Meie ei muuda `apps/api/**` ega `packages/roof-geometry/**`.

Loe enne alustamist: [AGENTS.md](../../AGENTS.md), [docs/agents/frontend.md](../../docs/agents/frontend.md) (lõpus **häkatoni plaan**), [docs/agents/STATUS.md](../../docs/agents/STATUS.md) (logi lõpp), [docs/design/README.md](../../docs/design/README.md) (stiil), Leadi rolli jaoks [docs/agents/foundation.md](../../docs/agents/foundation.md) ja [docs/agents/contract-changes.md](../../docs/agents/contract-changes.md).

---

## 1. Kus me oleme

| Osa | Olek |
|---|---|
| Faas 0 (0.1–0.6) → **M0** | valmis, `main`-is |
| Leping | **v0.2.0** (CC-1: `Facet.vertexHeightsM` 3D jaoks). CC-2 rakendatud: fixture'id tulevad `@roofit/roof-geometry`-st (`tools/fixtures`) |
| FE-0 karkass (kujundus, komponendid, API klient, mock-režiim, i18n, testid) | valmis, `main`-is |
| FE-1 – FE-4 kliendi voog (avaleht → aadress → hoone kaardil → kontakt → staatus) | valmis, `main`-is (PR-id #16–#19). Töötab nii mockidega kui **päris API vastu** (kontrollitud brauseris) |
| FE-6.1–6.3 admin-detail + **3D-vaade** | valmis, `main`-is (PR #21) |
| FE-7.1–7.2 paigutus („Arvuta uuesti“, tabel) | `ülevaatusel` (Alex33196), vt STATUS.md logi. Admin-kaustad on nüüd jälle vabad |
| FE-5 sisselogimine + päringute nimekiri | **vahele jäetud kasutaja otsusel** (`TODO(FE-5)`; mock auto-login is local-dev only) |
| FE-8.2 prinditav aruanne | vaba, sõltub FE-7.2-st (häkatoni 3. päev, kui aega jääb) |
| FE-8.1/8.3/8.4, FE-9 | pärast häkatoni (vt frontend.md) |
| Backend | BE-0…BE-5 valmis, BE-1–BE-4 valmis (kliendi voog päris API-ga). **Admin-API (BE-7) ja päris LOD2 mõõtmine (BE-6.1) puuduvad** — admin-vaade töötab praegu ainult mockidega |

**Demo lugu:** `pnpm dev:web:mock` → `/` → „Pilliroo tn 11“ → hoone kaardil → kontakt → staatus (kokkuvõte). Admin: `/admin/paringud/435acb8b-8214-424d-a053-dd3ddaf5fb43` (Pilliroo fixture: kaart, 3D, mõõtmistabelid). Brauseris loodud päring kaob mocki täisvärskendusel — demol kasuta fixture'it.

## 2. Järgmised sammud (soovitatud järjekord)

FE-7 teeb teine arendaja, PR #21 on avatud. Järgmine sessioon võtab **Leadi ülesanded ja testid**, mis FE-7 faile ei puuduta:

1. **Leadi parandused** (vt §6): `addresses.json` täpsed koordinaadid (`tools/fixtures`), mocki pood sessionStorage'i (`packages/contracts/src/mocks/store.ts`), CC-3 (lepingusse 400/422 `login` ja `listRoofRequests` jaoks), värske klooni build (`pnpm dev:web:mock` ilma eelneva buildita). Iga parandus eraldi commit'ina; leping → minor-versioon + `contract:gen` + fixture'id + `contract-changes.md`.
2. **Playwrighti läbimäng** (häkatoni ainus E2E): kliendi voog `/` → Pilliroo tn 11 → hoone → kontakt → staatus → kokkuvõte, `apps/web/e2e-mock/`.
3. Kui FE-7 on valmis ja aega jääb: **FE-8.2** prinditav aruanne. **FE-5**, kui backend teeb BE-7 (admin päris API-ga).

Ära muuda `src/features/admin/**`-i ega `src/app/admin/**`-i, kuni FE-7 on `töös` (konfliktid teise arendajaga).

## 3. Oluline kood

**Frontend (`apps/web`)**
- `src/lib/api.ts` — `api` (= `createApiClient('/api')`), `unwrap(promise)` → andmed või `ApiError` (`status`, `code`, `fieldErrors`, `retryAfterS`). `src/lib/query.tsx` — retry ainult 5xx/võrk, 401 admin-lehel → `/admin/login?next=`.
- Andmed **ainult** TanStack Query hookidega `features/<x>/api/*.ts`: `useQuery({ queryKey, queryFn: () => unwrap(api.GET('/v1/...', { params })) })`. Serverikomponendid andmeid ei päri (MSW püüab ainult brauseris).
- `src/components/ui/*` — Button, Input, Select, Checkbox, Card, Badge, Table, Tabs (segmented/underline), Dialog, Toast, Spinner, EmptyState, ErrorState. Näidisleht `/dev/ui`.
- `src/lib/format.ts` — `formatArea` (92,4 m²), `formatLength`, `formatAngle`, `formatKwp`, `formatKwh`. Eesti CLDR: tuhandeid grupeeritakse alates 5 kohast (1234, 12 345).
- Tekstid `messages/et/{common,customer,admin}.json` (tüübitud võtmed, `src/global.d.ts`). Ilmakaared, servatüübid, olekud, hoiatused: `common.*`.
- Kliendi voog: `src/app/(public)/**`, `src/features/customer/**` (`flow-store.ts`, `useRequireAddress`, `BuildingMap` MapLibre + Maa-ameti ortofoto).
- Admin: `src/app/admin/**`, `src/features/admin/**` (`RequestDetail`, `RoofMap`, `Roof3D` three.js, `MeasurementTables`, `plan-geometry.ts`, `MockSession`).
- Mock-režiim: `src/lib/mock/` (MSW käivitub enne rakendust; stsenaarium `?mock=<nimi>` → küpsis `mock_scenario`; mock-riba paremal all). `next.config.ts`-is serveribuildi alias `msw/browser: false`.

**Leping ja mockid (`packages/contracts`, Lead)**
- `openapi.yaml` → `pnpm contract:gen` → `src/generated/` (ära muuda käsitsi). Ekspordid: kõik skeemid nimega (`RoofRequestDetail` …), `createApiClient`, `openapiDocument`.
- `@roofit/contracts/mocks` — MSW handlerid kõigile 14 operatsioonile (test kontrollib), stsenaariumid `happy | needs_manual | failed | slow | empty | errors`, olekumasin queued 2 s → measuring 6 s → lõplik, mock staff login only in local mock handlers (credentials are not listed here), `mockControl.reset()/advance(ms)` testidele.
- Fixture'id `packages/contracts/fixtures/**` genereerib **`tools/fixtures`** (`pnpm fixtures:build`) roof-geometry `measureRoof`/`layoutPanels`-iga. `pnpm fixtures:check` peab olema roheline. Ära muuda fixture'eid käsitsi.

## 4. Keskkond (Windows, see arvuti)

```powershell
npm i -g pnpm@9.15.0                      # pnpm peab olema PATH-is, muidu turbo ei käivitu
pnpm install                              # pärast iga pull'i
pnpm turbo run build --filter=@roofit/web^...   # värskes kloonis enne dev-serverit (contracts/roof-geometry dist)
pnpm dev:web:mock                         # http://localhost:3000, /dev/ui
pnpm --filter @roofit/web exec playwright install chromium   # esimesel korral, e2e:mock jaoks
```

- Dockerit selles arvutis pole → `pnpm db:up` ei tööta. Päris API vastu töötamiseks vt [apps/api/HANDOFF.md](../api/HANDOFF.md) §2b (vajab Postgresit).
- **GitHub:** `gh` CLI-d pole. PR-id tehakse rakenduse brauseri paanis (kasutaja on GitHubi sisse logitud kontoga `mattiasviidebaum-cpu`). Git kasutab sama kontot (remote URL-is `mattiasviidebaum-cpu@`); Windowsi salvestatud konto `tarktunnbusiness-del` repole ligi ei pääse.
- Brauseri paan peab olema **nähtav**, muidu GitHubi „Create pull request“ klõps ei pruugi registreeruda. Väljade täitmiseks: klõpsa väli, kontrolli `document.activeElement`, siis `ctrl+a` + kirjuta.
- Eelvaate seadistused: `.claude/launch.json` (`web-mock`, `web`, `api`).

## 5. Töövõtted ja lõksud

- **Üks haru `frontend`** kogu FE ja Leadi töö jaoks (reegli 3 erand, kasutaja otsus). Teine arendaja (Alex33196) töötab samas harus teises arvutis → **alati enne tööd `git fetch` + `git merge --ff-only origin/frontend`** (või merge), pärast tööd push.
- `main`-i merge'imisel tuleb peaaegu alati **STATUS.md logi konflikt**: säilita mõlemad pooled (main-i kirjed enne, meie omad pärast), kontrolli, et ükski kirje pole topelt ja tabeliread on alles. `pnpm-lock.yaml` konflikt → `git checkout --theirs pnpm-lock.yaml && pnpm install`.
- **PowerShell + `node -e`:** `$1` regexi asenduses kaob (PowerShell interpoleerib) — nii läksid kord FE-0 read STATUS.md-s katki. Kirjuta skript faili (scratchpadi `.cjs`) ja käivita `node fail.cjs`. PowerShell 5.1 `Get-Content` loeb UTF-8 faile valesti (täpitähed lähevad katki) — loe/kirjuta Node'iga.
- Reavahetused on LF (`.gitattributes`); Prettier ei vorminda `*.md`, `openapi.yaml`, fixture'eid, `spikes/`, `apps/api/test-data/`.
- Iga vaheetapp: lukusta STATUS.md (`töös` + commit) → töö → `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check` (+ `fixtures:check`, kui fixture'id muutusid) → STATUS `ülevaatusel` + logikirje → push → PR (`.github/pull_request_template.md`). Pärast merge'i rida `valmis`.
- Kood ja commit'id inglise keeles, dokumentatsioon ja UI-tekstid eesti keeles. Commit'i lõppu `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `openapi-fetch` jätab `fetch`-i meelde kliendi loomisel → `createClient` annab `fetch: (r) => globalThis.fetch(r)` (muidu MSW node ei püüa testides).
- Kontrast: `accent` (#EE7623) taustal must tekst; väike oranž tekst `accent-strong`. Axe-test kontrollib.

## 6. Avatud küsimused ja ettepanekud

| | Kellele | Mis |
|---|---|---|
| FE-6/FE-7 PR | meie | PR #21 avatud; FE-7 commit'id lähevad samasse PR-i. Merge'ib kasutaja / UPPS1 |
| `addresses.json` koordinaadid | Lead (meie) | ümardatud 3 kohani (~100 m) → aadressipunkt pole üheski hoones, UI valib naaberhoone (63 m² vs 80 m²). Anna täpsed koordinaadid (`tools/fixtures/src/build.ts`), siis `pnpm fixtures:build` |
| Mocki pood | Lead (meie) | MSW pood on brauseri mälus → loodud päring kaob täisvärskendusel. Ettepanek: hoida sessionStorage'is |
| CC-3 | Lead (meie) | backend: `login` ja `listRoofRequests` vajavad lepingus 400/422 vastust |
| Värske klooni build | Lead / FE-alus | `pnpm dev:web:mock` annab „Can't resolve '@roofit/contracts'“, kuni pakette pole ehitatud. Lahendus: `predev` skript või turbo `dev` sõltuvus `^build` |
| FE-5 vs BE-7 | kasutaja / backend | admin päris API vastu vajab BE-7 (auth + admin endpointid) ja FE-5-t |
| Rõhuvärv | Roofit | #EE7623 on võetud Roofiti lehelt silma järgi; muuta ainult `globals.css`-is |
| Toodete andmed | Roofit | NuClick mõõdud/võimsus on fixture'is „ajutine“ (`TODO(product-data)`) |
| Playwright CI-s | FE-alus | vajab brauseri installi CI-s (FE-9.3) |

## 7. Järgmise sessiooni käivitusprompt

```
Oled roofit.solar projekti frontendi agent (FE-meeskond, kes on ka Lead). Tee ainult frontendi ja
Leadi tööd, backendi (apps/api, packages/roof-geometry) ära muuda. Loe AGENTS.md, apps/web/HANDOFF.md,
docs/agents/frontend.md (häkatoni plaan lõpus) ja docs/agents/STATUS.md (logi lõpp).
Töötad harus `frontend` (teine arendaja töötab samas harus FE-7 kallal — ära puuduta admin-kaustu):
alusta `git fetch origin && git merge --ff-only origin/frontend`, enne iga push'i merge uuesti.
Tee HANDOFF §2 järgi: Leadi parandused (addresses.json koordinaadid, mocki pood sessionStorage'i,
CC-3, värske klooni build) ja Playwrighti läbimäng kliendi voole. Iga töö lõpus: lint, typecheck,
test, format:check (+ fixtures:check), STATUS.md logikirje, push. Küsi enne järgmise töö alustamist.
```
