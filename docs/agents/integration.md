# Faas 2 — integratsioon

## Agendi kontekst

| | |
|---|---|
| **Roll** | Integraator. Ühendab iseseisvad FE MVP (M2a) ja BE MVP (M2b) üheks töötavaks tooteks, valideerib päris andmetega ja viib staging'usse. |
| **Alustab** | Kui M2a **ja** M2b on STATUS.md-s valmis. Erand: INT-1.1 (docker compose) võib teha varem. |
| **Loe enne** | [AGENTS.md](../../AGENTS.md), [mvp-plan.md](../mvp-plan.md) §1, §8, §10, mõlema raja faili „Agendi kontekst“ ja M2 kriteeriumid |
| **Sinu kaustad** | `e2e/`, `docker-compose.yml` (täislahendus), `docker-compose.*.yml`, `.github/workflows/`, `docs/validation/`, `deploy/` |
| **Ära tee** | Ära paranda vigu ise `apps/web`-is, `apps/api`-s ega `packages/*`-s. Kirjuta leid STATUS.md logisse koos omanikuga (FE-…, BE-…, Lead) ja ava vastav vaheetapp `INT-fix-<n>` reaga. Erand: üherealine konfiguratsiooniparandus (env, port), mis on logis kirjas. |
| **Lahkneva käitumise reegel** | Kui FE ja BE käituvad erinevalt, otsustab **leping**. Kui leping on ebaselge, otsustab Lead (lepingumuudatus) ja parandab see pool, kes lepingust erineb. |

---

## INT-1 Lokaalne ühendus — M

### INT-1.1 Täislahenduse docker compose
- **Tee:** `docker-compose.yml`: postgres, migrate (ühekordne), api, worker, web (`NEXT_PUBLIC_API_MOCK=0`, `API_URL=http://api:4000`). Käsk `pnpm stack:up` / `pnpm stack:down`.
- **Valmis kui:** `pnpm stack:up` → http://localhost:3000 avaneb, `/api/health` vastab Next'i proxy kaudu.

### INT-1.2 Kliendi voog päris API vastu (FixtureProvider)
- **Tee:** backend `GEOCODER=fixture`, `ROOF_DATA=fixture`. Käi kliendi voog käsitsi läbi ja kirjuta iga erinevus logisse.
- **Valmis kui:** aadress → hoone → saatmine → `measured` kokkuvõte töötab.

