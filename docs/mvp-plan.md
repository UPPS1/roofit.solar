# roofit.solar — MVP plaan

> Versioon 0.1 · 2026-11-21 · Staatus: mustand, vajab kinnitust (vt [Avatud küsimused](#11-avatud-küsimused))
>
> See on **meisterplaan**. Iga agent loeb esmalt [AGENTS.md](../AGENTS.md), seejärel oma raja faili:
> [foundation.md](agents/foundation.md) · [backend.md](agents/backend.md) · [frontend.md](agents/frontend.md) · [integration.md](agents/integration.md).
> Töö jaotus ja olekud: [STATUS.md](agents/STATUS.md).

---

## 1. Eesmärk

Klient sisestab oma maja aadressi. Süsteem leiab hoone, **mõõdab katuse automaatselt** ja arvutab, kuidas Roofiti päikesepaneelid sinna paigaldada. Roofiti töötaja saab admin-vaatest täieliku mõõtmisaruande ja teeb selle põhjal pakkumise ilma kohapeal käimata.

### Mida mõõtmine peab andma

| Grupp | Sisu |
|---|---|
| Katusetahud | iga tahu pindala (plaanis ja kaldes), kalle, asimuut / ilmakaar |
| Servad | hari, nurgahari, neel, räästas, otsaserv, seinaliide: iga serva pikkus ja summad tüübi kaupa |
| Vihmaveesüsteem | rennide kogupikkus ja lõigud, sise- ja välisnurgad, otsakorgid, lehtrid, vihmaveetorud ja nende pikkus |
| Takistused | korstnad, katuseaknad, ventilatsioon, katusekuplid (kui andmed võimaldavad) |
| Hoone | jalajälg, räästa ja harja kõrgus |
| Paneelid | paigutus tahkude kaupa, paneelide arv, kWp, eeldatav aastatoodang (kWh) |
| Kvaliteet | andmeallikas, kvaliteedihinne, hoiatused (nt „räästa kõrgus hinnanguline“) |

Mõistete ja arvutusreeglite täpne kirjeldus: [docs/domain/roof-measurements.md](domain/roof-measurements.md).

### MVP edukriteeriumid

1. Klient saab päringu ära saata alla 2 minutiga, ka telefonis.
2. Vähemalt 80% testaadressidest mõõdetakse automaatselt. Ülejäänud lähevad käsitsi mõõtmise järjekorda, mitte ei kao.
3. Testaadresside mõõtmistäpsus käsimõõtmisega võrreldes (eesmärgid kinnitatakse INT-4-s): katuse kogupindala ±5%, räästa ja renni pikkus ±5%, tahkude arv õige, kalle ±3°.
4. Müügitöötaja saab ühe päringu kohta prinditava aruande (PDF brauserist) ja CSV-ekspordi.
5. Mõõtmine (päringust tulemuseni) võtab vähem kui 60 s.

---

## 2. MVP ulatus

### Sees
- Kliendi voog: aadressi otsing koos automaatse täitmisega → hoone kinnitamine kaardil → kontaktandmed ja nõusolek → staatuse leht kokkuvõttega.
- Automaatne katusemõõtmine taustatööna (järjekord, korduskatsed, käsitsi mõõtmise järjekord ebaõnnestumisel).
- Paneelide paigutus vaikeparameetritega, mida admin saab muuta ja uuesti arvutada.
- Admin: sisselogimine, päringute nimekiri filtritega, päringu detailvaade (kaart koos tahkude, servade ja paneelidega, mõõtmistabelid, hoiatused), aruanne printimiseks, CSV, müügistaatus ja märkmed, uuesti mõõtmine.
- Katuse täiendamine ([ADR 0003](decisions/0003-roof-completion.md)): töötaja parandab katust admin-vaates (täida sisselõige, räästad ja otsaservad, tipud, tahu kustutamine) ning lidari tõendid täiendavad LOD2 katust automaatselt. Iga parandus on uus mõõtmise versioon ja kliendile näidatakse kehtivat versiooni.
- GDPR miinimum: nõusolek koos tekstiversiooniga, säilitusaeg, logides isikuandmeid ei ole.

### Väljas (pärast MVP-d)
- Hinnad, automaatne hinnapakkumise PDF, materjalide nimekiri (BOM).
- CRM-i liidestus, e-posti automaatika (v.a lihtne teavitus müügile, kui aega jääb).
- Katuse joonistamine nullist (hoone, mida LOD2-s pole). Parandamine on MVP-s (ADR 0003).
- Räästaste arvutamine fotodelt (kasutaja laeb pildid üles).
- Kliendikontod, mitu keelt (MVP on eesti keeles, aga tekstid on i18n-failides), maksed, BrightHour'i liidestus.

---

## 3. Kasutajavood

### Klient
```
/  aadressi väli ──► /paring/hoone  kaart, hoone valik ──► /paring/kontakt  vorm ──► POST
                                                                                  │
                         /paring/{id}?token=…  ◄──────────────────────────────────┘
                         „Mõõdame…“ (küsib olekut iga 3 s järel)
                           ├─ measured             → kokkuvõte (pindala, paneelid, kWp, kWh) + „võtame ühendust“
                           ├─ needs_manual_review  → „mõõdame käsitsi, võtame ühendust“
                           └─ failed               → veateade + kontakt
```

### Roofiti töötaja (admin)
```
/admin/login ──► /admin  nimekiri (filtrid: mõõtmise ja müügi staatus, otsing)
                   └─► /admin/paringud/{id}
                         ├─ Kaart: tahud, servad tüübi kaupa värvitud, takistused, paneelid
                         ├─ Mõõdud: tahud, servad, vihmavesi, takistused, hoiatused
                         ├─ Paigutus: toode, servakaugused → „Arvuta uuesti“
                         └─ Aruanne: skeem + tabelid → prindi / PDF, CSV
                       + müügistaatus, märkmed, „Mõõda uuesti“
```

---

## 4. Arhitektuur

```mermaid
flowchart LR
  subgraph Brauser
    WEB["apps/web<br/>Next.js (klient + admin)"]
  end
  subgraph Server
    API["apps/api<br/>Fastify REST"]
    WRK["apps/api worker<br/>pg-boss tööd"]
    GEO["packages/roof-geometry<br/>puhas TS teek"]
    DB[("PostgreSQL")]
  end
  subgraph Välised
    GEOC["Geokodeerija<br/>(aadress → koordinaadid)"]
    ROOF["Katuseandmete allikas<br/>(otsustatakse BE-0-s)"]
    PV["Toodangu hinnang<br/>(nt PVGIS)"]
    TILES["Ortofoto või satelliit-<br/>kaardikihid"]
  end
  WEB -- "/api/* (Next rewrite)" --> API
  WEB --> TILES
  API --> DB
  WRK --> DB
  API -- "töö järjekorda" --> DB
  WRK --> GEO
  API --> GEOC
  WRK --> ROOF
  WRK --> PV
  CONTRACT["packages/contracts<br/>openapi.yaml + tüübid + fixture'id + mockid"]
  CONTRACT -. "genereeritud tüübid" .-> WEB
  CONTRACT -. "valideerimine" .-> API
```

### Tehnoloogiad

| Kiht | Valik | Põhjus |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Üks repo, eraldi paketid, igal agendil oma kaust |
| Leping | OpenAPI 3.1 (`packages/contracts/openapi.yaml`) | Lepingupõhine arendus: FE ja BE saavad töötada teineteist ootamata |
| Tüübid | `openapi-typescript` + `openapi-fetch` | Tüübid genereeritakse lepingust, käsitsi dubleerimist pole |
| Mock API | MSW (brauseris/testides) + Prism (eraldi mock-server) | Frontend töötab ilma backendita |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind, TanStack Query, next-intl | Standardne, SSR klientide lehtedele |
| Kaart | MapLibre GL JS | Avatud lähtekoodiga, WMS/WMTS-kihid, GeoJSON-kihid |
| Backend | Node.js 22, Fastify, Zod (konfiguratsioon), pino | Kiire, hea OpenAPI tugi |
| Andmebaas | PostgreSQL 16 + Prisma; geomeetria JSONB-na (GeoJSON) | MVP ei vaja ruumipäringuid, PostGIS hiljem vajadusel |
| Tausttööd | pg-boss (järjekord Postgresis) | Redist pole vaja |
| Geomeetria | `packages/roof-geometry`: proj4 (WGS84 ↔ EPSG:3301), @turf/turf | Puhtad funktsioonid, eraldi testitavad, võimalik kasutada ka FE-s |
| Testid | Vitest, Testing Library, Playwright, lepingutestid | |
| CI | GitHub Actions | |

### Põhiotsused (muutmiseks lisa ADR kausta `docs/decisions/`)
1. **Leping on ainus liides.** Frontend ei tea backendi sisemusest midagi, backend ei tea UI-st midagi.
2. **Mõõtmine on asünkroonne.** POST tagastab `202`, klient küsib olekut. Põhjus: välised andmeallikad võivad olla aeglased.
3. **Geomeetria on puhas teek.** Võrgu- ja andmebaasiühendusteta, deterministlik, testitav sünteetiliste katustega, mille õige vastus on analüütiliselt teada.
4. **Andmeallikas on vahetatav.** `RoofDataProvider` liides + `FixtureProvider` arenduseks ja testideks. Päris allikas valitakse BE-0-s.
5. **Ühikud ja koordinaadid:** API-s WGS84 GeoJSON `[lon, lat]`, meetrid, m², kraadid. Asimuut 0° = põhi, päripäeva. Arvutused toimuvad EPSG:3301 (L-EST97) projektsioonis.
6. **Ebaõnnestumine ei ole tupik.** Kui automaatika ebaõnnestub või andmed on kehvad, on olek `needs_manual_review` ja päring jõuab ikkagi müügini.

---

## 5. Andmemudel (kõrgtasemel)

```
User (id, email, name, role, passwordHash)
Session (id, userId, expiresAt)
Product (id, name, widthM, lengthM, powerWp)                    — Roofiti moodulid
RoofRequest (id, address{…}, buildingId, contact{…}, notes, consent{acceptedAt, textVersion},
             measurementStatus, measurementError, salesStatus, internalNotes,
             publicTokenHash, createdAt, updatedAt, updatedById)
RoofMeasurement (id, requestId, measuredAt, source{…}, building{…}, facets[], edges[],
                 obstacles[], totals{…}, drainage{…}, warnings[], raw (JSONB, ainult sisekasutuseks))
PanelLayout (id, requestId, measurementId, productId, params{…}, panels[], perFacet[], totals{…},
             production{…}, isCurrent)
```
Täpne kuju (mis liigub üle API): `packages/contracts/openapi.yaml` → `components.schemas`.

---

## 6. Töökorraldus: mitu agenti korraga

### Põhimõte: lepingupõhine paralleelarendus
1. **Faas 0** (üks agent, järjestikku) loob repo, lepingu v0.1, fixture'id ja mockid.
2. **Faas 1** (paralleelselt): frontend ehitab kogu UI **mockide vastu**, backend ehitab kogu API **lepingutestide ja fixture-andmete vastu**. Mõlemad jõuavad **iseseisva MVP-ni**, mida saab ilma teiseta demoda.
3. **Faas 2** (integratsioon): frontend lülitatakse mockidelt päris API-le, E2E-testid, päris andmetega valideerimine, staging.

Mõlemad rajad kasutavad **samu fixture'eid** (`packages/contracts/fixtures`). Frontendi mockid tagastavad täpselt need andmed, mida backend peab lepingutestides tagastama. Nii on lahknevused integratsioonis väikesed.

### Agentide paigutus

| Agent | Rada | Kaust(ad) | Vaheetapid | Millal |
|---|---|---|---|---|
| **Lead** (lepingu omanik) | Vundament | kogu repo Faas 0-s, hiljem `packages/contracts` | 0.1–0.6, lepingumuudatused | Faas 0, siis vajadusel |
| **BE-uurija** | Backend | `docs/decisions`, `apps/api/test-data` | BE-0 | Faas 0 ajal paralleelselt |
| **BE-API** | Backend | `apps/api` | BE-1–BE-4, BE-6–BE-8 | Faas 1 |
| **BE-geomeetria** | Backend | `packages/roof-geometry` | BE-5 | Faas 1 (algab kohe pärast 0.2) |
| **FE-klient** | Frontend | `apps/web/src/app/(public)`, `apps/web/src/features/customer` | FE-1–FE-4 | Faas 1 |
| **FE-admin** | Frontend | `apps/web/src/app/admin`, `apps/web/src/features/admin` | FE-5–FE-8 | Faas 1 |
| **FE-0 / FE-9** | Frontend | `apps/web` ühised osad | FE-0, FE-9 | FE-0 enne kahte FE-agenti, FE-9 pärast |
| **Integraator** | Integratsioon | `e2e/`, `docker-compose*.yml`, `.github/` | INT-1–INT-6 | Faas 2 |

Miinimum on **2 agenti** (üks FE, üks BE): siis teeb FE-agent kõik FE-etapid järjest ja BE-agent kõik BE-etapid järjest. Optimaalne on **4–5 agenti korraga** (BE-API, BE-geomeetria, FE-klient, FE-admin, vajadusel BE-uurija).

### Koordineerimine
- **Failiomand** (AGENTS.md): igal agendil on oma kaustad. Teise kausta muutmine on keelatud, selle asemel kirjuta logisse märge.
- **STATUS.md** on lukustustabel: agent märgib vaheetapi `töös`, enne kui alustab.
- **Üks vaheetapp = üks haru = üks PR.** Harud on kujul `be/BE-3.2-address-search`, `fe/FE-6.2-map-overlay`, `geo/BE-5.3-edge-classification`, `contract/0.1.1-add-roof-material`, `int/INT-3-e2e`.
- Iga agent töötab eraldi **git worktree's** (Claude Code: eraldi sessioon worktree-ga), et harud ei läheks segamini.
- **Lepingumuudatused** käivad ainult läbi Lead-agendi (protsess: AGENTS.md ja [contract-changes.md](agents/contract-changes.md)).
- **Üleandmine:** vaheetapi lõpus kirjutab agent STATUS.md logisse 2–4 rida: mis tehti, mis jäi tegemata, mida järgmine peab teadma.

### Vaheetapi suurus
Iga vaheetapp on mõeldud tegemiseks **ühe agendisessiooniga** ja ühe ülevaadatava PR-ina. Etapi suurusmärgid: **S** = 1 vaheetapp-sessioon, **M** = 3–5, **L** = 6+.

---

## 7. Faasid ja sõltuvused

```mermaid
flowchart TB
  subgraph F0["Faas 0 — vundament (Lead)"]
    A01["0.1 Monorepo"] --> A02["0.2 Karkassid"] --> A03["0.3 Leping v0.1"] --> A04["0.4 Fixture'id ja mockid"]
    A02 --> A05["0.5 Infra ja CI"]
    A04 --> A06["0.6 Agentide kontekst"]
    A05 --> A06
  end

  BE0["BE-0 Andmeallika spike"]

  subgraph BE["Faas 1 — backend"]
    BE1["BE-1 API karkass"] --> BE2["BE-2 Andmebaas"]
    BE1 --> BE3["BE-3 Aadressid ja hooned"]
    BE2 --> BE4["BE-4 Päringud ja järjekord"]
    BE3 --> BE4
    BE2 --> BE7["BE-7 Admin API ja auth"]
    BE5["BE-5 Katusegeomeetria"] --> BE6["BE-6 Mõõtmise töövoog ja paigutus"]
    BE4 --> BE6
    BE7 --> BE6
    BE6 --> BE8["BE-8 Kõvendamine — BE MVP"]
    BE7 --> BE8
  end

  subgraph FE["Faas 1 — frontend"]
    FE0["FE-0 Karkass"] --> FE1["FE-1 Aadress"] --> FE2["FE-2 Hoone kaardil"] --> FE3["FE-3 Kontakt ja saatmine"] --> FE4["FE-4 Staatuse leht"]
    FE0 --> FE5["FE-5 Admin login ja nimekiri"] --> FE6["FE-6 Detail ja mõõdud"] --> FE7["FE-7 Paigutus"] --> FE8["FE-8 Aruanne ja haldus"]
    FE4 --> FE9["FE-9 Kõvendamine — FE MVP"]
    FE8 --> FE9
  end

  subgraph F2["Faas 2 — integratsioon"]
    INT1["INT-1 Lokaalne ühendus"] --> INT2["INT-2 Lepingu vastavus"] --> INT3["INT-3 E2E"] --> INT4["INT-4 Päris andmete valideerimine"] --> INT5["INT-5 Staging"] --> INT6["INT-6 Pilot"]
  end

  A06 --> BE1
  A02 --> BE5
  A06 --> FE0
  BE0 --> BE3
  BE0 --> BE5
  BE8 --> INT1
  FE9 --> INT1
```

Märkused:
- **BE-0 algab kohe**, Faas 0-ga paralleelselt. See on suurim risk (vt §10).
- **BE-5 (geomeetria)** vajab Faas 0-st ainult karkassi (0.2). Vaheetapid 5.1–5.5 ja 5.7 ei sõltu andmeallikast. Ainult 5.6 (adapter) vajab BE-0 otsust.
- **FE-klient ja FE-admin** töötavad pärast FE-0 paralleelselt.
- **Integratsiooni ei alustata enne, kui mõlemad MVP-d on valmis** (BE-8 ja FE-9). Erand: INT-1 ettevalmistuse (docker compose) võib Integraator teha varem.

---

## 8. Vahe-eesmärgid

| # | Nimi | Väljumiskriteerium | Kes kinnitab |
|---|---|---|---|
| **M0** | Vundament valmis | `pnpm dev:web:mock` näitab tühja lehte, `pnpm dev:api` vastab `/health`, leping on lintitud, tüübid genereeritud, CI roheline, STATUS.md täidetud | Lead |
| **M1** | Andmeallikas otsustatud | ADR 0001 kinnitatud, toorandmete näidised salvestatud, katvus testaadressidel teada | Inimene |
| **M2a** | **FE MVP** (mockidega) | Kõik kliendi ja admini vood on mock-režiimis klikitavad, kõik olekud nähtavad, Playwright mockide vastu roheline | Inimene (demo) |
| **M2b** | **BE MVP** | Kogu voog toimib curl / `.http`-failidega FixtureProvideriga ja vähemalt 3 päris aadressiga, lepingutestid katavad 100% endpointidest | Inimene (demo) |
| **M3** | Integreeritud MVP | FE + BE koos lokaalselt ja CI-s, E2E kogu voo kohta roheline | Integraator |
| **M4** | Valideeritud, staging'us | Täpsustabel testaadressidel vastab eesmärkidele, staging töötab, suitsutestid rohelised | Inimene |
| **M5** | Pilot | Roofiti müük kasutab päris päringutel, tagasiside on kogutud, go/no-go | Inimene |

---

## 9. Kvaliteedinõuded (kõigile)

- TypeScript `strict`, ESLint + Prettier, ükski PR ei too sisse `any`-t ilma kommentaarita.
- Iga vaheetapp: testid uue loogika jaoks, `pnpm lint && pnpm typecheck && pnpm test` roheline.
- Backend: iga endpointi vastus valideeritakse testides lepingu vastu.
- Frontend: iga andmepäringuga komponent oskab kuvada olekuid „laadib“, „tühi“, „viga“ ja „andmed“.
- Ligipääsetavus: klaviatuuriga kasutatav, kontrast vähemalt AA tasemel, vormidel sildid.
- Turvalisus: saladused ainult env-muutujates, avalikel endpointidel rate limit, logides isikuandmeid pole.

---

## 10. Riskid ja maandus

| Risk | Mõju | Maandus |
|---|---|---|
| Andmeallikas ei anna Eestis piisavalt täpset 3D-katust | Kõrge | BE-0 kohe alguses; vahetatav provider; `needs_manual_review` järjekord; hiljem võimalik oma LiDAR-algoritm |
| Aadressipunkt on krundi keskel ja valitakse vale hoone | Kõrge | FE-2 hoone kinnitamine kaardil, `BUILDING_AMBIGUOUS` hoiatus |
| Räästa kõrgust (torude pikkust) ei saa andmetest | Keskmine | `eaveHeightEstimated` + hoiatus, admin näeb |
| Takistused (korstnad, aknad) puuduvad andmetes | Keskmine | `OBSTACLES_UNKNOWN` hoiatus, admin kontrollib ortofotolt; käsitsi lisamine pärast MVP-d |
| Leping triivib paralleeltöö ajal | Keskmine | Lepingupõhine arendus, genereeritud tüübid, BE vastuste valideerimine, ühised fixture'id, INT-2 |
| Agendid kirjutavad samu faile üle | Keskmine | Failiomand, worktree'd, STATUS.md lukustus, väikesed PR-id |
| Roofiti toote andmed (mõõdud, võimsus, servakaugused) puuduvad | Keskmine | Seed'is ajutised väärtused, märgitud `TODO(product-data)`; avatud küsimus |
| Andmeallika litsents või hind | Keskmine | ADR-is selgelt kirjas, eelarve kinnitab inimene |
| GDPR | Keskmine | Nõusolek + tekstiversioon, säilitusaeg, isikuandmed eraldi väljadel, logides neid pole |

---

## 11. Avatud küsimused

Need vajavad inimese otsust. Kuni otsuseni kasutavad agendid sulgudes toodud vaikimisi väärtust.

1. **Andmeallikas ja eelarve:** kas tasuline API on lubatud? (BE-0 hindab nii tasuta kui tasulisi variante.)
2. **Roofiti moodulite tehnilised andmed:** mõõdud, võimsus, paigaldussuund, servakaugused, maksimaalne ja minimaalne kalle. (Ajutised väärtused seed'is.)
3. **Kas klient näeb kohe kokkuvõtet** (kWp, paneelide arv)? (Jah, aga välja lülitatav: `PUBLIC_SUMMARY_ENABLED`.)
4. **Võrdlusandmed:** kas on katuseid, mille käsimõõtmise tulemus on teada? (INT-4 jaoks on vaja vähemalt 10.)
5. **Hosting ja domeen.** (Vaikimisi: üks VPS + docker compose staging'uks; otsus INT-5-s.)
6. **Keeled.** (MVP: eesti keel, tekstid i18n-failides.)
7. **Admin-kasutajad ja rollid.** (Vaikimisi: `admin` ja `sales`, õigused MVP-s samad.)
8. **Vihmaveesüsteemi reeglid** (mitu meetrit renni ühe toru kohta jne). (Vaikimisi reeglid domeenidokumendis, kinnitab paigaldaja.)
