# Üleandmine kolmele agendile (2026-11-21)

Taust: [apps/web/HANDOFF.md](../../apps/web/HANDOFF.md) (§1–§2), [ADR 0003](../decisions/0003-roof-completion.md), [STATUS.md](STATUS.md) jaotis „Katuse täiendamine (ADR 0003)“. See fail jagab töö kolmeks agendiks ja annab kummalegi käivitusprompti.

## Seis

| Töö | Olek | Kus |
|---|---|---|
| BE-0.5 lidari uuring | **valmis, merge'itud** | `frontend` (PR #35), kokkuvõte `spikes/roof-data/BE-0.5-lidar-kokkuvote.md` |
| BE-5.9 parandusoperatsioonid | valmis, **merge'imata** | `geo/BE-5.9-corrections` (cc4bab5) |
| FE-10.1 parandusrežiim | valmis, **merge'imata** | `fe/FE-10.1-correction-mode` (22a0442) |
| CC-4 (meie leping) | tehtud `frontend`-is, **numbrikonflikt main-iga** | `frontend` |

**Paranduse vana märge:** HANDOFF §2 samm 3 ja §7 prompt ütlevad „features/roof“. Õige asukoht main-is on **`apps/web/src/components/roof/`** (`Roof3D.tsx`, `plan-geometry.ts`, `plan-geometry.test.ts`). BE-0.5 haru pole enam vaja merge'ida, see on juba `frontend`-is.

## Töö jaotus ja järjekord

```
Agent A (Lead)  ──► samm 1: main→frontend + CC-6 ──► samm 2: BE-5.9 merge + fixture'id ──► mocki viga
                          │                                   │
Agent B (FE-admin)        └─ ootab sammu 1 ─► FE-10.1 merge ─► FE-10.2
Agent C (BE-API)   BE-9.2 (alustab kohe) ───────────────── ootab sammu 2 ─► BE-9.1
```

Reeglid kõigile: ainult oma rolli failid (AGENTS.md tabel), lukusta vaheetapp STATUS.md-s enne tööd ja commit'i see kohe, üks vaheetapp = üks haru, ära pushi punase CI-ga, uuenda STATUS.md ja kirjuta logisse üleandmismärge. Ootamine: agent B ja C kontrollivad STATUS.md logist (`git fetch`), kas A on oma sammu `valmis` märkinud.

---

## Agent A: Lead (leping, merge'id, fixture'id)

**Failid:** `packages/contracts/**`, `tools/fixtures/**`, juurkonfiguratsioon, `docs/**`; main-i merge'imisel kõik konfliktid.

**Tee järjekorras (HANDOFF §2 samm 1 ja 2):**
1. `git fetch origin && git checkout frontend && git merge origin/main`. Konfliktid ja ümbernummerdamine: HANDOFF §2 samm 1 (`openapi.yaml` info.version → 0.5.0, `contracts/package.json` → 0.5.0, `src/generated/*` → `pnpm contract:gen`, `apps/api/test/unit/contract.test.ts` → 18 operatsiooni, `contract-changes.md`, STATUS.md logi). Nimeta meie CC-4 → **CC-6 / v0.5.0** ja ADR-i lidari CC-5 → **CC-7 / v0.6.0**; **ära puuduta main-i CC-4 ja CC-5 kirjeid**.
   - Kontrolli ka `apps/api/test/unit/app.test.ts` ja `test/contract/auth.test.ts` operatsioonide arve (`frontend` parandas need commit'iga 196db8b; pärast merge'i peavad klappima kõik 18).
   - Märgi STATUS.md-s „samm 1 valmis“ ja push. **See vabastab agent B.**