### INT-1.3 Admin-voog päris API vastu
- **Tee:** seed-admin, login (küpsis töötab Next'i proxy kaudu, sama origin), nimekiri, detail, ümberarvutus, aruanne.
- **Valmis kui:** kõik admin-vaated töötavad; küpsis on `httpOnly` ja `SameSite=Lax`.

## INT-2 Lepingu vastavus — M

### INT-2.1 Automaatne kontroll
- **Tee:** skript `e2e/contract-diff.ts`: kutsub päris API kõiki GET-endpointe seed-andmetega, valideerib vastused skeemi vastu ja võrdleb struktuuri fixture'itega (väljade olemasolu, null vs puuduv, massiivid tühjad vs mittetühjad).
- **Valmis kui:** aruanne `docs/validation/contract-diff.md`; kõik erinevused on parandatud või logis põhjendatud.

### INT-2.2 Paranduste koordineerimine
- **Tee:** iga erinevuse kohta: kelle viga see on (lepingu järgi), rida STATUS.md-sse (`INT-fix-<n>`, omanik), vajadusel lepingumuudatuse ettepanek. Jälgi, kuni kõik on suletud.
- **Valmis kui:** kõik `INT-fix` read on valmis.

## INT-3 E2E — M

### INT-3.1 Täislahenduse Playwright
- **Tee:** `e2e/full/`: (1) kliendi voog → worker mõõdab → `measured`, (2) admin näeb sama päringut, muudab servakaugusi, arvutab uuesti, avab aruande, laadib CSV, (3) `buildingId = null` → `needs_manual_review` admin-vaates, (4) rate limit kliendi POST-il.
- **Valmis kui:** lokaalselt roheline 3 järjestikusel käivitusel (pole ebastabiilne).

### INT-3.2 CI
- **Tee:** workflow `e2e.yml`: compose üles → oota healthchecke → Playwright → artefaktid (trace, video) vigade korral.
- **Valmis kui:** PR-il roheline.

## INT-4 Päris andmete valideerimine — L (vajab inimest)

### INT-4.1 Võrdlusandmed
- **Tee:** inimeselt käsitsi mõõdetud katused (vähemalt 10, ideaalis BE-0.1 testaadressid). Vorm `docs/validation/manual-measurements.csv`: aadress, tahkude arv, kogupindala, räästa / harja / neelu / nurgaharja / otsaserva pikkus, renni pikkus, torude arv, kalle.
- **Valmis kui:** fail on täidetud.

### INT-4.2 Võrdlus
- **Tee:** skript käivitab kõik aadressid päris andmeallikaga ja kirjutab `docs/validation/accuracy-<kuupäev>.md`: tabel aadressi kaupa (mõõdetud, käsitsi, viga %), koondnäitajad, automaatselt mõõdetute osakaal.
- **Valmis kui:** aruanne on olemas, inimene on edukriteeriumide lõplikud piirid kinnitanud (mvp-plan.md §1).

### INT-4.3 Täpsuse parandused
- **Tee:** iga piiri ületava vea kohta põhjuse analüüs (andmed, adapter, klassifitseerimine, reeglid) → `INT-fix` read BE-geomeetriale või BE-API-le. Korda INT-4.2 pärast parandusi.
- **Valmis kui:** edukriteeriumid on täidetud või kõrvalekalded inimese poolt aktsepteeritud. **M4 (osa 1).**

## INT-5 Staging — M

### INT-5.1 Majutuse otsus
- **Tee:** ADR `docs/decisions/0002-hosting.md` (variandid: üks VPS + docker compose; Vercel (web) + hallatud konteiner + hallatud Postgres; jne). Kriteeriumid: hind, EL-i andmekeskus (GDPR), lihtsus, varundus. Inimene kinnitab.
- **Valmis kui:** ADR on `accepted`.

### INT-5.2 Juurutamine
- **Tee:** `deploy/` skriptid või konfiguratsioon, saladused majutuse saladustehaldusse, HTTPS, domeen, andmebaasi igaöine varundus, migratsioonid juurutamise osana.
- **Valmis kui:** staging-URL töötab, varundusest taastamist on proovitud.

### INT-5.3 Jälgimine
- **Tee:** veajälgimine (nt Sentry) FE ja BE jaoks, uptime-kontroll `/health`, logid ühes kohas, teavitus `failed` mõõtmiste kohta (nt igapäevane kokkuvõte).
- **Valmis kui:** testviga ilmub veajälgijasse. **M4 valmis.**

## INT-6 Pilot — M (vajab inimest)

### INT-6.1 Ettevalmistus
- **Tee:** müügitiimile lühijuhend (1 lk), admin-kasutajad, privaatsustingimuste link, nõusolekuteksti versioon, `PUBLIC_SUMMARY_ENABLED` otsus.
- **Valmis kui:** inimene on kontrollnimekirja kinnitanud.

### INT-6.2 Pilootperiood
- **Tee:** päris päringud 2–4 nädalat. Tagasiside logi `docs/validation/pilot-feedback.md` (kuupäev, päring, probleem, raskusaste). Kord nädalas kokkuvõte: automaatselt mõõdetute osakaal, `needs_manual_review` põhjused, vead.
- **Valmis kui:** **M5:** go/no-go otsus logis, pärast MVP-d tehtavate tööde nimekiri (nt käsitsi redaktor, hinnad, CRM) on mvp-plan.md-sse lisatud.

## INT-7 Katuse täiendamise valideerimine (ADR 0003) — M

Vaheetapid INT-7.1 ja INT-7.2: kirjeldused (Tee, Valmis kui), sõltuvused ja järjekord on [ADR 0003-s](../decisions/0003-roof-completion.md). Lukusta need [STATUS.md](STATUS.md) jaotises „Katuse täiendamine (ADR 0003)“.
