# Üleandmine järgmisele frontendi/Leadi sessioonile

**Kuupäev:** 2026-11-21 (õhtu) · **Roll:** FE-meeskond = **Lead** (leping, fixture'id, juurkonfiguratsioon) + **FE-alus / FE-klient / FE-admin** · **Haru:** `frontend`

Backendi teeb eraldi meeskond (vt [apps/api/HANDOFF.md](../api/HANDOFF.md)). Erand: kasutaja lasi selles sessioonis teha ka **BE-5.9** (roof-geometry) ja **BE-0.5** (lidari uuring) ning muuta `apps/api/test/unit/contract.test.ts` operatsioonide arvu.

Loe enne alustamist: [AGENTS.md](../../AGENTS.md), [docs/agents/frontend.md](../../docs/agents/frontend.md) (lõpus **häkatoni plaan**), [docs/agents/STATUS.md](../../docs/agents/STATUS.md) (logi lõpp), [docs/design/README.md](../../docs/design/README.md) (stiil), Leadi rolli jaoks [docs/agents/foundation.md](../../docs/agents/foundation.md) ja [docs/agents/contract-changes.md](../../docs/agents/contract-changes.md).

---

## 1. Kus me oleme (2026-11-21 õhtu)

**Põhitöö: [ADR 0003](../../docs/decisions/0003-roof-completion.md) — katuse täiendamine** (kasutaja kinnitas, MVP osa). LOD2 lõikab katuse hoone põhjajoone järgi, mistõttu puuduvad räästad, sisselõigete kohal olev katus ja varikatused. Pilliroo tn 11 loodekaldest puudub 6,9 m². Kaks teed ühise tuumaga:
- **D:** töötaja parandab katust admin-vaates;
- **C:** lidari tõendid täiendavad katust automaatselt.
Kõik vaheetapid on STATUS.md jaotises „Katuse täiendamine (ADR 0003)“.

| Vaheetapp | Olek | Kus |
|---|---|---|
| ADR 0003 kinnitus, mvp-plan, STATUS read | valmis | `frontend` (GitHubis) |
| **CC-4 (meie numbriga) → peab saama numbri CC-6 / v0.5.0** | tehtud, aga **numbrikonflikt main-iga** (vt §2 samm 1) | `frontend` (GitHubis, commit fadc0d1) |
| **BE-5.9** `applyCorrections`, `measurementToRoofModel` | valmis, testid rohelised (212), **merge'imata** | haru `geo/BE-5.9-corrections` (cc4bab5, GitHubis) |
| **BE-0.5** lidari juurdepääs | **valmis ja `frontend`-is** (teine sessioon, PR #35). Selle sessiooni agent tegi sama töö paralleelselt, lisaleidudega | merge'itud: e66cce1. Paralleelne tulemus: haru `be/BE-0.5-lidar-access-agent` (090ccd1, GitHubis, merge'imata) |
| **FE-10.1** parandusrežiim | valmis, web testid rohelised (92), **merge'imata** | haru `fe/FE-10.1-correction-mode` (22a0442, GitHubis) |
| BE-9.1, FE-10.2, BE-5.10, CC-7, BE-9.2–9.3, FE-10.3, INT-7 | vabad | vt ADR 0003 |

**Kasutaja otsused (ADR 0003):**
- parandus ja lidar on MVP-s;
- räästal pole vaikimisi väärtust, räästad tulevad andmetest (fotodelt arvutamine hiljem);
- lidari automaatne parandus muudab ka kliendile näidatavat pindala;
- Pilliroo võrdlusväärtus on AutoCAD-i 193 m² koos räästastega.

**Pilliroo on lidariga lahendatud.** Kaks sõltumatut BE-0.5 analüüsi (2024. aasta madallend, 10,5–12,5 punkti/m²) annavad sama põhitulemuse. Allpool on paralleelse agendi numbrid:
- **Sisselõige on päris katus.** Sisselõike kohal on 61 katusetasandi punkti klassis 6 ning tihedus on sama mis mujal tahul. `fillNotches` loodekaldele oleks `confidence: high`.
- **LOD2 kontuur on juba katuse serv.** Räästa ja otsaserva taha ulatub katust ainult 0–0,15 m. Fotodel nähtav ~0,5 m räästas on mõõdetud seinast. **Pillirool räästast juurde lisada ei tohi.**
- **Ebasümmeetria on päris.** Lidari järgi on loodekalde räästas 5,37 m ja kagukalde räästas 5,93 m kõrgusel, hari 8,20 m ja kalded 22,8–22,9°. Need kattuvad LOD2-ga, seega kahtlus „LOD2 loodekalle on liiga suur“ ei pidanud paika.
- **Kokku:** LOD2 + täidetud sisselõige = **195,5 m²** (lidar ±4 m²) ja AutoCAD-i joonis on **193 m²** ehk −1,3%. See klapib.
- **Leitud lisaks:** ~60 m² lamekatust 3,8–4,1 m kõrgusel on põhjajoonest väljas ja LOD2-st puudu. Loodepoolne riba on 1,0–1,2 m laiem ja kirdepoolne lame katus jätkub ~6 × 7–8 m alal. Ükski praegune operatsioon seda ei kata.
- **Maja on alles 2024. aasta punktipilves.** 2017–2022 pilvedes maja pole, 2023 august näitab ainult vundamenti. Seega peab kontrollima, kas hoone on pilves olemas.

**Varasem seis:** FE-0…FE-7 on valmis ja main-is. Backend: BE-6.x/7.x on main-is (päris LOD2, admin API). Main-is on ka teise sessiooni CC-4 (`roofView` kliendi 3D, v0.3.0) ja CC-5 (katuse eelvaade hoone sammus, v0.4.0).

**Demo:** `pnpm dev:web:mock` → admin `/admin/paringud/435acb8b-8214-424d-a053-dd3ddaf5fb43` (Pilliroo). Mockis annab `correctMeasurement` operatsiooniga `fillNotches` tahule `F1` (loodekalle mock-fixture'is) täpselt 245,2 m². Päris API-s on loodekalle F3.

## 2. Järgmised sammud (järjekorras)

1. **Merge `origin/main` → `frontend` ja lepingu ümbernummerdamine.** Main-is on CC-4 = `roofView` (v0.3.0) ja CC-5 = katuse eelvaade (v0.4.0). Meie paranduse leping (`correctMeasurement`, `listMeasurements`, `RoofMeasurement.correction`) saab numbri **CC-6, v0.5.0**. ADR 0003 plaanitud lidari muudatus muutub **CC-7, v0.6.0**. Konfliktid (proovitud, siis katkestatud):
   - `openapi.yaml` (ainult `info.version` → **0.5.0**);
   - `contracts/package.json` → **0.5.0**;
   - `src/generated/*` → lahenda ühe poolega ja käivita `pnpm contract:gen`;
   - `apps/api/test/unit/contract.test.ts` → **`toBe(18)`** (14 + 2 CC-5 + 2 CC-6);
   - `contract-changes.md`: säilita main-i CC-5 ja CC-4, meie kirje pealkirjaks „CC-6“, olek „rakendatud v0.5.0“, ajaloos rida 0.5.0;
   - STATUS.md logi: säilita mõlemad pooled.
   Seejärel nimeta ümber kõik viited `CC-4` → `CC-6` ja (ADR-i lidari osas) `CC-5` → `CC-7`, `v0.3.0` → `v0.5.0`, `v0.4.0` → `v0.6.0`. Kohad: ADR 0003, STATUS.md jaotis ja logi, kommentaarid failides `packages/contracts/src/mocks/{corrections,store,data}.ts`, `openapi.yaml` (`CC-4, ADR 0003`), `tools/fixtures/src/build.ts` ja `corrections.ts`, `docs/agents/foundation.md`. **Ära nimeta ümber main-i CC-4/CC-5 kirjeid.** Kontrolli, et main-i `handlers.ts` (CC-5 handlerid) ja meie handlerid on mõlemad alles (mocki test kontrollib, et iga operatsioon on kaetud).
2. **Merge `geo/BE-5.9-corrections`** (põhineb e8f1922 peal, muudab ainult `packages/roof-geometry/**`). Seejärel asenda ajutine `tools/fixtures/src/corrections.ts` (`TODO(BE-5.9)`) kutsega `applyCorrections(model, [{ type: 'fillNotches', facetId }])` ja kustuta ajutine fail. `pnpm fixtures:build` ei tohiks `pilliroo-11-corrected`-i muuta (agent kontrollis: kattub kolme komakohani). STATUS: BE-5.9 → valmis.
3. **FE-10.1 merge** (`fe/FE-10.1-correction-mode`, 22a0442). **Konflikt:** main-is on `Roof3D.tsx` ja `plan-geometry.ts` (+ test) kolinud kausta `src/components/roof/` (kontrollitud origin/main-ist; varasem märge „features/roof“ oli vale). FE-10.1 muutis neid failis `features/admin/`: `Roof3D`-l on uued valikulised propsid `ghost` ja `highlightFacetIds`, `plan-geometry`-l pöördprojektsioon ja haakumise abifunktsioonid. Vii need muudatused uude asukohta ja paranda importid (`CorrectionMode`, `PlanEditor`). Sisenemiskoht: vaheleht „Mõõdud“, nupp „Paranda katust“. FE-10.2 haakekoht: `postCorrection` failis `features/admin/api/correction.ts`, nupp on märgitud `TODO(FE-10.2)`. Teadaolev erinevus: mock arvestab `moveVertex.vertexIndex`-i baaspolügooni järgi, FE aga eelvaate polügooni järgi, nii et pärast `fillNotches`-i samal tahul võib mock liigutada vale tippu (BE-5.9 kasutab praegust rõngast, ehk sama mis FE). Paranda mock (`src/mocks/corrections.ts`, moveVertex: kasuta `w.ring`).
   **Merge'i risk (FE-10.1):** `git merge` ei leia faile üles, vaid annab modify/delete konflikti (main kustutas `features/admin/components/Roof3D.tsx`, `features/admin/plan-geometry.ts` ja selle testi, FE-10.1 muutis neid). Ära vali kummagi poole faili tervikuna. Tee nii: võta main-i versioon kausta `src/components/roof/`, kanda FE-10.1 diff (`git diff e8f1922 22a0442 -- apps/web/src/features/admin/components/Roof3D.tsx apps/web/src/features/admin/plan-geometry.ts apps/web/src/features/admin/plan-geometry.test.ts`) käsitsi sinna, seejärel `git rm` vanad asukohad. Kontrolli `grep -rn "features/admin/plan-geometry\|features/admin/components/Roof3D" apps/web/src`, et ükski import (`CorrectionMode`, `PlanEditor`, `RoofMap` jt) ei viitaks vanale teele, ning käivita web testid (oodatud 92 + main-i omad).
4. **BE-0.5 kokkuviimine.** BE-0.5 on juba `frontend`-is (PR #35, e66cce1): ADR 0003 lõik „BE-0.5 lidari tulemus“, `spikes/roof-data/lidar_pilliroo_analysis.py` ja `lidar_crop_pilliroo.py`, `apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz`. Selle sessiooni paralleelne tulemus on harus `be/BE-0.5-lidar-access-agent` (090ccd1). **Ära merge'i seda tervikuna**, sest see muudaks samu faile teisiti. Vii `frontend`-i üle ainult lisaleiud:
   - **Nihe:** mõõdetud (−0,1; −0,1) m, ehk mudel ja lidar klapivad. EHR-i registreeritud põhjajoon on ~1 m nihkes, mitte mudel. Joondusotsing (±1,5 m) jääb BE-5.10-sse.
   - **~60 m² lamekatust 3,8–4,1 m kõrgusel on põhjajoonest väljas ja LOD2-st puudu.** Loodepoolne riba on 1,0–1,2 m laiem, kirdepoolne lame katus jätkub ~6 × 7–8 m alal. See on uus avatud küsimus: kas töötaja teeb `replaceFacet` või tuleb uus ettepaneku liik (BE-5.10 / CC-7)?
   - **Maja on olemas ainult 2024. aasta pilves** (2017–2022 pole, 2023 august = vundament). BE-9.2 ja BE-5.10 peavad kontrollima, kas hoone on pilves, ning andma muidu „andmed ebapiisavad“, mitte `LIDAR_MISMATCH`.
   - **Ruudu valik:** uusim aasta, madallend enne tavalendu, metsalend viimasena. Kehtivad lehed on 377650–634632. `andmetyyp` nimekirja ei filtreeri. Allalaadimine toetab Range'i ja ETag-i; faile töödeldakse vahel uuesti, seega peab vahemälu kontrollima ETag-i.
   - **laz-perf:** LAS 1.4 punktivorming 8 (46-baidised kirjed), ~0,7 M punkti/s. Madallennu ruut võtab 24–44 s ja 240–400 MB, seega peab dekodeerimine käima `worker_threads`-is. Iga ruut dekodeeritakse üks kord kõigi ootel hoonete jaoks. Python laspy on varuvariant.
   - **Lahknevus otsaserva üleulatuses:** e66cce1 leidis edelapoolse otsaserva taga ~0,6 m (p90 0,49 m), 090ccd1 ≤ 0,15 m kõigi servade taga. BE-5.10 peab selle päris algoritmiga üle mõõtma. Tasandil olevaid punkte, mis on tasandi tolerantsi piiril (±0,15 m), tuleb vaadata hoolikalt.
   - Prototüüp `spikes/roof-data/lidar_evidence.py` (joondus, tasand, sisselõige, punktid servade taga) ja selle väljund `results/pilliroo-11-lidar-evidence.json` on BE-5.10 jaoks kasulikud. Vii need üle uute failidena.
   Pärast seda **uuenda ADR 0003**:
   - Kontekst p. 1: räästas sõltub hoonest. Pillirool on LOD2 kontuur katuse serv (~0 m), Võrul 0,2–0,4 m, Sagadis kuni ~1 m.
   - BE-5.10 „Valmis kui“: Pilliroo räästa hinnang on 0–0,6 m, mitte 0,3–0,7 m. Lisa „andmed ebapiisavad“ kontroll.
   - INT-7.1: Pillirool ei tohi lisada räästast 0,5 / 0,3 m, sest see viib üle joonise.
   - Lahknevuse jaotis: lahendatud (195,5 vs 193 m², −1,3%).
   - Lisa avatud küsimus puuduvate lamekatuste kohta.
5. **Varem merge'imata harude kontroll:** agendid töötavad eelmises sessioonis ja commit'ivad harudesse `be/BE-0.5-lidar-access` ja `fe/FE-10.1-correction-mode`.
   - Kontrolli `git log --oneline e8f1922..be/BE-0.5-lidar-access` (ja FE). Kui commit'e pole, pole agent veel lõpetanud.
   - Kui oled samas arvutis, saad oodata või töö worktree'st `.claude/worktrees/agent-*` üle võtta. Teises arvutis neid harusid pole (neid pole push'itud).
   - Kui harud on valmis: vaata diff üle, merge `frontend`-i, käivita kontrollid ja märgi STATUS.md-s valmis.
   - **BE-0.5 aruandest kanna Pilliroo tulemused** (punktitihedus, nihe, kas sisselõike kohal on punkte, räästa laius, kalle ja räästaste kõrgused) ADR 0003 jaotisse „Pilliroo tn 11 lahknevus“.
6. **Kontrollid ja push:** `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check && pnpm fixtures:check`. Backendi testid vajavad Postgresit, mida selles arvutis pole, seega kontrollib neid CI. Seejärel STATUS.md logikirje ja push. Main-i jaoks PR (`frontend` → `main`) brauseri paanist.
7. Edasi: **BE-9.1** (paranduse endpoint, backendi meeskond või kasutaja loal meie), **FE-10.2** (salvestamine, võrdlus, ajalugu; FE-10.1 jätab `TODO(FE-10.2)` kohad), **BE-5.10 / CC-7** (lidari ettepanekud).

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
- `@roofit/contracts/mocks` — MSW handlerid kõigile operatsioonidele (pärast main-i merge'i 18; test kontrollib). Paranduste mock: `src/mocks/corrections.ts` (ligikaudne), täpne vastus `exactCorrections` (`data.ts`, fixture `pilliroo-11-corrected`). Versioonid on mälus (`store.ts`: `addVersion`, `versions`, `referenceLayout`), stsenaariumid `happy | needs_manual | failed | slow | empty | errors`, olekumasin queued 2 s → measuring 6 s → lõplik, mock-login `admin@roofit.test` / `password123`, `mockControl.reset()/advance(ms)` testidele.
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
- **Worktree'd:** agentide worktree'd on `.claude/worktrees/` all (gitis jälgimata). Ära tee juurkaustas `git add -A`, lisa failid nimepidi.
- **Aegunud `apps/web/.next/types`** võib pärast failide liigutamist typecheck'i murda (`src/app/page.js` puudub) → kustuta see kaust.
- Pärast pull'i, kui backendi typecheck ütleb, et `pg-boss` või `@fastify/cookie` puudub, käivita `pnpm install --frozen-lockfile` (see genereerib ka Prisma kliendi).
- `openapi-fetch` jätab `fetch`-i meelde kliendi loomisel → `createClient` annab `fetch: (r) => globalThis.fetch(r)` (muidu MSW node ei püüa testides).
- Kontrast: `accent` (#EE7623) taustal must tekst; väike oranž tekst `accent-strong`. Axe-test kontrollib.

## 6. Avatud küsimused ja ettepanekud

| | Kellele | Mis |
|---|---|---|
| Lepingu numbrikonflikt | Lead (meie) | §2 samm 1: meie CC-4 → CC-6 / v0.5.0 |
| Pilliroo 193 vs 188,6 m² | lahendatud (BE-0.5) | sisselõige on katus, räästast juurde ei tule: 195,5 vs 193 m² (−1,3%). ADR 0003 tuleb uuendada (§2 samm 4) |
| Puuduvad katuseosad põhjajoonest väljas | Lead + BE-geomeetria | Pillirool ~60 m² lamekatust; `replaceFacet` töötajale või uus lidari ettepaneku liik |
| `MANUALLY_CORRECTED` hoiatus | otsustatud | ei lisata (murraks roof-geometry `Record<WarningCode>`); signaal on `measurement.correction` |
| BE-9.1 | backend | kasuta `measurementToRoofModel` → `applyCorrections` → `measureRoof`; `CorrectionInputError` → 422 `VALIDATION_FAILED` (`field`), `CorrectionGeometryError` → 422 `GEOMETRY_INVALID` (`field`, `facetId`) |
| BE-5.9 piirangud | teadmiseks | `moveVertex.vertexIndex` = tahu praeguse rõnga indeks (pärast `fillNotches`/`overhang` samal tahul võib nihkuda); `overhang` liigutab ainult täielikult räästa/otsaserva lõike |
| Varasemad Leadi parandused | Lead | `addresses.json` koordinaadid, mocki pood sessionStorage'i, CC-3, värske klooni build (vt git ajalugu, eelmine HANDOFF) |
| Toodete andmed | Roofit | NuClick mõõdud on „ajutine“ (`TODO(product-data)`) |

## 7. Järgmise sessiooni käivitusprompt

```
Oled roofit.solar projekti Lead + frontendi agent (FE-meeskond). Loe AGENTS.md, apps/web/HANDOFF.md,
docs/decisions/0003-roof-completion.md ja docs/agents/STATUS.md (jaotis „Katuse täiendamine (ADR 0003)“
ja logi lõpp). Töötad harus `frontend`: alusta `git fetch origin && git merge --ff-only origin/frontend`.
Tee HANDOFF §2 järjekorras: (1) merge origin/main → frontend ja nummerda meie paranduse leping ümber
CC-6 / v0.5.0 (operatsioone 18), (2) merge geo/BE-5.9-corrections ja asenda tools/fixtures ajutine
fillNotches roof-geometry applyCorrections'iga, (3) merge fe/FE-10.1-correction-mode (Roof3D ja
plan-geometry on main-is kolinud src/components/roof alla), (4) BE-0.5 on juba frontend-is (PR #35); vii üle
paralleelse haru be/BE-0.5-lidar-access-agent lisaleiud ja uuenda ADR 0003 (HANDOFF §2 samm 4). Iga sammu järel: lint, typecheck, test, format:check, fixtures:check,
STATUS.md logikirje, push. Küsi enne BE-9.1 / FE-10.2 alustamist.
```