2. Merge `origin/geo/BE-5.9-corrections` (muudab ainult `packages/roof-geometry/**`). Asenda `tools/fixtures/src/corrections.ts` (`TODO(BE-5.9)`) kutsega `applyCorrections(model, [{ type: 'fillNotches', facetId }])`, kustuta ajutine fail. `pnpm fixtures:build` ei tohi `pilliroo-11-corrected`-i muuta (kattub kolme komakohani); `pnpm fixtures:check` roheline. STATUS: BE-5.9 → `valmis`. **See vabastab agent C (BE-9.1).**
3. Mocki viga (`packages/contracts/src/mocks/corrections.ts`, `moveVertex`): mock loeb tipu numbrit baaspolügoonist, FE ja `applyCorrections` aga tahu **praegusest rõngast** (pärast `fillNotches` samal tahul nihkub). Kasuta `w.ring`. Lisa test.
4. Kontrollid: `pnpm lint && pnpm typecheck && pnpm test && pnpm format:check && pnpm fixtures:check`. Backendi testid vajavad Postgresit, neid kontrollib CI.

**Käivitusprompt:**

```
Oled roofit.solar projekti Lead-agent (agent A). Loe AGENTS.md, docs/agents/handoff-2026-11-21-kolm-agenti.md
(jaotis "Agent A"), apps/web/HANDOFF.md §2 ja docs/agents/STATUS.md. Töötad harus frontend
(git fetch origin && git merge --ff-only origin/frontend). Tee jaotise "Agent A" sammud 1-4 järjekorras:
merge origin/main, ümbernummerdamine CC-6/v0.5.0 (18 operatsiooni), merge geo/BE-5.9-corrections ja
fillNotches asendamine applyCorrections'iga, mocki moveVertex'i parandus. Pärast sammu 1 ja sammu 2 märgi
STATUS.md-s "valmis" ja push, sest teised ootavad. Iga sammu järel lint, typecheck, test, format:check,
fixtures:check. Kui CI on punane, paranda juurpõhjus, ära keela teste. Ära tee PR-i main-i, kui ma ei küsi.
```

---

## Agent B: FE-admin (parandusrežiim)

**Failid:** `apps/web/src/app/admin/**`, `apps/web/src/features/admin/**`, `apps/web/messages/et/admin.json`; `src/components/ui`, `src/lib` ainult täiendada. Sõltub: agent A sammust 1.

**Tee:**
1. **FE-10.1 merge** (`origin/fe/FE-10.1-correction-mode`, 22a0442) **pärast A sammu 1**. Konflikt on modify/delete: main kustutas `features/admin/components/Roof3D.tsx`, `features/admin/plan-geometry.ts` ja selle testi (kolisid `components/roof/`). Ära vali kummagi poole faili tervikuna: võta main-i versioon kausta `components/roof/`, kanna FE-10.1 diff (`git diff e8f1922 22a0442 -- apps/web/src/features/admin/components/Roof3D.tsx apps/web/src/features/admin/plan-geometry.ts apps/web/src/features/admin/plan-geometry.test.ts`) käsitsi sinna, `git rm` vanad asukohad. Uued: `Roof3D` propsid `ghost`, `highlightFacetIds`; `plan-geometry` pöördprojektsioon ja haakumise abifunktsioonid. Kontrolli `grep -rn "features/admin/plan-geometry\|features/admin/components/Roof3D" apps/web/src` (importid `CorrectionMode`, `PlanEditor`, `RoofMap`).
2. Web testid: oodatud FE-10.1 92 + main-i omad. Märgi FE-10.1 `valmis`.
3. **FE-10.2** (salvestamine, võrdlus, ajalugu): haakekoht `postCorrection` failis `features/admin/api/correction.ts`, nupp `TODO(FE-10.2)`. Töötab mockide vastu, kuni BE-9.1 on valmis. Vaata ADR 0003 vaheetapi kirjeldus.

**Käivitusprompt:**

```
Oled roofit.solar projekti FE-admin-agent (agent B). Loe AGENTS.md, docs/agents/handoff-2026-11-21-kolm-agenti.md
(jaotis "Agent B"), docs/agents/frontend.md, apps/web/HANDOFF.md ja docs/agents/STATUS.md. Oota, kuni STATUS.md
logis on agent A "samm 1 valmis" (git fetch). Seejärel merge fe/FE-10.1-correction-mode harusse frontend:
Roof3D ja plan-geometry on main-is kaustas apps/web/src/components/roof/ (mitte features/roof), seega võta
main-i versioon ja kanna FE-10.1 muudatused sinna käsitsi, paranda importid. Siis lint, typecheck, test,
format:check, STATUS.md, push. Seejärel FE-10.2 (lukusta STATUS.md-s enne). Ära muuda apps/api, packages
ega kliendi kaustu.
```

---

## Agent C: BE-API (lidari ruudud ja paranduse endpoint)

**Failid:** `apps/api/**`. Mitte `packages/**`, `apps/web/**`.

**Tee:**
1. **BE-9.2 Lidari ruutude laadimine ja vahemälu** (sõltub BE-0.5, mis on **valmis**; võib alata kohe). Kirjeldus: ADR 0003 „BE-9.2“. Kasuta BE-0.5 tulemusi: `apps/api/test-data/raw/README.md` jaotis „Lidar (BE-0.5)“ ja `spikes/roof-data/BE-0.5-lidar-kokkuvote.md`:
   - ruut = `f"{N_km − 6000}{E_km}"`, nimekiri `https://geoportaal.maaruum.ee/index.php?...&kaardiruut=…&andmetyyp=lidar_laz_tava&page_id=614` (HTML, parser peab ebaõnnestuma valjusti);
   - `laz-perf` (Node, WASM) dekodeerib formaati 8; terve ruut (kuni ~190 MB) mällu, seega **väljalõige tehakse pg-bossi töös**, mitte päringu ajal;
   - klass 6 pole ainult põhjajoone sees, 2021 tavalennul klassi 6 pole: salvesta punktid koos klassiga, ära filtreeri klassi 6 järgi;
   - `.env.example` muutujad `LIDAR`, `LIDAR_CACHE_DIR`, `LIDAR_CACHE_MAX_GB`; viisakus ja User-Agent ilma isikuandmeteta; integratsioonitest salvestatud ruuduga (võrguta); Pilliroo testväljalõige `apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz`.
2. **BE-9.1 Paranduse endpoint** (sõltub CC-4/CC-6, BE-5.9, BE-6.3) **pärast agent A sammu 2**. Kasuta `measurementToRoofModel` → `applyCorrections` → `measureRoof`; `CorrectionInputError` → 422 `VALIDATION_FAILED` (`field`), `CorrectionGeometryError` → 422 `GEOMETRY_INVALID` (`field`, `facetId`). Iga parandus on uus mõõtmise versioon, vana jääb alles; paigutus arvutatakse uuesti.

**Käivitusprompt:**

```
Oled roofit.solar projekti BE-API-agent (agent C). Loe AGENTS.md, docs/agents/handoff-2026-11-21-kolm-agenti.md
(jaotis "Agent C"), docs/agents/backend.md, docs/decisions/0003-roof-completion.md (BE-9.1, BE-9.2),
apps/api/test-data/raw/README.md jaotis "Lidar (BE-0.5)" ja docs/agents/STATUS.md. Töötad harus frontend
(git fetch origin && git merge --ff-only origin/frontend). Alusta BE-9.2-ga (lukusta STATUS.md-s, harul
be/BE-9.2-lidar-tiles). BE-9.1 alusta alles siis, kui STATUS.md logis on agent A "samm 2 valmis" (BE-5.9 merge'itud).
Muuda ainult apps/api/**. Backendi testid vajavad Postgresit (CI). Lõpus lint, typecheck, test, format:check,
STATUS.md ja PR.
```

---

## Mis jääb neljandaks

- **BE-5.10** lidari tõendid (BE-geomeetria): sõltub BE-5.9 merge'ist (A samm 2) ja BE-0.5-st. Kasuta klasse 1 ja 6 koos tasandi kõrguse kontrolliga; räästa üleulatus ainult tõendist (Pilliroo SE räästal lidar 0 m).
- **CC-7** (v0.6.0, lidari ettepanekud), **BE-9.3**, **FE-10.3**, **INT-7.1/7.2**: vt STATUS.md. INT-7.2 vajab kasutajalt joonise mõõte (Pilliroo 193 m²).

## Avatud küsimused kasutajale

- Pilliroo joonise mõõdud: kalle, harja pikkus, räästaste kõrgus ja üleulatus, kas 193 m² on kaldpind.
- `LIDAR=auto` sisselülitamine ainult pärast räästa hinnangu kontrolli mitmel hoonel.
