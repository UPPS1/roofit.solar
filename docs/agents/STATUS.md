# STATUS — vaheetappide tahvel ja üleandmislogi

**Reeglid**
- Enne töö alustamist märgi vaheetapp `ülevaatusel`, täida „Omanik“ ja „Haru“ ning **commit'i kohe** (see on lukk).
- Muuda ainult oma ridu. Logisse lisa ainult lõppu, ära muuda teiste kirjeid.
- Võta ainult vaheetapp, mille **kõik** „Sõltub“ veerus olevad etapid on `valmis`. `←` tähendab eelmist rida.
- Olekud: `vaba` · `ülevaatusel` · `ülevaatusel` · `valmis` · `blokeeritud` (põhjus logisse).

## Vahe-eesmärgid

| # | Nimi | Olek | Kuupäev |
|---|---|---|---|
| M0 | Vundament valmis | valmis | 2026-11-21 |
| M1 | Andmeallikas otsustatud | valmis | 2026-11-21 |
| M2a | FE MVP (mockidega) | vaba | |
| M2b | BE MVP | vaba | |
| M3 | Integreeritud MVP | vaba | |
| M4 | Valideeritud, staging'us | vaba | |
| M5 | Pilot | vaba | |

## Faas 0 — vundament (Lead)

| ID | Vaheetapp | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|
| 0.1 | Monorepo skelett | — | valmis | Lead (FE-meeskond) | frontend |
| 0.2 | Rakenduste karkassid | ← | valmis | Lead (FE-meeskond) | frontend |
| 0.3 | Leping v0.1, lint, tüübid | ← | valmis | Lead (FE-meeskond) | frontend |
| 0.4 | Fixture'id ja mockid | ← | valmis | Lead (FE-meeskond) | frontend |
| 0.5 | Infra ja CI | 0.2 | valmis | Lead (FE-meeskond) | frontend |
| 0.6 | Agentide kontekst → **M0** | 0.4, 0.5 | valmis | Lead (FE-meeskond) | frontend |

## Backend

| ID | Vaheetapp | Roll | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|---|
| BE-0.1 | Testaadresside komplekt | BE-uurija | — | ülevaatusel | BE-uurija (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-0.2 | Andmeallikate hindamine | BE-uurija | ← | valmis | BE-uurija (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-0.3 | Prototüüp + toorandmed | BE-uurija | ← | valmis | BE-uurija (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-0.4 | Otsus (ADR 0001) → **M1** | BE-uurija | ← | valmis | BE-uurija (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-1.1 | Rakenduse struktuur, konfiguratsioon | BE-API | 0.6 | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-1.2 | Veakäsitlus (problem+json) | BE-API | ← | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-1.3 | Lepingu valideerimine, Swagger | BE-API | ← | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-1.4 | Testiraamistik | BE-API | ← | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-2.1 | Prisma skeem | BE-API | BE-1.4 | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-2.2 | Seed | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-2.3 | Repositooriumid ja mapperid | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-3.1 | Geokodeerija liides | BE-API | BE-1.4 (päris impl.: BE-0.4) | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-3.2 | GET /addresses/search | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-3.3 | Hoonete liides, GET /buildings | BE-API | ← (päris impl.: BE-0.4) | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-4.1 | POST /roof-requests | BE-API | BE-2.3, BE-3.3 | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-4.2 | Järjekord ja worker | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-4.3 | Olekumasin | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-4.4 | Avalik GET /roof-requests/{id} | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-4.5 | Rämpspostikaitse | BE-API | ← | ülevaatusel | BE-API (Claude, sessioon loving-einstein) | claude/loving-einstein-kpzo3e |
| BE-5.1 | Tüübid ja projektsioon | BE-geomeetria | 0.2 | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.2 | Tahu mõõdud + testkatused | BE-geomeetria | ← | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.3 | Servade klassifitseerimine | BE-geomeetria | ← | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.4 | Kokkuvõtted ja vihmaveesüsteem | BE-geomeetria | ← | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.5 | Takistused ja hoiatused | BE-geomeetria | ← | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.6 | Andmeallika adapter | BE-geomeetria | BE-5.1, BE-0.4 | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.7 | Paneelide paigutus | BE-geomeetria | BE-5.5 | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-5.8 | Fixture'ite kooskõla | BE-geomeetria | BE-5.4, 0.4 | valmis | BE-geomeetria (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-6.1 | measure-roof töövoog | BE-API | BE-4.2, BE-5.5 (päris allikas: BE-5.6) | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-6.2 | Toodangu hinnang | BE-API | ← | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-6.3 | POST …/layout, GET /products | BE-API | BE-6.1, BE-5.7, BE-7.1 | ülevaatusel | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-7.1 | Autentimine | BE-API | BE-2.3 | valmis | BE-API (Claude, sessioon sweet-davinci) | claude/sweet-davinci-a05ubz |
| BE-7.2 | GET /admin/roof-requests | BE-API | ← | vaba | | |
| BE-7.3 | GET/PATCH /admin/roof-requests/{id} | BE-API | ← | ülevaatusel | BE-API (Claude, FE-meeskonna sessioon, Alex33196) | be/BE-7.3-admin-detail |
| BE-7.4 | POST …/remeasure | BE-API | BE-7.3, BE-4.3 | vaba | | |
| BE-8.1 | Lepingu katvus 100% | BE-API | BE-6.3, BE-7.4 | vaba | | |
| BE-8.2 | Turvalisus | BE-API | ← | vaba | | |
| BE-8.3 | GDPR | BE-API | ← | vaba | | |
| BE-8.4 | Docker | BE-API | ← | vaba | | |
| BE-8.5 | Demo → **M2b** | BE-API | ←, BE-5.6 | vaba | | |

## Frontend

| ID | Vaheetapp | Roll | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|---|
| FE-0.1 | Struktuur ja kujundus | FE-alus | 0.6 | valmis | FE-alus (FE-meeskond) | frontend |
| FE-0.2 | API klient | FE-alus | ← | valmis | FE-alus (FE-meeskond) | frontend |
| FE-0.3 | Mock-režiim + stsenaariumid | FE-alus | ← | valmis | FE-alus (FE-meeskond) | frontend |
| FE-0.4 | i18n ja vormindamine | FE-alus | FE-0.1 | valmis | FE-alus (FE-meeskond) | frontend |
| FE-0.5 | Testiraamistik | FE-alus | FE-0.3, FE-0.4 | valmis | FE-alus (FE-meeskond) | frontend |
| FE-1.1 | Avaleht | FE-klient | FE-0.5 | valmis | FE-klient (FE-meeskond) | frontend |
| FE-1.2 | Aadressi automaatne täitmine | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-1.3 | Voo olek | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-2.1 | Kaardikomponent | FE-klient | FE-1.3 | valmis | FE-klient (FE-meeskond) | frontend |
| FE-2.2 | Hoonete kuvamine ja valik | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-2.3 | Hoone kinnitamine | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-2.4 | Mobiil ja testid | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-3.1 | Kontaktivorm | FE-klient | FE-2.3 | valmis | FE-klient (FE-meeskond) | frontend |
| FE-3.2 | Saatmine | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-4.1 | Olekupäring | FE-klient | FE-3.2 | valmis | FE-klient (FE-meeskond) | frontend |
| FE-4.2 | Olekuvaated | FE-klient | ← | valmis | FE-klient (FE-meeskond) | frontend |
| FE-5.1 | Admin: sisselogimine ja kaitse | FE-admin | FE-0.5 | ülevaatusel | kasutaja + Claude (minimaalne, vt logi) | main |
| FE-5.2 | Admin: päringute nimekiri | FE-admin | ← | vaba | | |
| FE-6.1 | Detaili lehe struktuur | FE-admin | FE-5.2 | valmis | FE-admin (FE-meeskond) | frontend |
| FE-6.2 | Katuse kaart (tahud, servad, takistused) | FE-admin | ← | valmis | FE-admin (FE-meeskond) | frontend |
| FE-6.3 | Mõõtmistabelid | FE-admin | ← | valmis | FE-admin (FE-meeskond) | frontend |
| FE-7.1 | Paigutuse parameetrid | FE-admin | FE-6.3 | valmis | FE-admin (FE-meeskond) | frontend |
| FE-7.2 | Paigutuse kuvamine | FE-admin | ← | valmis | FE-admin (FE-meeskond) | frontend |
| FE-8.1 | Katuse skeem (SVG) | FE-admin | FE-7.2 | vaba | | |
| FE-8.2 | Prinditav aruanne | FE-admin | ← | vaba | | |
| FE-8.3 | CSV eksport | FE-admin | ← | vaba | | |
| FE-8.4 | Staatus, märkmed, uuesti mõõtmine | FE-admin | ← | vaba | | |
| FE-9.1 | Ligipääsetavus | FE-alus | FE-4.2, FE-8.4 | vaba | | |
| FE-9.2 | Vastupidavus | FE-alus | ← | vaba | | |
| FE-9.3 | E2E mockide vastu | FE-alus | ← | vaba | | |
| FE-9.4 | Demo → **M2a** | FE-alus | ← | vaba | | |

> **Häkatoni ulatus** ([frontend.md → Häkatoni plaan](frontend.md#häkatoni-plaan-3-päeva)): 2. päev FE-1–FE-4, 3. päev FE-5–FE-7 ja FE-8.2 (kui aega jääb). **Pärast häkatoni:** FE-8.1, FE-8.3, FE-8.4, FE-9.1, FE-9.2, FE-9.3 (häkatonil ainult üks Playwrighti läbimäng).

## AI-agent (lisa, kasutaja soov)

| ID | Vaheetapp | Roll | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|---|
| AI-1 | AI-agent täpsustab katusemudelit ortofoto järgi (varjurežiim: ettepanekud adminile) | Lead + BE-API + FE-admin | BE-6.1, BE-6.3, BE-7.3 | ülevaatusel | Claude (FE-meeskonna sessioon, Alex33196) | be/AI-1-roof-refiner |
| AI-1.1 | Agent näeb ka kõrgusmudelit (nDSM): katus vs maapind | Lead + BE-API | AI-1 | ülevaatusel | Claude (FE-meeskonna sessioon, Alex33196) | be/AI-1.1-ndsm-heights |
| AI-2 | Kliendi fotod agendile (vabatahtlik üleslaadimine) | FE-klient + BE-API | AI-1 | ülevaatusel | Claude (AI-2 sessioon, Alex33196) | be/AI-2-customer-photos |
| AI-1.2 | Agent näeb ka kaldaerofotosid: maja väljalõige täisresolutsioonis kuni 4 suunast (roadmap A) | BE-API | A1, AI-1 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | be/AI-1.2-oblique-refiner |

## Pildistamisjuhend (roadmap D)

Eesmärk: majaomanik teab, kust maja pildistada, ja iga foto on seotud seina ja suunaga, et AI teaks, mida foto näitab. Vt [roadmap.md](../roadmap.md) punkt D.

| ID | Vaheetapp | Roll | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|---|
| CC-10 | Leping v0.9.0: foto pildistamisinfo (`RoofPhotoCapture`) | Lead | AI-2 | valmis | Claude (Lead + FE, roadmap D) | contract/v0.9.0-photo-capture |
| FE-11.1 | Pildistamise loogika: seinad, pildistamiskohad, seina tuvastus suunast, kvaliteedi kontroll (D1, D3, D4) | FE-klient | CC-10 | ülevaatusel | Claude (Lead + FE, roadmap D) | fe/FE-11-photo-guide |
| FE-11.2 | Pildistamisjuhendi vaade telefonis: plaan, kohad, kompass, kinnitus (D2, D3) | FE-klient | ← | ülevaatusel | Claude (Lead + FE, roadmap D) | fe/FE-11-photo-guide |
| CC-10.1 | Lepingu koopia `apps/web/vendor` automaatseks: `contracts:vendor`, `contracts:vendor:check`, mock-logini kaitse lähtekoodis | Lead + FE-alus | CC-10 | ülevaatusel | Claude (Lead + FE, roadmap D) | fe/FE-11-photo-guide |
| FE-11.4 | Pildistamisjuhend ka staatuse lehel (mõõdetud päring, `roofView.footprint`) | FE-klient | FE-11.2 | ülevaatusel | Claude (Lead + FE, roadmap D) | fe/FE-11-photo-guide |
| FE-11.3 | Admin: fotod seinte kaupa plaanil | FE-admin | CC-10, BE-10.1 | ülevaatusel | Claude (Lead + FE, roadmap D) | fe/FE-11.3-admin-photo-walls |
| BE-10.1 | `captures` vastuvõtt, salvestus (`roof_photos`), `RoofPhoto.capture` vastuses, info AI-le (fassaadilugeja, täpsustaja) (D5) | BE-API | CC-10 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | be/BE-10.1-photo-captures |

## Kaldaerofotod fassaadi jaoks (roadmap A)

Eesmärk: iga hoone seinad Maa- ja Ruumiameti kaldaerofotodelt, ilma kliendi fotodeta. Vt [roadmap.md](../roadmap.md) punkt A ja [ADR 0004](../decisions/0004-oblique-aerial-photos.md).

| ID | Vaheetapp | Roll | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|---|
| A0 | Otsus: ADR 0004 (kaldaerofotode kasutus), kiri Maa- ja Ruumiametile | Lead + BE-uurija | — | ülevaatusel | Claude (Lead + FE sessioon) | docs/A0-oblique-photos-adr |
| A1 | Fotode leidmine seinte kaupa: Fotoladu nimekiri, parser, valik, vahemälu (`providers/oblique`) | BE-API | A0 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | be/A1-oblique-photos |
| A1.1 | Kaldaerofotode otsing kohe pärast mõõtmist (töö `find-oblique`), AI-täpsustus pärast seda | BE-API | A1, AI-1.2 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | be/A1.1-oblique-after-measure |
| A2 | Kaamera asend fotol: maapinna nurkadest, täpsustus LOD2 järgi, admini parandus | BE-geomeetria | A1 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | geo/A2-oblique-pose |
| CC-11 | Leping v0.10.0: kaldaerofotod seinte kaupa, maja väljalõige, kaamera asendi parandus (fassaadi tulemus eraldi, CC-12) | Lead | A1, A2 | ülevaatusel | Claude (Lead + FE sessioon) | contract/v0.10.0-oblique-photos |
| A4.1 | API: kaldaerofotode endpointid (CC-11): nimekiri seinte kaupa, väljalõige, joonis, asendi parandus klõpsudega | BE-API | CC-11, A2 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | be/A4.1-oblique-endpoints |
| A3 | Seinad fotolt: projektsioon, sirgestus, fassaadilugeja (allikas `oblique`) | BE-API | A2, CC-11 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | be/A3-oblique-facade |
| CC-12 | Leping v0.11.0: fassaadi tulemus (`apps/api/src/facade`) lepingusse, avalik ja admini lugemine | Lead | A3 | ülevaatusel | Claude (Lead + FE sessioon) | contract/v0.11.0-facade |
| A4 | Admin: kaldaerofotode vahekaart (foto seina kohta, LOD2 joonis, asendi parandus klõpsudega; avad koos A3/CC-12-ga) | FE-admin | CC-11 | ülevaatusel | Claude (Lead + FE sessioon) | fe/A4-oblique-tab |
| A4.2 | Fassaad lepingu järgi: API teed `app.operation`, veebi tüübid lepingust, admini fassaadi paneel („Loe fassaad“) | BE-API + FE-admin + FE-klient | CC-12 | ülevaatusel | Claude (Lead + FE sessioon, kasutaja loal) | fe/A4.2-facade-admin |
| A5 | Kontroll 5 võrdlusmajal | Integraator | A3, A4, INT-4.1 | blokeeritud | Claude (Lead + FE sessioon, kasutaja loal) | int/A5-oblique-validation |

## Integratsioon

| ID | Vaheetapp | Roll | Sõltub | Olek | Omanik | Haru |
|---|---|---|---|---|---|---|
| INT-1.1 | Täislahenduse docker compose | Integraator | 0.5 (võib alata varem) | vaba | | |
| INT-1.2 | Kliendi voog päris API vastu | Integraator | INT-1.1, FE-9.4, BE-8.5 | vaba | | |
| INT-1.3 | Admin-voog päris API vastu | Integraator | ← | vaba | | |
| INT-2.1 | Automaatne lepingu kontroll | Integraator | ← | vaba | | |
| INT-2.2 | Paranduste koordineerimine | Integraator | ← | vaba | | |
| INT-3.1 | Täislahenduse Playwright | Integraator | ← | vaba | | |
| INT-3.2 | E2E CI-s → **M3** | Integraator | ← | vaba | | |
| INT-4.1 | Võrdlusandmed (inimene) | Integraator + inimene | BE-0.1 (võib alata varem) | vaba | | |
| INT-4.2 | Täpsuse võrdlus | Integraator | INT-3.2, INT-4.1 | vaba | | |
| INT-4.3 | Täpsuse parandused | Integraator | ← | vaba | | |
| INT-5.1 | Majutuse otsus (ADR 0002) | Integraator + inimene | — (võib alata varem) | töös | Integraator (Claude, sessioon inspiring-turing) | claude/inspiring-turing-q30z1v |
| INT-5.2 | Juurutamine staging'usse | Integraator | INT-5.1, INT-3.2 | töös | Integraator (Claude, sessioon inspiring-turing) | claude/inspiring-turing-q30z1v |
| INT-5.3 | Jälgimine → **M4** | Integraator | ←, INT-4.3 | vaba | | |
| INT-6.1 | Piloodi ettevalmistus | Integraator + inimene | INT-5.3 | vaba | | |
| INT-6.2 | Pilootperiood → **M5** | Integraator + inimene | ← | vaba | | |

## Paranduste read (Integratsioon lisab)

| ID | Kirjeldus | Omanik | Olek | Haru |
|---|---|---|---|---|
| | | | | |

---

## Üleandmislogi

Formaat (lisa lõppu):
```
YYYY-MM-DD · <ID> · <roll> · <olek>
Tehtud: …
Jäi: …
Järgmisele: …
```

2026-11-21 · — · plaan · loodud
Tehtud: MVP plaan, agentide kontekst, lepingu mustand v0.1.0.
Jäi: repo pole veel loodud; Faas 0 alustab Lead-agent.
Järgmisele: Lead alustab 0.1-st; BE-uurija võib samal ajal alustada BE-0.1-ga.

2026-11-21 · 0.1 · Lead (FE-meeskond) · valmis
Tehtud: pnpm workspaces + Turborepo, tsconfig.base (strict, noUncheckedIndexedAccess), ESLint flat config + Prettier, .editorconfig, .nvmrc (22), .gitignore, .env.example. `pnpm install && pnpm lint && pnpm typecheck` roheline.
Otsused: Lead-rolli (Faas 0) teeb frontendi meeskond. Erand reeglist 3: kogu frontendi ja Faas 0 töö käib ühes harus `frontend`, mitte iga vaheetapp eraldi harus. Prettier ei vorminda `*.md` ega `openapi.yaml` faile (jagatud tabelid, konfliktide vältimine). 3D-prototüüp (Pilliroo tn 11, EHR LOD2) on kaustas `docs/prototypes/pilliroo-3d/`.
Faas 0 plaan (häkaton): 0.2 web + tühi api karkass → 0.3 leping v0.1 + lisav muudatus v0.2.0 (`Facet.vertexHeightsM` 3D-vaate jaoks, tuleb backendiga kooskõlastada) → 0.4 fixture'id (5 sünteetilist katust + Pilliroo tn 11 LOD2-st) ja MSW mockid → 0.5 minimaalne CI → 0.6 kaustastruktuur, M0.
Järgmisele: backend saab alustada BE-1-ga pärast 0.6; BE-5 (geomeetria) pärast 0.2.

2026-11-21 · 0.2 · Lead (FE-meeskond) · valmis
Tehtud: `apps/web` (Next.js 15 App Router, React 19, Tailwind 3, `src/`, rewrite `/api/:path*` → `${API_URL}/:path*`, avaleht „roofit.solar — tulekul“), `apps/api` (Fastify 5, `GET /health` → `{"status":"ok"}`, port 4000, `tsx watch`), `packages/contracts` ja `packages/roof-geometry` (tsup, roof-geometry'l Vitest + näidistest). Ühine ESLint baas `eslint.base.mjs`, igal paketil oma `eslint.config.mjs`. `pnpm lint/typecheck/test/build` rohelised; `dev:web` ja `dev:api` kontrollitud (ka `/api/health` läbi rewrite'i).
Jäi: Tailwind teema ja kujundus → FE-0.1; API struktuur (app.ts, config.ts) → BE-1.1.
Järgmisele: **BE-geomeetria võib alustada BE-5-ga** (harust `frontend` või pärast merge'i). pnpm peab olema PATH-is (`npm i -g pnpm@9.15.0` või `corepack enable`), muidu turbo ei käivitu.

2026-11-21 · 0.3 · Lead (FE-meeskond) · valmis
Tehtud: `pnpm contract:lint` (Spectral `spectral:oas`, operationId kohustuslik, kukub ka hoiatuste peale; `operation-description` ja `info-contact` välja lülitatud, sest `summary` on igal operatsioonil olemas). `pnpm contract:gen` → `packages/contracts/src/generated/` (`schema.d.ts`, `aliases.ts` 43 skeemi mugavusnimedega, `openapi.json`). `@roofit/contracts` ekspordib `paths`/`components`/`operations`, kõik skeemid nimega (`RoofRequestDetail` jne), `createApiClient(baseUrl)` (openapi-fetch), `openapiDocument`, `CONTRACT_VERSION`. `apps/web` impordib `RoofRequestDetail` (`src/lib/contract-types.ts`). Leping **v0.2.0**: CC-1 `Facet.vertexHeightsM` (lisav, valikuline) 3D-vaate jaoks.
Jäi: CI kontroll `contract:gen && git diff --exit-code` → 0.5.
Järgmisele: **BE: CC-1 väli on valikuline**, aga palun täitke see, kui andmeallikas kõrgused annab (EHR LOD2 annab). Pärast pull'i: `pnpm install && pnpm contract:gen`.

2026-11-21 · BE-0.1 · BE-uurija · ülevaatusel
Tehtud: `apps/api/test-data/addresses.json`, 15 hoonet (viil, kelp, L, mansard, lame, pult, mitmeosaline; korstnad, katuseaknad, katusekuplid; ridaelamu, kortermaja, talu, kaubanduskeskus; 3 maal, 10 vana / 5 uut). Kõik geokodeeritud In-ADS-iga (hoone aadress, EHR-kood kaasas), katusetüüp kontrollitud Maa- ja Ruumiameti ortofoto ja nDSM-i järgi. Abiskript `spikes/roof-data/inspect-address.mjs`.
Jäi: inimene peab kirjed üle vaatama ja võimalusel asendama osa avalikke hooneid Roofiti käsitsi mõõdetud objektidega (`manual` väli on kõigil `null`). Ehitusaasta on osal kirjetel hinnanguline.
Järgmisele: BE-0.2 vt `spikes/roof-data/README.md` tähelepanekud (EHR-kood In-ADS-ist, WMS-i nDSM on ainult pilt, ortofoto pole true-ortho). `roofType` jt liigitused on testandmete sisesed. Kui neid hakatakse kasutama API-s, tuleb ettepanek sõnastikku lisamiseks (Lead).

2026-11-21 · BE-0.2 · BE-uurija · ülevaatusel
Tehtud: `docs/decisions/0001-roof-data-source.md` jaotis „Valikud“ (staatus `proposed`). Hinnatud: Maa- ja Ruumiameti LOD2 3D-hoonemudelid, ALS/LiDAR ja kõrgusmudelid, Google Solar API, kommertsteenused (EagleView, Nearmap, Vexcel jt). LOD2 katvus kontrollitud kõigil 15 testaadressil (15/15 leitud EHR-koodi järgi), skript `spikes/roof-data/lod2_coverage.py`. Soovitus BE-0.3-le: LOD2 põhikandidaat, Google Solar teine (võrdlus), LiDAR varuks.
Jäi: Google Solari katvus testaadressidel kontrollimata, sest API võtit pole (vt ADR „Avatud küsimused“ 1). LOD2 täpsus mõõtmata. Oletus: alustasin enne, kui BE-0.1 oli `valmis` (kasutaja palvel; BE-0.2 kasutab testaadresse ainult kontrollpunktidena).
Järgmisele: BE-0.3 — LOD2 pinnad on tüüpimata `lod2MultiSurface`, `posList` on N, E, H järjekorras (vt `spikes/roof-data/README.md`). BE-0.1 parandus: `kakumae-tee-37` on murdviilkatus (`mansard`), mitte viil. Maa- ja Ruumiamet kolis domeenile `maaruum.ee` (vanad `maaamet.ee` lingid suunatakse ümber). BE-5 jaoks: LOD2 katusepolügoonid sobivad otse `RoofModel.facets` sisendiks.

2026-11-21 · BE-0.3 · BE-uurija · ülevaatusel
Tehtud: kasutaja otsusel ainult tasuta allikad, kandidaadid A. LOD2 ja B. LiDAR (Google Solar välja). Toorandmed: `apps/api/test-data/raw/maaamet-lod2/` (15 hoonet) ja `raw/maaamet-lidar/` (3 hoonet, väljalõiked LAZ-ruutudest). Prototüüp `spikes/roof-data/lidar_roof.py` leiab punktipilvest katusetasandid. LOD2 ja LiDAR-i kalded klapivad suurtel tahkudel ≤ 0,6°, väikestel ≤ 2,8°. Tulemuste tabel on ADR 0001 jaotises „Prototüüp (BE-0.3)“.
Jäi: käsimõõtmisega võrdlus (INT-4.1). Peetri talul erinevad LOD2 ja 2024. aasta LiDAR (17° tahk vs lame pind), vaja kontrollida.
Järgmisele: BE-0.4 — soovitus: esmane allikas LOD2 (tahu kontuurid → servad ja rennid), LiDAR kontrolliks ja muutuste tuvastamiseks, käsitsi tee `needs_manual_review` kaudu. BE-5.6 adapteri testandmed: `raw/maaamet-lod2/*.gml` (posList on N, E, H järjekorras, pinnad tüüpimata). Pythoni spike vajab `pip install laspy lazrs numpy scipy`.

2026-11-21 · BE-0.4 · BE-uurija · valmis → **M1 valmis**
Tehtud: ADR 0001 jaotised „Otsus“ ja „Tagajärjed“, staatus `accepted` (kasutaja kinnitas 21.11.2026). Valitud allikas: **Maa- ja Ruumiameti LOD2 3D-hoonemudelid** (`provider: "lod2-ee"`), imporditud meie andmebaasi, uuendus kord kvartalis. Aadressiotsing: In-ADS. Varuallikas: ALS/LiDAR pärast MVP-d. Käsitsi tee: `needs_manual_review`. Google Solar API-t ei kasutata. BE-0.2 ja BE-0.3 kinnitati koos ADR-iga.
Jäi: BE-0.1 testaadressid ootavad inimese ülevaatust ja Roofiti käsitsi mõõtmisi (INT-4.1). Kõik BE-0 tulemused on PR-is UPPS1/roofit.solar#2, mis on vaja merge'ida.
Järgmisele:
- BE-3.1: päris geokodeerija `GEOCODER=inads` (`inaadress.maaamet.ee/inaadress/gazetteer`), vastusest WGS84 punkt, `ads_oid` ja EHR-kood (`tunnus`).
- BE-3.3: `BuildingProvider` imporditud LOD2 jalajälgedest (EHR-koodiga). Vaja LOD2 importi (`data:import-lod2`, vt ADR „Tagajärjed“).
- BE-5.6: adapter `lod2-ee` — teljed N,E→E,N; pinnad normaali järgi; z maapinnast; samatasandiliste polügoonide liitmine; `OBSTACLES_UNKNOWN` alati; kvaliteet §4 järgi (enamasti `medium`). Testandmed `apps/api/test-data/raw/maaamet-lod2/`.
- FE (admin) ja pakkumise mall: litsentsiviide „Ehitiste 3D-mudelid: Maa- ja Ruumiamet, <aasta>“.

2026-11-21 · BE-5.1 · BE-geomeetria · ülevaatusel
Tehtud: `packages/roof-geometry`: tüübid (`RoofModel`, `Vec3` jt, lepingu tüübid re-eksporditud `@roofit/contracts`-ist), projektsioon `toLocal`/`toWgs84` (proj4, EPSG:3301), GeoJSON-i abifunktsioonid ja `facetToGeoJson`, mis annab CC-1 `vertexHeightsM`. 17 testi. Edasi-tagasi viga < 1 mm, tulemus klapib sõltumatu EPSG 9802 valemiga < 1 mm piires. README-s on avalik API.
Jäi: —
Järgmisele: BE-5.2 saab alustada. Tähelepanek: In-ADS-i `viitepunkt_l/_b` ja `viitepunkt_x/_y` erinevad üksteisest kuni ~0,5 m, seega need ei sobi millimeetri tasemel võrdluspunktiks. Uued sõltuvused: `proj4` 2.12.1, `@types/proj4`, `@roofit/contracts` (workspace), mistõttu muutus `pnpm-lock.yaml`. Küsimus Leadile: CC-1 nimetab „EHR-i LOD2 3D-kaksiku API-t“. Kui sellel on hoone kaupa päring, võib see ADR 0001 hulgiimpordi asendada. Palun kirjutage selle URL logisse.

2026-11-21 · BE-5.2 · BE-geomeetria · ülevaatusel
Tehtud: `measureFacet` (vähimruutude tasand → kalle, asimuut, ilmakaar, pindala plaanis ja kaldes, `planeRmsM`), `toContractFacet` (lepingu `Facet`), `GeometryError`. Testkatused `test/shapes/` (5 katust §6 järgi, Tartu koordinaatidel) ja analüütilised oodatavad väärtused `test/expected/*.json` (`generate.mjs`, ilma `src/`-ita). Kõigi 5 katuse kõik tahud klapivad täpsusega 0,01. 58 testi.
Jäi: —
Järgmisele: BE-5.3 (servad) — oodatavad serva pikkused on juba `expected/*.json` väljal `derived`. `l-shape-valley` kuju on nüüd määratud (README): 5 tahku, 2 neelu, F2 ja F3 on samatasandilised. Servade klassifitseerimine ei tohi nende vahele serva tekitada. Leadile (0.4 fixture'id): kasutage `test/shapes/index.ts` tippe ja `test/expected/*.json` väärtusi. Täiesti horisontaalse tahu `azimuthDeg` on 0.

2026-11-21 · BE-5.3 · BE-geomeetria · ülevaatusel
Tehtud: `classifyEdges` (ühisservad tolerantsiga 0,05 m, T-ristmike jagamine, kumerus tasandite järgi, §3.2 tüübid, 3D-pikkus), `toContractEdge` (lepingu `Edge`). Kõigi 5 testkatuse servad (tüüp, tahud, pikkus) klapivad analüütiliste väärtustega. Omaduspõhine test: iga tahu iga lõik on täpselt ühes servas. 86 testi.
Jäi: —
Järgmisele: BE-5.4 (rennid) — `eave` servad on `classifyEdges` väljundis koos `start`/`end` punktidega. Kokkulepped README-s: liblikkatuse horisontaalne nõgus serv = `valley`; ühe kaldega katuse ülemine horisontaalne serv = `wall`; samatasandilised ühise servaga tahud → `GeometryError` (BE-5.6 adapter peab need enne liitma). Ettepanek Leadile: lisada need kaks juhtu roof-measurements.md §3.2-sse.

2026-11-21 · BE-5.4 · BE-geomeetria · ülevaatusel
Tehtud: `computeTotals` (lepingu `RoofTotals`), `computeDrainage` (rennilõigud 0,2 m liitmisega, sise- ja välisnurgad pöörde märgi järgi, otsakorgid, lehtrid, torud, torude pikkus), `toContractDrainage`, `buildingHeights`, `DEFAULT_DRAINAGE_RULES`. Kõigi 5 testkatuse vihmaveesüsteem klapib analüütiliste väärtustega. Kontrollitud: gable 20 m / 2 lõiku / 4 korki / 2 toru; hip 1 suletud lõik / 4 välisnurka / 0 korki / 4 toru; L 1 sisenurk. 118 testi.
Jäi: —
Järgmisele: BE-5.5 — `measureRoof` paneb kokku `measureFacet` → `classifyEdges` → `computeTotals` + `computeDrainage`. `eaveHeightEstimated` tuleb `DrainageResult`-ist (→ `EAVE_HEIGHT_ESTIMATED`). Oletus: torude pikkus arvutatakse lõigu kaupa lõigu madalaima räästa kõrgusega. Ühel kõrgusel räästastega on tulemus sama mis §3.3-s. Ettepanek Leadile: täpsustada §3.3 vastavalt.

2026-11-21 · 0.4 · Lead (FE-meeskond) · valmis
Tehtud: `packages/contracts/fixtures/` (genereeritud, `pnpm --filter @roofit/contracts fixtures:build`): 6 mõõtmist + vaikepaigutust — 5 sünteetilist katust (§6) ja **`pilliroo-11`** (Pilliroo tn 11, päris EHR LOD2 → 4 tahku, 238 m² kaldes) —, 10 päringut kõigis olekutes, 10 aadressi, hoonekandidaadid, 2 toodet (`TODO(product-data)`), 2 töötajat. Fixture'id arvutab väike „fixture engine“ (`src/fixture-engine/`, domeenidokumendi §3 reeglid: tahud, servad, vihmavesi, paigutus, `simple` toodang). `pnpm contract:test`: Ajv valideerib kõik fixture'id lepingu vastu + §6 oodatud väärtused (gable: 92,4 m², hari 10, renn 20 m/2 lõiku/4 korki/2 toru; hip: 105,9 m², 4 nurgaharja, 1 suletud lõik, 4 välisnurka, 4 toru; L: neel + sisenurk; flat: FLAT_ROOF; korsten: vähem paneele). MSW handlerid `@roofit/contracts/mocks` katavad kõik 14 `operationId`-d (test), stsenaariumid `x-mock-scenario`/küpsis `mock_scenario` (happy, needs_manual, failed, slow, empty, errors), olekumasin queued (2 s) → measuring (6 s) → lõplik, mock-login `admin@roofit.test` / `password123`, „Arvuta uuesti“ arvutab paigutuse päriselt. Iga mocki vastus valideeritakse testis lepingu vastu. `pnpm contract:mock` (Prism :4010, kuulab 127.0.0.1).
Oletused: flat-15x10 servad on 2° kalde tõttu 10,006 m → renn 50,012 m → 6 toru (reegel `ceil(50,012/10)`). L-katuse täpsed väärtused on nüüd fixture'is (BE-5.2 kinnitab). Pilliroo räästa kõrgus = kaldtahkude madalaimate punktide keskmine (5,6 m).
Järgmisele: **BE-5.8** võrdleb `roof-geometry` tulemust `fixtures/measurements/*.json`-iga; lahknevused → contract-changes.md. FE-0.3 kasutab `@roofit/contracts/mocks` (msw on peerDependency).

2026-11-21 · 0.5 · Lead (FE-meeskond) · ülevaatusel
Tehtud: `docker-compose.yml` (postgres:16, kasutaja/parool/andmebaas `roofit`, healthcheck, volume), `pnpm db:up` (`docker compose up -d --wait`) / `pnpm db:down`. GitHub Actions `.github/workflows/ci.yml` (push `main`/`frontend` + PR): install (pnpm cache) → `contract:lint` → `contract:gen` + `git diff --exit-code` → `fixtures:build` + diff → `format:check` → `lint` → `typecheck` → `test` → `build`, Postgres service-konteineriga. PR-mall `.github/pull_request_template.md`. Kõik CI sammud kohapeal rohelised.
Jäi: `pnpm db:up` kohapeal kontrollimata (arvutis pole Dockerit); CI esimene jooks GitHubis kontrollimata kuni push'ini. CODEOWNERS jäi tegemata (GitHubi meeskondade kasutajanimed teadmata).
Järgmisele: backend saab `DATABASE_URL`-i `.env.example`-st; BE-2.1 migratsioonid jooksevad CI-s sama Postgresi vastu.

2026-11-21 · BE-5.5 · BE-geomeetria · ülevaatusel
Tehtud: `measureRoof` (lepingu `RoofMeasurement` ilma `id`/`measuredAt`), `repairRing` (dubleeritud tipud, teravikud → `GEOMETRY_REPAIRED`; iselõikuvus ja < 3 tippu → `GeometryError` tahu ID-ga), `linkObstacle` (suurim kattuvus), hoiatused `LOW_QUALITY_SOURCE`, `FLAT_ROOF`, `STEEP_FACET`, `SMALL_FACET`, `OBSTACLES_UNKNOWN`, `EAVE_HEIGHT_ESTIMATED`, `GEOMETRY_REPAIRED`, igaühe kohta test. `flat-15x10` annab `FLAT_ROOF`. 144 testi.
Jäi: —
Järgmisele: BE-5.6 (adapter `lod2-ee`) peab panema `obstaclesKnown: false` ja liitma samatasandilised polügoonid enne `measureRoof`-i. BE-5.7 (`layoutPanels`) võib alata. BE-6 jaoks: `GeometryError` → `GEOMETRY_INVALID`. `RoofModel` sai valikulised väljad `heightsKnown` ja `obstaclesKnown`, mõlemad vaikimisi `true`. `FLAT_ROOF`, `STEEP_FACET` ja `SMALL_FACET` hoiatused tulevad iga tahu kohta eraldi koos `facetId`-ga.

2026-11-21 · BE-5.6 · BE-geomeetria · ülevaatusel
Tehtud: adapter `lod2-ee` (`parseLod2CityGml`, `lod2ToRoofModel`): telgede vahetus N,E → E,N; pinnad liigitatakse normaali järgi; z maapinnast; samatasandiliste naaberpolügoonide liitmine; `capturedAt`/`quality` ADR-i ja §4 järgi; `obstaclesKnown: false`. Testandmed `test/fixtures/raw/lod2-ee/` (15 hoonet). 3 kohustuslikku hoonet mõõdetakse usutavalt: Võru tn 70 4 tahku / 267 m², Peetri 7 / 290 m², Sagadi 9 / 1049 m². 14/15 mõõdetakse, `mustakivi-tee-13` annab `GeometryError`-i. Vigane sisend → `GeometryError` (`code: GEOMETRY_INVALID`). 159 testi.
Päris andmete tõttu muudetud reeglid (README): serv on horisontaalne ka siis, kui kalle < 2°; räästas, mis on jalajäljest > 1 m sees, on `wall`; `GeometryError.code`.
Jäi: katkendlik räästas (Peetri) annab mitu lühikest rennilõiku; keerulised kaubanduskeskused lähevad käsitsi teele. Täpsus kontrollitakse INT-4-s.
Järgmisele: BE-6.1 päris provider: `lod2ToRoofModel(xml, { asOf: tänane kuupäev })` → `measureRoof` → `GeometryError` kaardistatakse `GEOMETRY_INVALID`-iks. BE-API import peab salvestama hoone `bldg:Building` CityGML-i (või sama sisuga JSON-i). Ettepanek Leadile: roof-measurements.md §3.2 ja §3.3 täiendada (horisontaalsuse kaldereegel, räästas ainult jalajälje ääres).

2026-11-21 · BE-5.7 · BE-geomeetria · ülevaatusel
Tehtud: `layoutPanels(model, product, input, options)` → lepingu `PanelLayout` ilma `id`/`createdAt` väljadeta. Iga tahk paigutatakse oma tasandil, servakaugused sõltuvad serva tüübist, takistuste ümber jäetakse vaba ala, proovitakse 10 × 10 nihet, väljajätmisreeglid kehtivad koos põhjusega, arvutatakse `kwp`. `simpleSpecificYield` annab §3.5 `simple` toodangu. `analyzeRoof` on `measureRoof`-i ja `layoutPanels`-i ühine analüüs. Testmooduliga 1,1 × 1,8 m / 400 Wp annab gable-10x8-30 analüütiliselt 16 paneeli; `gable-chimney` korstna ümber jääb 0,3 m vaba; põhjatahk on `NORTH_FACING`; 20 tahku 27 ms. 175 testi.
Jäi: `simple` toodangu suuna- ja kaldetegurid on ligikaudsed [vaikimisi] ja tuleb PVGIS-iga üle kontrollida. Moodulite vahe = 0 [kinnitada tooteandmetega].
Järgmisele: BE-6.3 (paigutuse API): `layoutPanels(model, product, params)`. PVGIS-i toodangu jaoks anna `options.specificYield` või arvuta `annualKwh` ümber ja pane `production.method = 'pvgis'`. Signatuur erineb backend.md-st (`layoutPanels(m, model, …)`): mõõtmist ei anta sisse, sest `analyzeRoof` arvutab selle sama mudeli põhjal ise, nii et mõõtmine ja paigutus ei saa erineda. BE-5.8 ootab Leadi 0.4.

2026-11-21 · BE-5.8 · BE-geomeetria · ülevaatusel
Tehtud: `pnpm --filter @roofit/roof-geometry fixtures:check` (`scripts/fixtures-check.ts`, tsx). Skript taastab fixture'ist `RoofModel`-i, arvutab `measureRoof`-i ja `layoutPanels`-i ning võrdleb neid `packages/contracts/fixtures/{measurements,layouts}`-iga. `flat-15x10`, `gable-10x8-30` ja `gable-chimney` klapivad täielikult. Parandasin oma kaks viga: torude arv ei tõuse koordinaatide ümardamise tõttu (1 cm tolerants); „räästas hoone sees → wall“ kehtib nüüd ainult jalajälje **sees** olevale **lame** tahu servale (varem kehtis ka üleulatusele ja kaldkatusele). 179 testi.
Jäi: ülejäänud lahknevused (toodangu tegurid, `eaveHeightM` määratlus, torude pikkus lõigu kaupa, `pilliroo-11` EHR-i jalajälg vs LOD2, 1 paneel) → **CC-2** contract-changes.md-s. Fixture'eid ei muutnud.
Järgmisele: Lead (FE-meeskond): palun vaadake CC-2 üle. Ettepanek on genereerida fixture'id `@roofit/roof-geometry`-ga, siis on `fixtures:check` roheline ja mockid annavad samad numbrid kui API. Pärast `git pull` tuleb käivitada `pnpm install` (muidu annab `@roofit/contracts` typecheck vea „Cannot find type definition file for 'node'“).

2026-11-21 · 0.5 · Lead (FE-meeskond) · valmis
Tehtud: CI läks GitHubis esimesel jooksul roheliseks (push `frontend`, PR UPPS1/roofit.solar#8).
Jäi: `pnpm db:up` kohapeal kontrollimata (arvutis pole Dockerit); CI Postgres-service töötab.

2026-11-21 · 0.6 · Lead (FE-meeskond) · valmis → **M0 valmis**
Tehtud: kaustastruktuur `.gitkeep`-iga — `apps/web/src/app/(public)`, `src/app/admin`, `src/features/customer`, `src/features/admin`, `src/components/ui` (`src/lib` oli olemas); `apps/api/src/modules`, `src/plugins`, `src/providers`, `src/jobs`, `test/`. `docs/decisions/README.md` (ADR-i reeglid, mall, nimekiri). AGENTS.md käsutabel kontrollitud: puuduvad käsud märgitud „(luuakse X)“ (`dev:web:mock` FE-0.3, `dev:worker` BE-4.2, `db:migrate`/`db:seed` BE-2.1/2.2, `e2e:mock` FE-0.5, `stack:up` INT-1.1, `e2e` INT-3.1), lisatud `fixtures:build` ja märkus pnpm-i PATH-i kohta. M0 kriteeriumid: leping lintitud, tüübid genereeritud, CI roheline, `dev:api` → `/health`, `dev:web` näitab lehte (`dev:web:mock` tuleb FE-0.3-s).
Jäi: „uus agent kirjeldab oma esimest sammu“ kontroll tegemata eraldi agendiga; käsitsi läbi käidud — FE-alus alustab FE-0.1-st, BE-API BE-1.1-st (mõlemad sõltuvad ainult 0.6-st).
Järgmisele: **FE-0 (FE-alus) ja BE-1 (BE-API) võivad alustada.** Faas 0.1–0.5 on `main`-is (PR UPPS1/roofit.solar#8 merge'itud); 0.6 tuleb järgmise PR-iga harust `frontend`.
2026-11-21 · BE-5.8 · BE-geomeetria · ülevaatusel
Tehtud: `pnpm --filter @roofit/roof-geometry fixtures:check` (`scripts/fixtures-check.ts`, tsx). Skript taastab fixture'ist `RoofModel`-i, arvutab `measureRoof`-i ja `layoutPanels`-i ning võrdleb neid `packages/contracts/fixtures/{measurements,layouts}`-iga. `flat-15x10`, `gable-10x8-30` ja `gable-chimney` klapivad täielikult. Parandasin oma kaks viga: torude arv ei tõuse koordinaatide ümardamise tõttu (1 cm tolerants); „räästas hoone sees → wall“ kehtib nüüd ainult jalajälje **sees** olevale **lame** tahu servale (varem kehtis ka üleulatusele ja kaldkatusele). 179 testi.
Jäi: ülejäänud lahknevused (toodangu tegurid, `eaveHeightM` määratlus, torude pikkus lõigu kaupa, `pilliroo-11` EHR-i jalajälg vs LOD2, 1 paneel) → **CC-2** contract-changes.md-s. Fixture'eid ei muutnud.
Järgmisele: Lead (FE-meeskond): palun vaadake CC-2 üle. Ettepanek on genereerida fixture'id `@roofit/roof-geometry`-ga, siis on `fixtures:check` roheline ja mockid annavad samad numbrid kui API. Pärast `git pull` tuleb käivitada `pnpm install` (muidu annab `@roofit/contracts` typecheck vea „Cannot find type definition file for 'node'“).

2026-11-21 · BE-1.1–1.4 · BE-API · ülevaatusel
Tehtud: `apps/api`:
- `config.ts`: Zod, vigane env → `ConfigError` loetleb kõik vead, server ei käivitu.
- `app.ts` (`buildApp`, testitav) ja `server.ts` (listen, graceful shutdown).
- pino logid koos `requestId`-ga (sissetulev `X-Request-Id` võetakse üle, kui on korrektne, ja tagastatakse vastuses); isikuandmete redaktsioon (`contact`, `email`, `password`, `phone`, `authorization`, `cookie`).
- `errors.ts`: `AppError` → `application/problem+json`, alamklassid `NotFound`/`Conflict`/`Upstream`/`Validation`/`TooManyRequests` (`Retry-After`)/`Unauthorized`/`BadRequest`; 404 tundmatutele marsruutidele; ootamatu viga → 500 ilma detailideta.
- `plugins/contract.ts`: marsruut registreeritakse `app.operation(operationId, handler)` kaudu, meetod ja tee tulevad `openapi.yaml`-ist. Päringu valideerimine (path, query koos teisendusega, body) ja vastuse valideerimine (`CONTRACT_VALIDATION`: testides `strict`, toodangus `warn`).
- Swagger UI `/docs` (staatiline, kõik 13 endpointi), toodangus välja lülitatud.
- `test/helpers/app.ts` (`buildTestApp` koos logide püüdmisega) ja `test/helpers/contract.ts` (`expectMatchesContract(res, operationId, status)`); `/health` lepingutest. 33 testi.
Jäi: CC-3 (login ja admin-nimekiri vajavad valideerimisvea vastust). `requests.http` lisatakse koos endpointidega (BE-3+).
Järgmisele: BE-2 (Prisma) — `DATABASE_URL` on configis valikuline, BE-2.1 teeb selle kohustuslikuks. Uus endpoint: `app.operation('<operationId>', handler)` mooduli `routes.ts`-is, registreeri see `app.ts`-is. Lepingutest: `expectMatchesContract`. Vigade valideerimisstaatus valitakse automaatselt: 422 → 400 → 404.

2026-11-21 · BE-2.1 · BE-API · töös (sessioon lõpeb, üleandmine)
Tehtud: `apps/api/prisma/schema.prisma` (6 mudelit, enumid, indeksid, JSONB lepingu kujul), `apps/api/prisma.config.ts` (Prisma 7), sõltuvused Prisma 7.10.1 + `@prisma/adapter-pg` + `@node-rs/argon2`. `prisma validate` ja `prisma generate` töötavad.
Jäi: init-migratsioon (`prisma migrate dev --name init` + osaline unikaalne indeks „üks kehtiv paigutus päringu kohta“), `db:*` skriptid, `src/db.ts`, `DATABASE_URL` kohustuslikuks. PR #12 (BE-1) on veel avatud.
Järgmisele: **loe `apps/api/HANDOFF.md`**: täpsed sammud, keskkonna seadistus (kohalik Postgres, `pnpm install`), lõksud ja avatud küsimused.


2026-11-21 · FE-0 · FE-alus (FE-meeskond) · valmis
Tehtud: **FE-0.1** kujundus — tokenid `apps/web/src/app/globals.css` (paper/surface/ink/line/graphite, Roofiti oranž `accent` #EE7623, AA-kontrastiga olekuvärvid), fondid `next/font`-iga (Inter Tight, Instrument Serif, IBM Plex Mono), 13 komponenti `src/components/ui` (Button, Input, Select, Checkbox, Card, Badge, Table, Tabs, Dialog, Toast, Spinner, EmptyState, ErrorState), stiilijuhend `docs/design/README.md` (eeskujud Roofit.Solar + Talsinki; 3D-vaade FE-6 järgib Talsinki paigutust: filtrid vasakul, mudel keskel, tabel paremal), näidisleht `/dev/ui` koos 3-veerulise eelvaatega Pilliroo fixture'iga. **FE-0.2** `src/lib/api.ts` (`api`, `unwrap`, `ApiError` väljavigade ja Retry-After'iga), `src/lib/query.tsx` (retry ainult 5xx/võrk, 401 admin-lehel → `/admin/login?next=`). **FE-0.3** `pnpm dev:web:mock`, MSW käivitub enne rakendust (`src/lib/mock/`), stsenaarium `?mock=` → küpsis `mock_scenario`, mock-tööriistariba. **FE-0.4** next-intl ilma lokaadiruutimiseta, `messages/et/{common,customer,admin}.json` (ilmakaared, servatüübid, olekud, hoiatused sõnastikust), tüübitud võtmed, `src/lib/format.ts`. **FE-0.5** Vitest + Testing Library + MSW node (16 testi), Playwright `e2e-mock/` + axe (3 testi, tõsiseid ligipääsetavuse vigu pole).
Oletused: rõhuvärv #EE7623 (Roofiti lehelt silma järgi), kuni bränd annab täpse väärtuse. `accent` taustal must tekst (valge ei läbi AA-d). et-EE grupeerib tuhandeid alates 5 kohast (1234, 12 345) — nii on CLDR-is. MSW serveribuildis alias `msw/browser: false` (next.config).
Jäi: Playwright ei jookse veel CI-s (vajab brauseri installi) → FE-9.3. CC-2 (BE-5.8 ettepanek genereerida fixture'id `roof-geometry`-ga) ootab Leadi otsust.
Järgmisele: FE-1 (FE-klient) ja FE-5 (FE-admin) võivad alustada. Andmed ainult TanStack Query hookidega `features/<x>/api/*.ts` (`useQuery({ queryFn: () => unwrap(api.GET(...)) })`), tekstid `messages/et/*.json`, numbrid `format.ts`. Komponendid `@/components/ui`, stiil `docs/design/README.md`.

2026-11-21 · CC-2 · Lead (FE-meeskond) · rakendatud
Tehtud: fixture'id genereerib nüüd `tools/fixtures` (`@roofit/fixture-builder`, `pnpm fixtures:build`) `@roofit/roof-geometry` funktsioonidega `measureRoof` ja `layoutPanels`; vana generaator ja mõõtmiskood eemaldati `packages/contracts`-ist. `pnpm fixtures:check`: 6 fixture'it, 0 lahknevust. `pilliroo-11` jalajälg on LOD2 põhjapinnast (räästa kõrgus 3,76 m, torude pikkus lõigu kaupa 33,24 m, renn 61,6 m, 74 paneeli nagu API-s). Domeenidokument: §1 `eaveHeightM` = madalaim räästas, §3.3 torude arv 1 cm tolerantsiga ja pikkus lõigu kaupa, §3.5 `simple` toodangu tabelid. CI: `fixtures:build` + diff ja `fixtures:check`. MSW „Arvuta uuesti“: samade parameetritega fixture'i paigutus, muudetud parameetritega lähend sama toodangutabeliga.
Oletused: fixture'ites on mõõdud 3 komakohaga, koordinaadid ja tippude kõrgused täpsusega (ümardamine muutis `pilliroo-11` F4 paneelide arvu). Leping v0.2.0 ei muutunud.
Järgmisele: **BE-geomeetria**: kui muudate `measureRoof`/`layoutPanels` tulemust, käivitage `pnpm fixtures:build` ja lisage fixture'ite muudatus samasse PR-i (CI kontrollib). `tools/fixtures` on Leadi oma, aga generaatori kasutamine on kõigile lubatud.

2026-11-21 · BE-2.1 · BE-API · ülevaatusel
Tehtud: init-migratsioon `apps/api/prisma/migrations/20261121144139_init` (6 tabelit, enumid, indeksid) koos käsitsi lisatud osalise unikaalse indeksiga `panel_layouts_one_current` („üks kehtiv paigutus päringu kohta“, Prisma ei oska seda skeemis väljendada; `prisma migrate dev` ei näe selles triivi). Skriptid: `apps/api` `db:migrate` (`migrate deploy`), `db:migrate:dev`, `db:generate`, `db:seed`, `postinstall: prisma generate`; juurest `pnpm db:migrate` ja `pnpm db:seed`. `src/db.ts`: `createDb(config)` → `PrismaClient` koos `PrismaPg` adapteriga, `DatabaseNotConfiguredError`. `DATABASE_URL` on nüüd kohustuslik, kui `NODE_ENV !== 'test'` (testid, mis andmebaasi ei kasuta, võivad selle jätta seadmata); `buildTestApp` annab vaikimisi `TEST_DATABASE_URL`-i (`roofit_test`, et kogemata päring ei satuks arenduse andmebaasi).
Kontroll: `dropdb` → `createdb` → `pnpm db:migrate` loob skeemi puhtale andmebaasile (tehtud kohalikul Postgresil). `pnpm lint`, `typecheck`, `test` (api 36), `format:check`, `build` rohelised.
Jäi: CI ei jooksuta migratsioone (`.github/**` on Integraatori oma) — **Integraatorile:** kaaluge `pnpm db:migrate` sammu CI-sse, Postgres-service on juba olemas. BE-2.3 testid seadistavad testandmebaasi ise `apps/api` seest, et CI muutmist mitte vajada.
Järgmisele: andmebaasiklient tuleb `src/db.ts`-st (`createDb(config)`), mitte otse `@prisma/client`-ist; genereeritud klient on `apps/api/src/generated/prisma` (gitis ei ole, `postinstall` loob selle). Pärast `git pull` käivita `pnpm install` ja `pnpm --filter @roofit/contracts build` (muidu api testid ei leia `@roofit/contracts` dist-i).

2026-11-21 · BE-2.2 · BE-API · ülevaatusel
Tehtud: `pnpm db:seed` (`apps/api/prisma/seed.ts` on õhuke sisend, loogika on `apps/api/src/seed.ts`-is, et see oleks typecheck'itud, lintitud ja testitav). Andmed tulevad lepingu fixture'itest (`packages/contracts/fixtures`), nii et FE mockid ja päris andmebaas näitavad samu numbreid: 2 toodet (`products.json`), 2 töötajat (`staff.json`) + admin env-ist (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, argon2id; kui pole seatud, jääb parool vahele koos hoiatusega), 10 päringut (`requests/*.json`, kõik olekud) koos 6 mõõtmise ja 6 paigutusega. `publicTokenHash = sha256(token)` failist `request-tokens.json` — **FE fixture-tokenid töötavad ka päris API vastu** (kontrollitud: `fixture-token-measured-gable-10x8-30` räsi leiab õige päringu). Nullitavad JSON-veerud kirjutatakse `Prisma.DbNull`-iga (päris SQL NULL, mitte JSON null).
Kontroll: puhas andmebaas → `pnpm db:migrate` → `pnpm db:seed` kaks korda: read ei kahekordistu (2/3/10/6/6 mõlemal korral), sest iga kirje on `upsert` unikaalse võtme järgi. 7 uut ühiktesti (`test/unit/seed.test.ts`) kontrollivad vastendust ja seda, et iga kirjutus on upsert unikaalse võtme järgi ning et tokenit ennast ei salvestata. `pnpm lint`, `typecheck`, `test` (api 43), `format:check` rohelised.
Jäi: fixture-töötajatel on parool, millele ükski sisend ei vasta (juhuslik argon2id-räsi) — **BE-7.1-le:** nad ei saa sisse logida enne, kui `SEED_ADMIN_EMAIL` annab ühele neist parooli. `apps/api/tsconfig.json` hõlmab nüüd ka `prisma/**/*.ts`.
Järgmisele: seemne saab kutsuda koodist (`seed(db, { email, password })` `src/seed.ts`-ist), mis sobib BE-2.3 testandmebaasi täitmiseks.

2026-11-21 · BE-2.3 · BE-API · ülevaatusel → **BE-2 valmis**
Tehtud: `src/modules/{roof-requests,products,auth}/{repo,mapper}.ts`.
- Mapperid: `toDetail` (`RoofRequestDetail`), `toListItem` (`RoofRequestListItem`, `kwp` kehtivast paigutusest), `toPublic` (`PublicRoofRequest`, `summary` mõõtmisest + kehtivast paigutusest, `summaryEnabled: false` → `null`), `toMeasurement`, `toLayout`, `toProduct`, `toStaffUser` (paroolirääsi DTO-sse ei satu).
- Repositooriumid: `findById`, `findByIdAndToken` (vale token = tundmatu ID, mõlemad → 404, BE-4.4), `list` (filtrid, otsing aadressi/nime/e-posti järgi, lehekülgede kaupa, `createdAt desc`), `countByEmailSince` (BE-4.5); tooted `listActive`/`findById`; `auth` kasutajad ja seansid (`createSession`, `findValidSession`, `deleteSession`, `deleteExpiredSessions`).
- `app.db` (`src/plugins/db.ts`) ja ühendus suletakse `onClose`-is; plugin registreeritakse ainult siis, kui `DATABASE_URL` on seatud.
- `Db` tüüp on nüüd `Prisma.TransactionClient`, nii et sama repositoorium töötab nii toodangus kui ka testi transaktsioonis; täisklient on `DbConnection`.
Testandmebaasi isolatsioon: **eraldi andmebaas `roofit_test`** (`TEST_DATABASE_URL`, muidu `DATABASE_URL` + `_test`). `test/global-setup.ts` loob selle, jooksutab `prisma migrate deploy` ja seemne üks kord jooksu kohta; kirjutavad testid käivad `withRollback`-is (transaktsioon võetakse alati tagasi), nii et testide järjekord ei loe ja arenduse andmebaasi ei puudutata.
Kontroll: 14 uut testi (`test/integration/roof-requests.repo.test.ts`) — iga seemnes olev päring vastendub kehtivaks DTO-ks kõigis kolmes kujus (kontroll lepingu skeemi vastu, `expectMatchesSchema` `test/helpers/contract.ts`-is). Kontrollitud, et `expectMatchesSchema` ka tegelikult vigu püüab (puuduv väli, vale tüüp). `dropdb roofit_test` → `pnpm --filter @roofit/api test` loob kõik nullist. `pnpm lint`, `typecheck`, `test` (api 57), `format:check`, `build` rohelised.
Jäi: **tähelepanu:** `pnpm --filter @roofit/api test` vajab nüüd töötavat Postgresit (CI-s on Postgres-service juba olemas ja `DATABASE_URL` seatud, nii et CI ei vaja muudatusi). Kui Postgres ei vasta, annab global setup selge veateate koos käivitusjuhisega.
Järgmisele: BE-3.1 (geokodeerija) ja BE-7.1 (autentimine) saavad alata — mõlemad sõltuvad BE-2.3-st, mis on nüüd valmis. Marsruudis: `createRoofRequestRepo(app.db)`. Teed tulevad lepingust: `app.operation('<operationId>', handler)`.

2026-11-21 · BE-2 · BE-API · main merge'itud harusse
Tehtud: `origin/main` (PR #12 BE-1 ja PR #13 FE-0 + CC-2) merge'itud harusse `claude/loving-einstein-kpzo3e`; STATUS.md logi konflikt lahendatud (mõlemad pooled alles). BE-1.1–1.4 märgitud `valmis` (PR #12 on merge'itud). Uute CC-2 fixture'ite vastu kontrollitud: fixture'ite kuju, ID-d ja tokenid ei muutunud (ainult väärtused), nii et seed ja BE-2.3 testid töötavad muutmata kujul — puhas andmebaas → `pnpm db:migrate` → `pnpm db:seed` kaks korda → 2/3/10/6/6. `pnpm lint`, `typecheck`, `test` (contracts 37, roof-geometry 179, web 16, api 57), `format:check`, `build`, `pnpm fixtures:check` rohelised.
Jäi (**Leadile, `packages/contracts` ja `tools/fixtures` on Teie omad — ma ei muutnud neid**): `pnpm fixtures:build` **ei ole selles keskkonnas determinismne**. Ilma ühegi koodimuudatuseta tekib 13 failis diff: laius- ja pikkuskraadi viimased 1–2 kohta erinevad (nt `58.350518754139266` → `58.35051875413928`), see on EPSG:3301 → WGS84 teisenduse (`proj4` 2.12.1) ujukomatulemus. Kontrollitud, et minu haru `packages/contracts`, `tools/fixtures` ja `packages/roof-geometry` on `origin/main`-iga baidihaaval identsed, seega on see juba `main`-is olemas ja sõltub keskkonnast (siin Node v22.23.5; CI `.nvmrc` ütleb ainult `22`). CI-s samm praegu läbib, sest fixture'id on genereeritud GitHubi runneril. **Risk:** kui runneri Node'i või CPU versioon muutub, läheb CI samm „Fixtures are up to date“ punaseks ilma ühegi sisulise muudatuseta. Ettepanek: ümarda genereeritud koordinaadid (nt 9 kohta, mis on ~0,1 mm) või kinnita Node'i täisversioon `.nvmrc`-s. `pnpm fixtures:check` ise on roheline (sellel on 1 cm tolerants).

2026-11-21 · BE-3.1–3.3 · BE-API · ülevaatusel
Tehtud: **GET /v1/addresses/search** ja **GET /v1/buildings** töötavad.
- `src/providers/geocoding/`: `GeocodingProvider`, `FixtureGeocoder` (`addresses.json`, diakriitikat eirav alamstringi otsing) ja päris `InAdsGeocoder` (In-ADS gazetteer, ajalõpp 3 s → `UPSTREAM_TIMEOUT`, vigane vastus → `UPSTREAM_ERROR`). Valik `GEOCODER=fixture|inads`.
- `src/providers/buildings/`: `BuildingProvider`, `FixtureBuildingProvider`. `distanceM` ja `containsAddressPoint` **arvutatakse päringupunkti suhtes** (ei kopeerita fixture'ist), EPSG:3301 meetrites `@roofit/roof-geometry` `toLocal`-iga; punkt hoone sees → `distanceM = 0`; sorteeritud kauguse järgi, raadiusest väljas kukub välja.
- `src/lib/cache.ts` (LRU + TTL 5 min) ja `src/lib/rate-limit.ts` (30/min/IP, `Retry-After`) — mõlemad protsessisisesed, sõltuvusi ei lisandunud. `apps/api` sõltub nüüd ka `@roofit/roof-geometry`-st (BE-6 vajab seda samuti).
- `buildApp`-il on uus valik `featureRoutes: false`: pluginate testid registreerivad oma käsitleja lepingu operatsioonile ja põrkaksid muidu päris marsruudiga.
Kontroll: 18 uut testi (9 provideritele, 9 endpointidele) — 200, tühi tulemus, 400 (puuduv/vigane parameeter), 429 koos `Retry-After`-iga, 502, vahemälu (korduv otsing kutsub allikat üks kord). `pnpm lint`, `typecheck`, `test` (api 75), `format:check`, `build` rohelised.
Jäi: päris `BuildingProvider` (LOD2) tuleb BE-6-ga koos CityGML impordiga; praegu tagastab `createBuildingProvider` alati fixture-allika. In-ADS-i pole päris võrgu vastu proovitud (ühiktestid kasutavad salvestatud vastust).

2026-11-21 · CI · BE-API · **main oli punane, parandatud** (PR #15)
Tehtud: kaks eraldi põhjust.
1. CI samm „Fixtures are up to date“ käivitas `pnpm --filter @roofit/roof-geometry build` enne, kui `@roofit/contracts` dist oli olemas → `TS2307: Cannot find module '@roofit/contracts'`. Lisatud `pnpm --filter @roofit/contracts build` ette.
2. Pärast seda jõudis CI `git diff --exit-code`-ni ja kukkus seal: `pnpm fixtures:build` **ei olnud determinismne** — EPSG:3301 → WGS84 pöördteisendus (`proj4`) annab eri masinatel doubli viimases 1–2 kohas erineva tulemuse (`58.36546840856875` siin, `...874` CI runneril). Parandus `tools/fixtures/src/build.ts`-is: massiivisisesed arvud (koordinaadid, tippude kõrgused) normaliseeritakse 11 kohani (`ARRAY_DECIMALS`). 1e-11 kraadi ≈ 1 µm — tuhat korda peenem kui ~1 mm, mille pärast kommentaar hoiatas (paneelide mahtumine), ja tuhat korda jämedam kui ~1e-14 müra. `fixtures:build` kaks korda järjest annab nüüd baidihaaval sama tulemuse; `pnpm fixtures:check` — 6 fixture'it, **0 lahknevust**; paneelide arvud ei muutunud (74 pilliroo-11, 16 gable-chimney).
Jäi: **Leadile ja Integraatorile:** puudutasin teie faile (`tools/fixtures/src/build.ts` + genereeritud `packages/contracts/fixtures`, 19 faili; `.github/workflows/ci.yml`) ainult sellepärast, et `main` oli punane ja blokeeris kõike — kasutaja andis selleks loa. Vaadake palun üle. Fixture'ite diff on puhtalt täpsuse normaliseerimine (nt `58.350567061031704` → `58.35056706103`), sisulisi väärtusi ei muudetud.

2026-11-21 · häkatoni plaan · FE-meeskond · kokku lepitud
Tehtud: 3 päeva plaan lisatud [frontend.md](frontend.md#häkatoni-plaan-3-päeva) lõppu ja ulatuse märge Frontendi tabeli alla. 1. päev (Faas 0) ja 2. päeva FE-0 on valmis.
Pärast häkatoni: FE-8.1 SVG-skeem, FE-8.3 CSV, FE-8.4 müügistaatus ja märkmed, FE-9.1–9.2 ligipääsetavuse ja vastupidavuse kõvendamine, FE-9.3 täielik E2E. Testid häkatonil: ainult `format.ts` ja üks Playwrighti läbimäng.
Järgmisele: FE-klient alustab FE-1-ga (2. päev), FE-admin FE-5-ga (3. päev). Demo: „Pilliroo tn 11“ → hoone → kokkuvõte → admin-vaates mõõdud ja 3D koos paneelidega, kõik mockidega.

2026-11-21 · FE-1.1–1.3 · FE-klient (FE-meeskond) · ülevaatusel
Tehtud: **FE-1.1** avaleht `/` (`src/app/(public)/page.tsx`): pealkiri, väärtuspakkumine, aadressivorm, „Kuidas see käib“ (3 sammu), dekoratiivne katuseplaan `RoofIllustration`; mobiilis (375 px) on nupp täislaiuses. Avalik layout ja päis `SiteHeader`, sammude riba `FlowSteps` (Aadress · Hoone · Kontakt · Tulemus). **FE-1.2** `AddressAutocomplete` (ARIA 1.2 combobox): viivitus 250 ms, vähemalt 3 märki, ↑/↓/Enter/Esc, olekud „laadib“, „tulemusi pole“ ja „viga“ (429 korral ooteajaga), olekuteade ekraanilugejale (`role="status"`), vananenud päringud tühistatakse (`signal`). 4 komponenditesti. **FE-1.3** `features/customer/flow-store.ts` (`useSyncExternalStore` + sessionStorage varundus, try/catch, loetud andmed valideeritakse), `useRequireAddress()` (ilma aadressita → `/`), leht `/paring/hoone` (sammu 2 kest: aadress ja link „Muuda aadressi“; kaart tuleb FE-2-s). Brauseris kontrollitud mock-režiimis: happy, empty, errors, slow; värskendus voo keskel säilitab aadressi; otse `/paring/hoone` → `/`. `pnpm --filter @roofit/web lint/typecheck/test/build` ja `format:check` rohelised.
Oletused: Enter ilma esiletõstetud valikuta valib esimese soovituse. Uus aadress tühjendab voo hilisemad valikud (`buildingId`). Avaleht kolis failist `src/app/page.tsx` faili `src/app/(public)/page.tsx` (0.2 kohatäide kustutatud).
Jäi: Playwrighti läbimäng tuleb pärast FE-4 (häkatoni plaan).
Järgmisele: **FE-2** (FE-klient): kaart tuleb `BuildingStep.tsx` kohatäite asemele, aadress on `useFlow().address` (`lat`/`lng`), valik `setBuilding(id | null)`. Uued voo lehed kasutavad `useRequireAddress()` ja `FlowSteps`. **Lead / FE-alus:** värskes kloonis annab `pnpm dev:web:mock` vea „Can't resolve '@roofit/contracts'“, kuni pakette pole ehitatud (`pnpm turbo run build --filter='@roofit/web^...'`). Ettepanek: `dev:web:mock` ehitab sõltuvused enne käivitamist.

2026-11-21 · FE-2.1–2.4 · FE-klient (FE-meeskond) · ülevaatusel
Tehtud: **FE-2.1** `features/customer/components/BuildingMap.tsx` (MapLibre GL 6.17.0, `next/dynamic` ilma SSR-ita). Aluskiht on Maa- ja Ruumiameti ortofoto (avalik WMTS `tiles.maaamet.ee`, kiht `foto`, GMC/EPSG:3857, suum ≤ 18, kuvatakse kuni 20-ni, CORS lubatud, võtit pole vaja). `NEXT_PUBLIC_BASEMAP_STYLE_URL` võib selle asendada (`.env.example` kommentaar uuendatud). Allikaviide „Ortofoto © Maa- ja Ruumiamet“, eestikeelsed juhtnupud, pööramine välja lülitatud, telefonis liigutatakse kaarti kahe sõrmega. Worker laetakse `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url))` kaudu (webpack väljastab faili, ka `next build`-is). **FE-2.2** `useBuildings` (`GET /v1/buildings`), jalajäljed kaardil (valitud: oranž täide ja joon), numbrimärgid hoone põhjanurgas (ei kata aadressipunkti), aadressipunkt, vaade mahutab kõik kandidaadid. Eelvalik `pickDefaultBuilding`: varasem valik → `containsAddressPoint` → lähim. Kaardi all on raadionuppudega nimekiri (sama number, pindala, kaugus), nii et valiku saab teha ka ilma kaardita. Olekud: laadib, 0 hoonet („Jätka ilma hooneta“), viga (uuesti proovimine + jätkamine ilma hooneta). **FE-2.3** „See on minu maja“ → `setBuilding(id)` → `/paring/kontakt`; „Minu maja pole kaardil“ → `setBuilding(null)` → kontaktileht teatega „mõõdame käsitsi“. `/paring/kontakt` on sammu 3 kest (FE-3 lisab vormi); ilma hooneotsuseta suunatakse tagasi `/paring/hoone`-le. **FE-2.4** telefonis on kaart täislaiuses ja nupud alumisel kinnisel ribal (mock-režiimis on riba kõrgem, et mock-märk lingi peale ei jääks). 4 ühiktesti (`pickDefaultBuilding`). Brauseris kontrollitud: Pilliroo 11 (2 hoonet, päris LOD2 jalajäljed ortofotol), Tamme 5 (3 hoonet), `empty`, `errors`; klõps kaardil ↔ nimekiri; mõlemad kinnitusteed salvestavad õige `buildingId`; tagasi tulles jääb varasem valik alles; 375 px. `pnpm --filter @roofit/web lint/typecheck/test` (24) ja `build`, `format:check` rohelised.
Oletused: kaardi ja nimekirja numbrid järgivad API järjekorda (kauguse järgi). Uus sõltuvus `maplibre-gl` lisati `apps/web/package.json`-i (FE-2.1 nõuab MapLibre't).
Jäi: Playwrighti test „aadress → hoone → kontakt“ tuleb häkatoni plaani järgi ühe läbimänguna pärast FE-4.
Järgmisele: **FE-3** (FE-klient): vorm tuleb `ContactStep.tsx` kohatäite asemele. Voo olekus on `address` ja `buildingId` (`string` või `null`). `null` tähendab, et saata tuleb `buildingId: null` ja kuvada käsitsi mõõtmise teade, mis on juba olemas. **Leadile (fixture'id):** `addresses.json`-is on Pilliroo tn 11 koordinaadid ümardatud 3 kohani (58.365, 24.572). Selle tõttu jääb aadressipunkt kaardil ~52 m majast lõunasse, kuigi `buildings.json` ütleb `containsAddressPoint: true`. Ettepanek: kasutada ADS-i täpseid koordinaate (hoone keskpunkt on umbes 58.36546, 24.57216). Sama ümardus on sünteetilistel Tartu aadressidel, aga need on niikuinii väljamõeldud.

2026-11-21 · FE-3.1–3.2 · FE-klient (FE-meeskond) · töös
Märkus: FE-2.3 on veel `ülevaatusel` (PR UPPS1/roofit.solar#17). Kasutaja palus FE-3-ga kohe jätkata. FE-3 ehitab samas harus `frontend` FE-2 koodi peale (reegli 3 erand, vt 0.1 logi), nii et FE-3 commit'id lähevad samasse PR-i, kui see on veel avatud.

2026-11-21 · FE-3.1–3.2 · FE-klient (FE-meeskond) · ülevaatusel
Tehtud: FE-2.1–2.4 on `valmis` (PR UPPS1/roofit.solar#17 merge'itud, CI roheline). **FE-3.1** `ContactForm.tsx`: nimi, e-post, telefon (valikuline), lisainfo (valikuline), nõusoleku märkeruut koos privaatsuslingiga (`NEXT_PUBLIC_PRIVACY_URL`; kui see puudub, on tekst ilma lingita). `CONSENT_TEXT_VERSION = 'privacy-2026-11'` (sama mis fixture'ites). Valideerimine: react-hook-form 7.91.0 + zod 4.6.7 (sama versioon mis `apps/api`-s) + @hookform/resolvers 7.0.3, piirangud lepingust (`contact-form.ts`). Veateated on välja juures (`aria-invalid`, `aria-describedby`), fookus läheb esimesele vigasele väljale, tekstid on `customer.contact.errors.*`-is. Peidetud honeypot `website` on ekraanilt väljas, `aria-hidden` ja `tabIndex=-1`; tühja välja ei saadeta. `Textarea` on `features/customer/components`-is (tõstetakse `ui`-sse, kui admin seda vajab). **FE-3.2** `useCreateRoofRequest` (`POST /v1/roof-requests`). 202 → `{ id, publicToken }` salvestatakse voo olekusse (`submitted`, sessionStorage) ja URL-i, seejärel suunatakse `/paring/{id}?token=…` lehele. 422 → serveri teated vormi väljade juurde (`contact.email` → E-post jne), tundmatud väljad kuvatakse nupu kohal. 429 → „Proovi uuesti N sekundi pärast“ (`Retry-After`). Võrgu- ja muud vead → üldine teade. Topeltsaatmist takistab ref + nupu laadimisolek; kui päring on juba saadetud, näitab kontaktileht „Päring on juba saadetud“ ja linki staatuse lehele. Uus hoone või aadress unustab varasema saatmise. `/paring/[id]` on sammu 4 kest (`StatusStep.tsx`, `robots: noindex`); FE-4 lisab sinna olekupäringu. 4 komponenditesti: kliendipoolne valideerimine (päringut ei tehta), 202 (topeltklõps → 1 päring, keha vastab lepingule, `website` puudub), 422, 429. Brauseris kontrollitud: tühi vorm → vead ja fookus; Pilliroo 11 → 202 → staatuse leht; tagasi → „juba saadetud“; `?mock=errors` → 429 teade; 375 px ilma horisontaalse kerimiseta. `pnpm --filter @roofit/web lint/typecheck/test` (28), `build` ja `format:check` rohelised.
Oletused: lisainfo ja telefon on valikulised (leping lubab `null`-i). Telefonis on lubatud ainult numbrid, tühikud ja `+ ( ) -`. Kõigi väljade väärtustelt eemaldatakse algus- ja lõputühikud.
Jäi: Playwrighti läbimäng tuleb pärast FE-4.
Järgmisele: **FE-4** (FE-klient): `StatusStep.tsx` saab `requestId` ja `token` (URL-ist; varuks on voo olekus `submitted.publicToken`). Päring: `GET /v1/roof-requests/{id}?token=`. Mock: queued 2 s → measuring 6 s → lõplik olek (stsenaarium küpsisest). Lõppolekute tekstid on `customer.status.*` all.

2026-11-21 · FE-4.1–4.2 · FE-klient (FE-meeskond) · töös
Märkus: FE-3.2 on veel `ülevaatusel` (PR UPPS1/roofit.solar#18). Kasutaja palus FE-4-ga kohe jätkata. Töö käib samas harus `frontend` FE-3 peal, nii et commit'id lähevad PR-i #18, kui see on veel avatud.

2026-11-21 · FE-4.1–4.2 · FE-klient (FE-meeskond) · ülevaatusel
Tehtud: FE-3.1–3.2 on `valmis` (PR UPPS1/roofit.solar#18 merge'itud, CI roheline). **FE-4.1** `api/request-status.ts` `useRequestStatus(id, token)`: `GET /v1/roof-requests/{id}?token=` iga 3 s järel, kuni olek on lõplik (`measured`, `needs_manual_review`, `failed`) või lehe avamisest on möödunud 2 min. 404-t ei proovita uuesti. Token tuleb URL-ist, varuks voo olekust (`submitted`, sama ID korral). Pärast 2 min kuvatakse „Võtab tavapärasest kauem … saadame tulemuse e-postiga“ ja nupp „Kontrolli uuesti“. **FE-4.2** `StatusStep.tsx`: `queued`/`measuring` → sammud „Leiame hoone · Mõõdame katust · Paigutame paneelid“ (aktiivne samm pulseerib ainult siis, kui `prefers-reduced-motion` seda lubab; ekraanilugejale „valmis/käib/ootel“). `measured` → 5 kokkuvõttekaarti (katuse pindala, sobiv pind, paneelid, kWp, aastane toodang; `format.ts`), märge hinnangulisuse kohta ja „Roofiti meeskond võtab ühendust“. Kui `summary: null`, kuvatakse ainult kinnitus. `needs_manual_review` → rahustav tekst; `failed` → vabandus; 404 või token puudub → „Päringut ei leitud“ + „Alusta uuesti“. Võrguviga → uuesti proovimine. Oleku muutused loetakse ekraanilugejale ette (`aria-live`). Lehel on `noindex` ja `referrer: no-referrer`, sest token on URL-is. 5 komponenditesti: measured (eesti numbrivorming), needs_manual + failed, vale token → 404, päringud lõppevad lõpliku oleku korral (täpselt 3 päringut), 2 min aken (lühendatud) → teade ja päringud lõppevad. Taimerite asemel on intervall ja aken testis lühendatud (`pollOptions`), sest MSW + võltstaimerid on ebausaldusväärsed. Brauseris kontrollitud **kogu demo lugu**: „Pilliroo tn 11“ → hoone 1 → kontakt → saatmine → „Mõõdame…“ (queued → measuring) → „Sinu katus on mõõdetud“ (74 paneeli, 13,32 kWp, 11 443 kWh). Pärast lõplikku olekut uusi päringuid ei tehta. Fixture-lingid `needs_manual_review`, `failed` ja vale token kontrollitud, 375 px ilma horisontaalse kerimiseta. `pnpm --filter @roofit/web lint/typecheck/test` (33), `build` ja `format:check` rohelised.
Oletused: 2 minuti aken loetakse lehe avamisest, mitte päringu `createdAt`-ist. `measuring` olekus on aktiivne samm „Mõõdame katust“; eraldi paneelide sammu leping ei näita, seega seda ei teeselda.
Jäi: Playwrighti läbimäng (häkatoni plaani ainus E2E) — selles masinas pole Playwrighti brausereid, need tuleb enne alla laadida (`pnpm --filter @roofit/web exec playwright install chromium`).
Järgmisele: kliendi voog (2. päev) on valmis. **FE-admin** saab alustada FE-5-ga (3. päev). **Leadile (mockid):** MSW pood on brauseri mälus, nii et brauseris loodud päring kaob lehe täielikul värskendamisel ja staatuse leht näitab siis „Päringut ei leitud“ (fixture-päringud töötavad alati). Demol ära värskenda staatuse lehte või kasuta fixture-linki. Ettepanek: hoida mock-poodi sessionStorage'is.

2026-11-21 · FE-6.1–6.3 · FE-admin (FE-meeskond) · töös
Otsus (kasutaja): **FE-5 (sisselogimine ja päringute nimekiri) jääb praegu vahele**, kohe tehakse FE-6. FE-6.1 sõltub FE-5.2-st, sõltuvusest loobuti kasutaja otsusel. Seni kui FE-5 puudub, logib admin-osa **ainult mock-režiimis** automaatselt sisse mocki testkontoga (`MOCK_LOGIN` `@roofit/contracts/mocks`-ist, laaditakse dünaamiliselt, toodangusse ei jõua), märgitud `TODO(FE-5)`. Päris API vastu suunatakse 401 korral `/admin/login`-ile, mida veel pole. FE-6 sisaldab häkatoni plaani järgi ka 3D-vahelehte (prototüüp `docs/prototypes/pilliroo-3d/`). Töö käib harus `frontend`; PR #19 (FE-4) on veel avatud.

2026-11-21 · BE-4.1–4.5 · BE-API · ülevaatusel → **kliendi voog töötab otsast lõpuni**
Tehtud: **POST /v1/roof-requests** ja **GET /v1/roof-requests/{id}?token=** töötavad, mõõtmine käib taustal.
- BE-4.1: `publicToken` = 32 juhuslikku baiti base64url (43 märki), salvestatakse ainult sha256-räsi. Honeypot `website` täidetud → 202 võltsitud ID-ga ja **midagi ei salvestata**. Nõusolek salvestatakse `acceptedAt`-iga.
- BE-4.2: `Queue` liides kahe teostusega — `InlineQueue` (`WORKER_INLINE=true`, arendus ja testid) ja `PgBossQueue` (pg-boss 12.38.2, 3 korduskatset eksponentsiaalse viivitusega, 120 s ajalõpp). Worker eraldi protsessina: `pnpm dev:worker` (`src/worker.ts`). Töö sisu on praegu fixture-põhine (`FixtureRoofDataProvider`), päris LOD2 tuleb BE-6.1-s.
- BE-4.3: `transition(status, event)` puhas funktsioon, lubamatu üleminek → `ConflictError`. Töö jätab vahele päringu, mis pole `queued` — korduvkohaletoimetamine ei mõõda teist korda.
- BE-4.4: vale token ja tundmatu ID on eristamatud (mõlemad 404, mitte 401). `summary` tuleb mõõtmisest + kehtivast paigutusest; `PUBLIC_SUMMARY_ENABLED=false` → `null`. Kontaktandmeid avalik vastus ei sisalda (testitud).
- BE-4.5: 5 päringut/h/IP, 3 päringut ööpäevas e-posti kohta (mõlemad `Retry-After`-iga), keha limiit 16 kB → 413.
Kontroll: **päris server päris andmebaasi vastu** — aadressiotsing → hooned (`fixture-bld-gable-10x8-30` dist=0 m, contains=true) → POST → mõõdetud → staatuseleht `92,376 m², 19 paneeli, 3,42 kWp, 3249 kWh`; vale token → 404. Sama ka pg-boss režiimis: POST → töö Postgresis, päring `queued`, worker käivitatud → `measured` (Pilliroo 11: `238,277 m², 74 paneeli, 13,32 kWp`). 26 uut testi (api kokku 101). `pnpm lint`, `typecheck`, `test`, `format:check`, `build` rohelised.
Leitud ja parandatud käigu pealt:
- **pg-boss 12 ei saada tööd järjekorda, mida pole loodud.** API avaldab `measure-roof`-i, aga ei registreeri sellele töötajat (seda teeb eraldi protsess), nii et `POST` vastas 500 `PGBOSS_QUEUE_NOT_FOUND`. Parandus: `publish` loob järjekorra (vahemällu salvestatud `createQueue`). Regressioonitest `test/integration/pg-boss-queue.test.ts` kasutab iga käivitusega uut järjekorra nime (vana nimi varjaks vea) — kontrollitud, et ilma paranduseta test **kukub**.
- **`pnpm dev:api` ei käivitunud enam**, sest BE-2.1 tegi `DATABASE_URL` kohustuslikuks, aga server ei lugenud `.env`-i (seda tegi ainult `prisma.config.ts`). `server.ts` ja `worker.ts` laevad nüüd juur-`.env`-i `process.loadEnvFile`-iga; keskkonnas juba olemasolevad väärtused jäävad peale.
Jäi: mõõtmise sisu on fixture-põhine — päris LOD2 (BE-6.1) annab alles päris katused. `GET /v1/products` (BE-6.3) ja admin (BE-7) on tegemata, seega admin-vaadet veel pole.
Järgmisele: FE saab kliendi voo päris API vastu tööle juba praegu: `pnpm db:migrate && pnpm db:seed`, siis `WORKER_INLINE=true pnpm dev:api` (worker samas protsessis, eraldi `pnpm dev:worker` pole vaja).

2026-11-21 · INT · BE-API · kliendi voog töötab FE + BE koos (käsitsi kontrollitud)
Tehtud: `origin/main` (FE-1–FE-3) merge'itud harusse; kogu klienditeekond läbitud **päris brauseris päris API vastu** (Playwright, `WORKER_INLINE=true pnpm dev:api` + `pnpm dev:web`, mock väljas):
`/` aadressiotsing → soovitused tulevad `GET /v1/addresses/search`-ist · `/paring/hoone` hooned tulevad `GET /v1/buildings`-ist (Hoone 1 63,0 m² / 35,9 m, Hoone 2 80,0 m² / 44,9 m) · `/paring/kontakt` → `POST /v1/roof-requests` 202 · suunamine `/paring/{id}?token=…`. Backend mõõtis töö ära: API tagastab `measured` + `summary` (92,376 m², 19 paneeli, 3,42 kWp, 3249 kWh) ja DB-s on `fixture-bld-gable-10x8-30`. Brauseri konsoolis vigu ei olnud.
Jäi (**FE-kliendile, teie rida FE-4.1/4.2 on `töös`**): staatuselehel on „Mõõtmise seis“ veel tühi raam — päring ja olekuvaated on tegemata, kuigi API annab juba kõik andmed. Testi `GET /v1/roof-requests/{id}?token=` vastuse vastu.
Jäi (**Leadile, `packages/contracts/fixtures/addresses.json` on teie oma**): aadresside koordinaadid on ümardatud 3 kohani (~100 m). Seetõttu ei ole aadressipunkt üheski hoones sees (`containsAddressPoint` on UI-s alati `false`) ja automaatselt valitakse **naaberhoone 63 m²**, mitte päris maja 80 m². Ettepanek: anda `addresses.json`-i koordinaadid sama täpsusega kui hoonete jalajäljed (nt `fixture-addr-1` → 58.3506 / 26.7164), siis valib UI õige hoone ja `distanceM = 0` tee saab ka demos nähtavaks.

2026-11-21 · testid Windowsis ja Node 24-ga · kasutaja + Claude · valmis
Tehtud: kogu `main` (FE-4 + BE-4, PR-id #19 ja #20) käivitatud kohalikus masinas (Windows, Node 24) päris API ja andmebaasiga; kliendi voog kontrollitud brauseris otsast lõpuni: aadress → hoone → kontakt → `measured` (92,4 m², 19 paneeli, 3,42 kWp, 3249 kWh).
Parandatud testides (rakenduse kood muutmata; testid ei käivitunud Windowsis ja Node 24-ga): `apps/api/test/global-setup.ts` käivitab Prisma CLI otse Node'iga (Windowsis ei saa `npx`-i ilma shellita käivitada ja `URL.pathname` ei ole kehtiv kaust). `apps/api/test/helpers/app.ts` kasutab sama `testDatabaseUrl()`-i nagu global setup (enne oli port 5432 kõvakodeeritud, `TEST_DATABASE_URL` ei mõjunud). `apps/web/test/jsdom-environment.ts`: jsdom Node'i `AbortController`-iga, sest Node 24 `fetch` ei võta jsdom-i `AbortSignal`-i vastu (iga React Query päring kukkus enne MSW-d läbi). **Omanikud (BE-API, FE-alus): palun vaadake üle.**
Kontroll: `format:check`, `lint`, `typecheck`, `contract:lint`, `fixtures:check` ja kõik testid (contracts 37, roof-geometry 179, web 33, api 101) rohelised.

2026-11-21 · FE-6.1–6.3 + 3D · FE-admin (FE-meeskond) · ülevaatusel
Tehtud: FE-4.1–4.2 on `valmis` (PR UPPS1/roofit.solar#19 merge'itud, CI roheline). **FE-6.1** `/admin/paringud/[id]` (`features/admin/components/RequestDetail.tsx`): päises aadress, klient (e-post/telefon lingina), saabumise aeg, andmeallikas + kvaliteedi Badge + mõõtmise aeg, hoone ID, kliendi lisainfo, mõõtmise ja müügi oleku Badge'id. Olekuribad: `queued`/`measuring` (päring iga 5 s järel), `needs_manual_review`/`failed` koos `measurementError` koodi (i18n) ja teatega; 404 ja laadimisviga. Vahelehed **Kaart · 3D · Mõõdud**, „Paigutus“ (FE-7) ja „Aruanne“ (FE-8.2) on märgiga „tulekul“ ja välja lülitatud. Valitud tahk on kõigil vahelehtedel ühine. Admin-layout (`src/app/admin/layout.tsx`, `noindex`). **FE-6.2** `RoofMap.tsx` (SVG, põhi üleval): tahud koos ID-ga, servad tüübi järgi värvi **ja** joonestiiliga (hari pidev, nurgahari punktiir, neel sinine, räästas oranž, otsaserv kriipsjoon, seinaliide kriips-punkt), takistused viirutatult, paneelid. Kihtide lülitid, legend koos pikkustega tüübi kaupa, hover-tooltip (serva pikkus; tahu pindala ja kalle), tahk on klaviatuuriga valitav (Enter/tühik). **FE-6.3** `MeasurementTables.tsx`: kokkuvõte, servade pikkused tüübi kaupa, katusetahud (plaanis, kaldes, kalle, asimuut, ilmakaar), vihmaveesüsteem (renn, torud ja nende kogupikkus, lehtrid, otsakorgid, sise- ja välisnurgad, räästa kõrgus + „hinnanguline“, harja kõrgus, rennilõigud, reeglid), takistused, hoiatused (tahu link valib tahu). **3D** (häkatoni plaan) `Roof3D.tsx` (three.js 0.187.0, laaditakse alles 3D-vahelehel): prototüüp on ehitatud lepingu põhjal — tahud `polygon` + `vertexHeightsM` (CC-1), seinad iga välisserva alla, paneelid oma tahu tasandil, servad tüübi värviga, maapind, varjud, põhjanool, vaade kagust. Pööramine ja suumimine, klõps valib tahu (sünkroonis tabeliga). Kõrgusteta mõõtmise korral kuvatakse teade. **FE-5 asendus (ainult mock):** `MockSession.tsx` logib mocki testkontoga sisse (`TODO(FE-5)`). 12 testi: kõik 10 fixture-päringut avanevad vigadeta; `gable-10x8-30` tabelid vastavad §6-le (92,4 m², hari 10,0 m, renn 20,0 m, 4 otsakorki, 2 toru); `hip-12x8-25` kaardil 4 tahku, 1 hari, 4 nurgaharja, kaardi valik jõuab tabelisse. Brauseris kontrollitud: Pilliroo 11 kaart, 3D ja tabelid; hip, gable-chimney (korsten), L-katus 3D-s; measuring, needs_manual, failed, tundmatu ID. `pnpm --filter @roofit/web lint/typecheck/test` (45), `build` ja `format:check` rohelised. Admin-lehe JS 10 kB (three.js eraldi tükis).
Oletused: joonistamiseks kasutatakse lokaalset meetrilist tasandit (`plan-geometry.ts`, viga < 1 % maja ulatuses); kõik numbrid tulevad API-st. Paneelide kiht on juba kaardil, sest andmed on detailis olemas; FE-7.2 lisab paigutuse tabeli ja parameetrid.
Jäi: FE-5 (sisselogimine, päringute nimekiri) — ilma selleta tuleb detailvaade avada otse URL-iga `/admin/paringud/{id}`. Brauseris loodud päring kaob mocki täisvärskendusel, seega demol kasuta Pilliroo fixture'it `/admin/paringud/435acb8b-8214-424d-a053-dd3ddaf5fb43`. Playwrighti läbimäng on endiselt tegemata.
Järgmisele: **FE-7** (paigutuse parameetrid, „Arvuta uuesti“, paigutuse tabel) saab alustada: vaheleht „Paigutus“ on `RequestDetail.tsx`-is välja lülitatud, valik `selected`/`select` on samas failis, `RoofMap` toetab `layers.panels`. 3D uueneb uue `layout`-iga automaatselt.

2026-11-21 · FE-7.1–7.2 · FE-admin (FE-meeskond) · töös
Märkus: FE-6.3 on veel `ülevaatusel` (PR UPPS1/roofit.solar#21). Kasutaja palus FE-7-ga kohe jätkata. Töö käib samas harus `frontend` FE-6 peal, nii et commit'id lähevad PR-i #21, kui see on veel avatud. `main` (testide parandused Windowsi ja Node 24 jaoks) on harusse merge'itud, STATUS.md logist on mõlemad pooled alles.

2026-11-21 · FE-7.1–7.2 · FE-admin (FE-meeskond) · ülevaatusel
Tehtud: FE-6.1–6.3 on `valmis` (PR UPPS1/roofit.solar#21 merge'itud). Vaheleht **Paigutus** (`features/admin/components/LayoutTab.tsx`). **FE-7.1** parameetrite vorm (`layout-form.ts`, react-hook-form + zod, piirangud lepingust): paneel (`GET /v1/products`, `useProducts`), 5 servakaugust (0–3 m, koma või punkt kümnendmärgina), paigaldussuund (piki või risti kallet), väikseim tahk (m²), tahkude valik (automaatne või käsitsi märkeruutudega; automaatse väljalülitamisel valitakse eeltäiteks praegu kaasatud tahud). Algväärtused tulevad kehtiva paigutuse `params`-ist või lepingu vaikeväärtustest. „Arvuta uuesti“ → `POST /v1/admin/roof-requests/{id}/layout` (`useRecomputeLayout`). Vastus kirjutatakse otse detaili päringu vahemällu, nii et kaart, 3D ja tabelid uuenevad ilma lehte värskendamata. Laadimisolek, teade õnnestumise kohta, muudatuste märge („Parameetrid on muutunud“). 409 → põhjus, 422 → serveri teated väljade juurde (`setbacks.eaveM` → Räästas jne). **FE-7.2** kokkuvõte (paneelid, tipuvõimsus, aastane toodang, sobiv pind), `RoofMap` koos paneelidega, tabel tahkude kaupa (kaasatud või välistatud koos põhjusega, paneelid, kWp, kWh; rida valib tahu), toodangu arvutuse meetod ja eeldused. 3 testi: ümberarvutus (16 → vähem paneele, ilma lehte laadimata), piirangud enne saatmist (5 m → viga, päringut ei tehta), 409. Brauseris kontrollitud: `gable-chimney` korstna ümber on vaba ala kaardil näha; takistuste servakaugus 0,3 → 1,0 m → 16 → 13 paneeli (kaart ja tabel uuenesid); Pilliroo 11 paneel 180 → 210 W → 66 paneeli, 13,86 kWp, ka 3D-s; vigane väärtus → „Lubatud on 0–3 m.“ `pnpm --filter @roofit/web lint/typecheck/test` (48), `build` ja `format:check` rohelised. `apps/web/HANDOFF.md` §1 FE-6/FE-7 read uuendatud.
Oletused: `along_slope` = „Piki kallet“, `across_slope` = „Risti kallet“. Mock arvutab muudetud parameetritega paigutuse ligikaudselt (fixture'i paigutus tuleb ainult samade parameetritega). Päris arvutuse teeb BE-6.3.
Jäi: admin töötab ainult mockidega, kuni BE-7 (admin-API) ja FE-5 on tehtud.
Järgmisele: **FE-8.2** (prinditav aruanne) saab alustada: vaheleht „Aruanne“ on `RequestDetail.tsx`-is veel välja lülitatud. Aruande jaoks on andmed `RoofRequestDetail`-is (`measurement`, `layout`), tabelid `MeasurementTables.tsx`-is ja paigutuse tabel `LayoutTab.tsx`-is.

2026-11-21 · demo: vaate lüliti Admin | Klient · kasutaja + Claude · valmis
Tehtud (kasutaja soov): päises on mock-režiimis lüliti **Admin | Klient** (`apps/web/src/features/demo/ViewSwitcher.tsx`), admin-päises kirja „Admin“ ja kliendi päises „ET“ asemel. Admini detaililehelt viib „Klient“ **sama päringu** kliendi staatuselehele (token fixture'ist `request-tokens.json`, dünaamiline import), kliendi staatuselehelt „Admin“ sama päringu admin-vaatesse. Muudel lehtedel: „Admin“ → Pilliroo demopäring, „Klient“ → avaleht. Väljaspool mock-režiimi lülitit pole (päris klient ei näe admini linki), päised on nagu enne. Tekstid `common.viewSwitcher`.
Muudetud teiste rollide failid (palun vaadake üle): `src/app/admin/layout.tsx` (FE-admin), `src/features/customer/components/SiteHeader.tsx` (FE-klient), `messages/et/common.json` (FE-alus).
Kontroll: lint, typecheck, format, build ja kõik testid (web 52, sh 4 uut) rohelised; klõpsitud läbi Chrome'is.

2026-11-21 · FE-6 täiendus: 3D mõõtmine · FE-admin (FE-meeskond) · töös
FE-7.1–7.2 on `valmis` (PR UPPS1/roofit.solar#22 merge'itud). Kasutaja soov: admin-vaate 3D-mudelil peab saama mõõta punktist punkti. Töös `apps/web/src/features/admin/components/Roof3D.tsx`, `RequestDetail.tsx` (3D-vaheleht), `plan-geometry.ts` ja `messages/et/admin.json` (`view3d.*`) — palun ärge neid praegu muutke. Haru `frontend`.

2026-11-21 · FE-6 täiendus: 3D mõõtmine · FE-admin (FE-meeskond) · ülevaatusel
Tehtud: admin-vaate 3D-vahelehel on **mõõtmine punktist punkti** (`Roof3D.tsx`, `MeasurePanel.tsx`). Nupp „Mõõda punktist punkti“ lülitab klõpsud mõõtmisele: esimene klõps paneb alguspunkti, hiire liikumisel on näha joon ja jooksev pikkus, teine klõps lõpetab mõõtmise. Kursor haakub 14 px raadiuses katuse nurkadesse ja nende alla maapinnale (seina jalam), muidu võetakse punkt katuselt, seinalt või maapinnalt. Esc katkestab poolelioleva mõõtmise. Mõõtmised on mudelil nummerdatud siltidena ja nähtavad igast nurgast. Paneelis on iga mõõtmise kogupikkus, horisontaalne osa ja kõrgusvahe, kustutamine ükshaaval ja „Tühjenda“. Mõõtmine väljas → klõps valib jälle tahu. Mõõtmised säilivad vahelehtede vahetamisel. Täpsus: lokaalne projektsioon kasutab nüüd WGS84 ellipsoidi kraadipikkusi (varem sfääri konstant, viga kuni 0,2 %). Test kontrollib, et 3D-raamistikus mõõdetud iga serv klapib API `lengthM`-iga (EPSG:3301) 1 cm + 0,05 % piires (gable, hip, L, pilliroo-11). **Parandatud viga (FE-6):** samas plaanipunktis võib olla kaks kõrgust (madal katus vastu kõrgemat seina). Varem joonistati serv E1 (Pilliroo) 0,77 m valel kõrgusel. Nüüd võetakse serva kõrgused serva enda tahkudelt (`heightLookup`). Brauseris kontrollitud Pilliroo 11 peal: hari 14,6 m (= API), räästanurga kõrgus 5,9 m (= F2 `vertexHeightsM` 5,91), seina jalam 19,3 m; kustutamine, Esc, väljalülitamine, vahelehe vahetus. 8 uut testi (geomeetria 6, paneel 2), kokku 60. `pnpm --filter @roofit/web lint/typecheck/test`, `build` ja `format:check` rohelised.
Oletused: pikkused on ümardatud 0,1 m-ni (§2). Mõõdetakse mudelil, mis on ehitatud API andmetest (LOD2), mitte ortofotolt.
Järgmisele: mõõtmised on ainult brauseri mälus (lehe värskendamisel kaovad). Kui neid on vaja salvestada või aruandesse viia (FE-8.2), on vaja lepingu muudatust.
2026-11-21 · BE-6.1 · BE-API (sessioon sweet-davinci) · ülevaatusel → **päris LOD2 mõõtmine töötab**
Tehtud:
- `lod2_buildings` tabel (migratsioon `lod2_buildings`; osaline indeks `panel_layouts_one_current` jäi alles) ja import `pnpm --filter @roofit/api data:import-lod2 <file.gml>`. Import loeb CityGML-i voona ja on idempotentne. Võru linn: 4363/4363 hoonet 3,3 s-ga.
- `BUILDINGS=fixture|lod2`: `createLod2BuildingProvider` (BE-3.3 päris allikas, kaugus ja `containsAddressPoint` jalajäljest) ja `createLod2RoofDataProvider` (`lod2ToRoofModel` → `measureRoof` → vaikepaigutus esimese aktiivse tootega; toorandmed `raw`-sse).
- `measure-roof` töö: `JobContext { attempt, lastAttempt }` tuleb pg-bossi `retryCount`-ist. **Parandus:** varem pani esimene tehniline viga kohe `failed` ja korduskatse jättis päringu vahele, seega korduskatseid tegelikult ei toimunud. Nüüd jääb olek `measuring`, järgmine katse jätkab ja ainult viimane katse paneb `failed` + `PROVIDER_ERROR`. `GeometryError` → `needs_manual_review` + `GEOMETRY_INVALID` ilma korduskatseta.
Kontroll:
- Kõik 4363 päris Võru hoonet: **4330 (99,2%) mõõdeti automaatselt**, 33 läksid käsitsi teele, ootamatuid vigu 0.
- Elav API: `GEOCODER=inads BUILDINGS=lod2` → „Kreutzwaldi 31 Võru“ → `ehr-113026062` (`distanceM` 0) → `measured` (306 m², 105 moodulit, 18,9 kWp).
- 24 uut testi: splitter, import, LOD2 hooned, LOD2 provider, iga lõppolek (measured, NO_ROOF_DATA, GEOMETRY_INVALID, CUSTOMER_SKIPPED_BUILDING, korduskatse → measured, viimane katse → failed) ja 5 testkatust läbi kogu töö.
- `format:check`, `lint`, `typecheck`, `test` (api 125, roof-geometry 179, web 48, contracts 37), `build`, `fixtures:check` (0 lahknevust) rohelised.
Oletused: vaikepaigutus kasutab esimest aktiivset toodet (`powerWp` järgi kasvavalt, praegu NuClick 180). Oleku `measuring` jäänud päringut, mille viimane katse aegus (120 s), ei tuvastata (vajab koristustööd, BE-8). Sõltuvus BE-4.2 on merge'itud, aga STATUS-es on veel `ülevaatusel` (teise sessiooni rida).
Jäi: 3 Võru hoonet 33-st said vea „coplanar along a shared edge“. Adapter `lod2-ee` peaks need tahud liitma, kuid ei tuvastanud ühisserva (tõenäoliselt T-ristmik / tolerants). See on järelparandus BE-geomeetriale.
Järgmisele: BE-6.2 (PVGIS) asendab vaikepaigutuse `simple` toodangu. BE-6.3 (`POST …/layout`, `GET /products`) saab kasutada `createLod2RoofDataProvider`-i mustrit: mudel = `lod2ToRoofModel(row.cityGml)`, toorandmed on `RoofMeasurement.raw.cityGml`-is. Käivitamine päris andmetega: `apps/api/HANDOFF.md` §2c.

2026-11-21 · BE-6.2 · BE-API (sessioon sweet-davinci) · ülevaatusel
Tehtud: `src/providers/production/`:
- `ProductionEstimator` liides;
- `createSimpleEstimator` (§3.5 tabel, sama `simpleSpecificYield` nagu roof-geometry-s);
- `createPvgisEstimator`: PVGIS 5.3, tahu kaupa, peakpower 1 kWp, `loss=14`, `mountingplace=building`, asimuut → `aspect = asimuut − 180`, vahemälu lat/lon (3 kohta) + kalle/aspect (1°) järgi 24 h, ajalõpp 5 s, mis tahes viga → kogu paigutus `simple`, põhjus eeldustes;
- `withProduction(layout, facets, location, estimator)` täidab `annualKwh` (tahk ja kokku) ning `production.method`/`assumptions`;
- LOD2 vaikepaigutus kasutab seda hoone jalajälje keskpunktis. `PRODUCTION_ESTIMATOR=pvgis|simple` (vaikimisi `pvgis`), `.env.example`-s. Keskkonda lisati host `re.jrc.ec.europa.eu`.
Kontroll: 19 uut testi. PVGIS-i päris vastused on salvestatud (`test/fixtures/pvgis/recordings.json`, 4 vastust) ja taasesitatakse (`test/helpers/pvgis.ts`), testid võrku ei kasuta. Varuvariant on testitud võrguvea, HTTP 400, puuduva `E_y` ja ajalõpu korral. Kontroll: §3.5 tabel on PVGIS-ist < 10% kaugusel (lõuna 30°: 950 vs 908, ida: 760 vs 723). Elav API: Võru tn 70 → PVGIS 21 559 kWh (`simple` oleks 22 541). `format:check`, `lint`, `typecheck`, `test` (api 144), `build` rohelised.
Oletused: `mountingplace=building` (Roofiti moodulid on katusesse integreeritud, ~3% vähem kui vabalt seisev). Varjutus on ainult PVGIS-i maastikuhorisondist, mitte puudest ega naabritest. Fixture-paigutused (`BUILDINGS=fixture`) jäävad `simple`-ks.
Jäi: BE-6.1 PR UPPS1/roofit.solar#23 oli BE-6.2 alustamisel veel avatud (kasutaja palvel jätkatud, sama haru).
Järgmisele: BE-6.3 ümberarvutus: `layoutPanels(lod2ToRoofModel(raw.cityGml), product, params)` → `withProduction(..., createProductionEstimator(config))`. Asukoht on `lod2_buildings.centerX/centerY` → `toWgs84`.

2026-11-21 · BE-7.1 · BE-API (sessioon sweet-davinci) · ülevaatusel
Tehtud: `POST /v1/auth/login`, `POST /v1/auth/logout`, `GET /v1/auth/me` (`src/modules/auth/service.ts`, `routes.ts`) ja `src/plugins/auth.ts` (`app.requireStaff`, `req.staff`, `@fastify/cookie` 11.1.5):
- argon2id; tundmatu e-posti korral kontrollitakse näiv räsi (sama ajakulu, sama 401);
- sessioon andmebaasis, salvestatakse ainult tokeni SHA-256;
- küpsis `rf_session`: HttpOnly, SameSite=Lax, Path=/, 7 päeva, tootmises Secure;
- 5 katset minutis IP ja e-posti kohta → 429 + Retry-After;
- logout on idempotentne (alati 204, nagu leping).
**`requireStaff` lisandub automaatselt** igale operatsioonile, millel on lepingus `cookieAuth` ja 401 (praegu getMe ja kõik 5 admin-operatsiooni). See juhtub enne valideerimist, nii et admin-endpoint ilma küpsiseta → alati 401.
Kontroll: 19 lepingutesti (`test/contract/auth.test.ts`), sh admin-endpoint ilma küpsiseta → 401 ja aegunud sessioon → 401. `lint`, `typecheck`, `test` (api 163), `build`, `format:check` rohelised.
Muud: `vitest.config.ts` → `fileParallelism: false`. Uus testifail muutis ajastust ja paljastas võidujooksu: flow-testid kirjutavad päris ridu ja `roof-requests.repo.test.ts` loeb neid kokku. Komplekt võtab nüüd ~16 s (enne ~9 s).
Oletused: piirangu loendurid on protsessi mälus (üks API protsess MVP-s). Ka õnnestunud sisselogimine loeb katseks.
Jäi: vigase login-keha (nt e-post tühikutega) vastus 400 pole lepingus dokumenteeritud, see on CC-3 (ootab Leadi).
Järgmisele: BE-7.2–7.4 ja BE-6.3: lihtsalt `app.operation('listRoofRequests', …)`, autentimine tuleb ise. Töötaja on `req.staff` (nt `updatedBy`). Testis: logi sisse `POST /v1/auth/login`-iga ja saada `set-cookie` edasi (vt `sessionCookie` failis `test/contract/auth.test.ts`).

2026-11-21 · BE-6.3 · BE-API (sessioon sweet-davinci) · ülevaatusel
Tehtud:
- `GET /v1/products`: aktiivsed tooted andmebaasist.
- `POST /v1/admin/roof-requests/{id}/layout` (`src/modules/layouts/`): `layoutPanels` admini parameetritega → `withProduction` (`PRODUCTION_ESTIMATOR`). Uus paigutus on kehtiv, vana jääb `isCurrent = false`.
- **Katusemudel:** LOD2-mõõtmisel parsitakse uuesti `raw.cityGml`, muul juhul ehitatakse see salvestatud mõõtmisest (tahud + `vertexHeightsM`, takistused, jalajälg).
- 409: `MEASUREMENT_RUNNING` (queued/measuring), `NO_MEASUREMENT`, `MEASUREMENT_INCOMPLETE` (tippude kõrgused puuduvad), `LAYOUT_CONFLICT` (samaaegne salvestus).
- 422: lepinguvead, tundmatu/mitteaktiivne toode, tundmatu tahk.
Kontroll: 24 uut testi.
- Lepingutestid 200/401/404/409/422 ja tooted.
- **Kõigil 6 seed-katusel annavad salvestatud parameetrid salvestatud paigutuse tagasi** (paneelid tahu kaupa, kWp, kWh). Päris LOD2 katusel annavad CityGML-ist ja ainult mõõtmisest ehitatud mudel sama tulemuse.
- api 187 testi, `lint`, `typecheck`, `build`, `format:check` rohelised.
Oletused:
- `GET /v1/products` näitab ainult aktiivseid tooteid.
- Ümberarvutus ei muuda päringu `updatedById`-d (see on PATCH-i oma, BE-7.3).
- Toodangu asukoht on jalajälje tippude keskmine (LOD2 vaikepaigutus kasutab `lod2_buildings` keskpunkti; vahe on meetrites, PVGIS ümardab ~100 m peale).
Järgmisele: BE-7.2–7.4: `test/helpers/auth.ts` (`createTestStaff`, `loginCookie`). Admin-detailis on kehtiv paigutus `withCurrent` kaudu, vana paigutust see ei näita.

2026-11-21 · BE-6.1, BE-6.2, BE-7.1 · BE-API (sessioon sweet-davinci) · valmis
PR UPPS1/roofit.solar#23 merge'iti. BE-6.3 on uues PR-is (sama haru, `main` merge'itud sisse).

2026-11-21 · BE-6.3 kontroll Windowsis · kasutaja + Claude · valmis
Kontrollitud päris API vastu: `POST /v1/auth/login` (seed-admin) → `GET /v1/products` (2 toodet) → `POST /v1/admin/roof-requests/{id}/layout` Pilliroo tn 11: NuClick 180 W 74 paneeli / 13,32 kWp / 11 133 kWh (PVGIS), 210 W 66 paneeli / 13,86 kWp / 11 686 kWh; ilma sessioonita 401.
Parandatud: `apps/api/test/integration/measure-roof.lod2.test.ts` kasutab `fileURLToPath`-i (`URL.pathname` on Windowsis `/C:/...`, 9 testi kukkus `ENOENT`-iga). Kõik 187 API testi rohelised.
Järgmisele: admin-leht (sh FE-7 „Paigutus“, mis kasutab BE-6.3-t) ei avane päris API vastu enne, kui on olemas `GET /v1/admin/roof-requests/{id}` (BE-7.3).

2026-11-21 · BE-7.3 · BE-API (Claude, FE-meeskonna sessioon, Alex33196) · töös
Kasutaja palus teha BE-7.3 (`GET` ja `PATCH /v1/admin/roof-requests/{id}`), et admin-detail (FE-6/FE-7) töötaks päris API vastu. Tabelis sõltub BE-7.3 BE-7.2-st (nimekiri), mis on veel `vaba`. Sisuliselt seda vaja ei ole: detail ja PATCH kasutavad olemasolevat `findById`/`toDetail`-i ja BE-7.1 autentimist. Seepärast alustatakse kasutaja soovil kohe. Haru `be/BE-7.3-admin-detail`. **Teised BE-sessioonid: palun ärge võtke BE-7.3-t.** BE-7.2 ja BE-7.4 on vabad.

2026-11-21 · BE-7.3 · BE-API (Claude, FE-meeskonna sessioon, Alex33196) · ülevaatusel
Tehtud: `src/modules/roof-requests/admin-routes.ts` (`adminRoofRequestRoutes`, registreeritud `app.ts`-is andmebaasiga marsruutide juures). **`GET /v1/admin/roof-requests/{id}`** (`getRoofRequest`) → `toDetail` uusima mõõtmise ja kehtiva paigutusega (`repo.findById`); tundmatu ID → 404. **`PATCH`** (`updateRoofRequest`) → `repo.updateAdmin(id, { salesStatus, internalNotes }, req.staff.id)`: välja jätmata väli jääb samaks, `internalNotes: null` tühjendab, `updatedById` = sisse loginud töötaja, tundmatu ID (Prisma P2025) → 404. Autentimise (401) lisab lepingu plugin ise (`cookieAuth`), keha valideerib leping (`UpdateRoofRequest`: vähemalt 1 väli, enum, märkmed ≤ 5000) → 422 enne käsitlejat. Testid `test/contract/admin-roof-requests.test.ts` (13): GET 200 (mõõdetud Pilliroo koos paigutusega; `queued` ilma mõõtmiseta), 401, 404; PATCH 200 (+ `updatedById` andmebaasis), osaline uuendus ja `null`, 401, 404, 422 × 3 (tühi keha, tundmatu müügiolek, liiga pikad märkmed; andmed ei muutu). Iga vastus kontrollitakse lepingu vastu (`expectMatchesContract`). Pärast iga testi taastatakse seemne väärtused.
Kontroll: `pnpm --filter @roofit/api lint`, `typecheck`, `build`, `pnpm format:check`, `contract:lint` rohelised. **API teste selles masinas jooksutada ei saanud (Postgresit pole); kasutaja otsusel kontrollib neid GitHubi CI (Postgres 16).**
Jäi: BE-7.2 (nimekiri) ja BE-7.4 (remeasure) on vabad. Admin-UI päris API vastu vajab veel FE-5-t (sisselogimisleht).
Järgmisele: admin-detail (FE-6 kaart, 3D, mõõdud; FE-7 paigutus) saab nüüd andmed päris API-st, kui töötaja on sisse logitud (`POST /v1/auth/login`). Müügiolek ja märkmed (FE-8.4) saavad kasutada `PATCH`-i.

2026-11-21 · FE-5.1 (minimaalne) · kasutaja + Claude · ülevaatusel
Tehtud (kasutaja soov: admin-osa päris API vastu, nüüd kui BE-7.3 on olemas): leht `/admin/login` (`src/app/admin/login/page.tsx`, `src/features/admin/components/LoginForm.tsx`): e-post + parool → `POST /v1/auth/login` → tagasi `?next=`-i (ainult `/admin…` teed, muidu Pilliroo demopäring). Vale parool → „Vale e-post või parool.“. Tekstid `admin.login`, `admin.meta.loginTitle`. 4 testi (mocki testkonto, vale parool, tühjad väljad, `safeNext`).
Kontrollitud päris Chrome'is päris API vastu: admin-leht → 401 → `/admin/login?next=…` → sisselogimine (seed-admin) → `GET /v1/admin/roof-requests/{id}` 200 → „Paigutus“ → `GET /v1/products` → „Arvuta uuesti“ 210 W-ga → `POST …/layout` 200 (66 paneeli, 13,86 kWp, PVGIS). Pärast taastati Pilliroo 180 W paigutus.
Jäi (FE-5.1 täisulatus): väljalogimine päises ja `GET /v1/auth/me` kontroll layout'is; FE-5.2 nimekiri (vajab BE-7.2). Kontroll: format, lint, typecheck, kõik 470 testi rohelised.

2026-11-21 · CC-4 + FE-4.2 täiendus + BE-4.4 täiendus · Lead / FE-klient / BE-API (FE-meeskonna sessioon, Alex33196) · ülevaatusel
Otsus (kasutaja): **klient peab staatuse lehel alati nägema oma maja 3D-mudelit koos paneelidega ja paigutust**, mitte ainult numbreid. **Leping v0.3.0 (CC-4, lisav):** `PublicRoofRequest.roofView` (valikuline, `PublicRoofView | null`: `footprint`, `facets` koos `vertexHeightsM`-iga, `edges`, `panels`, `perFacet`). `null` samadel tingimustel kui `summary`. Vihmaveesüsteem, hoiatused, takistused ja andmeallikas jäävad ainult töötajale. `contract-changes.md` CC-4 = rakendatud v0.3.0; `contract:gen`, mockid (`getRoofRequestPublic` annab `roofView`), `contract:test` 37/37. **FE:** 3D-vaade ja geomeetria tõsteti `features/admin`-ist ühiseks `src/components/roof/`-i (`Roof3D.tsx`, `plan-geometry.ts`; tüüp `RoofShape` sobib nii admin-mõõtmisele kui `PublicRoofView`-le). Tekstid `common.roof3d.*`, admin-impordid uuendatud. Uus `features/customer/components/RoofResult.tsx`: staatuse lehel (`measured`) pealkiri „Sinu katus ja paneelid“, 3D-mudel paneelidega (seinad ja paneelid, servatüübid peidetud), tabel katusepoolte kaupa (suund, kalle, paneelid, kWp, kWh; välistatud pool koos põhjusega). Klõps 3D-s või tabelis tõstab katusepoole mõlemas esile. Kitsas (telefoni) vaates liigub kaamera kaugemale, kuni maja mahub ära (kuni kasutaja ise kaamerat liigutab). Varjudel on nüüd `bias`, et seintel ei tekiks triibulisi varje. Brauseris kontrollitud: Pilliroo fixture ja uus päring algusest lõpuni (saatmine → mõõtmine → 3D + tabel), selection-sünk, 375 px. **BE:** `toPublic` → `roofView` kehtivast mõõtmisest ja paigutusest (`toRoofView`), `PUBLIC_SUMMARY_ENABLED=false` lülitab ka selle välja. Testid: `roof-requests.repo.test.ts` (roofView = detaili vastavad osad, `gutterRuns` puudub, `queued` ja väljalülitus → null), `roof-requests.flow.test.ts` (päris voos `roofView.facets` ja `panels` on olemas; väljalülitusega null). API testid jooksevad CI-s (siin pole Postgresit). `pnpm lint`, `typecheck` (kõik paketid), web `test` (64) ja `build`, `format:check`, `contract:lint`, `fixtures:check` rohelised.
Oletused: kliendile ei näidata servatüüpe ega mõõtmistööriista (need on töötajale). 3D-d näidatakse ainult siis, kui tahkudel on kõrgused; muidu ainult tabel.
Järgmisele: haru `fe/customer-3d-view`. Sisaldab ka PR-i #24 commit'i (3D mõõtmine), kuni see on merge'itud. Kui BE muudab `toPublic`-it, peab `roofView` jääma samadele tingimustele kui `summary`.

2026-11-21 · CC-5 katuse eelvaade hoone sammus · kasutaja + Claude · ülevaatusel
Tehtud (kasutaja soov: kogu admin-vaate sisu peab olema ka `/paring/hoone` lehel): leping v0.4.0 (CC-5, `contract-changes.md`): `GET /v1/buildings/{buildingId}/roof` → `BuildingRoof` (mõõtmine + vaikepaigutus) ja `POST /v1/buildings/{buildingId}/layout` → `PanelLayout`; mõlemad arvutavad iga kord uuesti ega salvesta midagi. BE: `apps/api/src/modules/buildings/roof-preview.ts` (sama `RoofDataProvider` kui measure-roof töö, LOD2 või fixture; 404 `NO_ROOF_DATA` / `GEOMETRY_INVALID`; 60 päringut/min/IP). Mockid mõlemale. FE: admini vahekaardid tõsteti eraldi komponenti `RoofExplorer` (`RequestDetail.tsx`), `LayoutTab` saab ümberarvutuse propsina (`features/admin/roof-source.ts`); kliendi `RoofPreview` (`features/customer/components/RoofPreview.tsx`) näitab valitud hoone all Kaart · 3D · Mõõdud · Paigutus („Arvuta uuesti“ = eelvaade).
Kontrollitud päris Chrome'is päris andmetega: Narva mnt 30 → hoone samm → 3D (7 tahku, 136 paneeli) → Paigutus 210 W → 123 paneeli, 25,83 kWp, 19 826 kWh (PVGIS).
Muudetud teiste rollide failid (palun vaadake üle): `packages/contracts/**` (Lead), `apps/api/**` (BE-API), admin-komponendid (FE-admin), `BuildingStep.tsx` (FE-klient). Kontroll: format, lint, typecheck, contract:lint, fixtures:check ja kõik testid (contracts 37, roof-geometry 179, web 66, api 205) rohelised.

2026-11-21 · INT-fix-review · BE-API (Codex) · töös
Haru: fix/review-reliability-privacy. Kasutaja palus parandada ülevaatuses leitud seitse viga ja luua PR. Ulatus: URL-logid, atomaarne salvestus, mõõtmise veakäsitlus, töö avaldamise tõrge, inline-järjekord, hooneotsingu piirang ja In-ADS ajalõpp.

2026-11-21 · INT-fix-review · BE-API (Codex) · ülevaatusel
Tehtud: seitse ülevaatuses kinnitatud viga parandatud. URL-id redakteeritakse logidest; paigutuse ja mõõtmise kirjutused on tehingus; salvestusviga läheb töö korduskatse/failed harusse; järjekorra avaldamise tõrkel säilib päring ning klient saab tokeni; inline-publish ei oota mõõtmist; hooneotsing filtreerib enne tulemuste piiramist; In-ADS ajalõpp katab vastuse keha lugemise.
Kontroll: API typecheck, lint, build, Prettier ja kõik 216 API testi rohelised (sh 11 uut regressioonitesti ning päris Postgresi rollback-testid). Kliendivoo testid ootavad nüüd asünkroonset tulemust. Leping ja skeem muutmata.
Oletus: järjekorra tõrge lõpetab mõõtmise olekuga failed/PROVIDER_ERROR; 202 vastus annab salvestatud päringu tokeni ja staatuse leht näitab tegelikku lõppolekut.

2026-11-21 · INT-fix-review testide korrastus · BE-API (Codex) · töös
Haru: be/trim-review-regression-tests. Eemaldan PR-i #28 kattuvad regressioonitestid.

2026-11-21 · INT-fix-review testide korrastus · BE-API (Codex) · ülevaatusel
Tehtud: eemaldatud kaks andmebaasi tagasipööramist matkivat kontrolli ja mõõtmise vahekatse kontroll, mis läbis ka vigase teostuse. Alles on kaheksa regressioonitesti, sh mõlemad PostgreSQL-i integratsioonitestid.
Kontroll: 47 sihitud API testi, API lint, typecheck ja vorming rohelised. Täiskomplekt vajab ühendust testandmebaasiga ja jookseb GitHubi CI-s.

2026-11-21 · AI-1 · Lead / BE-API / FE-admin (Claude, FE-meeskonna sessioon, Alex33196) · töös
Kasutaja soov: AI-agent (Claude Managed Agents) täpsustab pärast automaatset mõõtmist katusemudelit Maa- ja Ruumiameti ortofoto järgi (puuduvad korstnad, katuseaknad, valed tahud). Esimene samm on **varjurežiim**: agendi ettepanekud salvestatakse ja admin näeb neid, mudelit ei muudeta. Kliendi fotod tulevad AI-2-s. Haru `be/AI-1-roof-refiner`. Leping CC-6 (lisav, v0.5.0). **Teised sessioonid: palun ärge võtke AI-1-te.**

2026-11-21 · AI-1 · Lead / BE-API / FE-admin (Claude, FE-meeskonna sessioon, Alex33196) · ülevaatusel
Tehtud: AI-agent (Claude Managed Agents, `claude-opus-5-5`) võrdleb mõõtmist Maa- ja Ruumiameti ortofotoga ja teeb ettepanekuid. Varjurežiim: mõõtmine ja paigutus ei muutu. Otsus ja andmekaitse: [ADR 0003](../decisions/0003-ai-roof-refiner.md).
- **Leping v0.5.0 (CC-6, lisav):** `GET`/`POST /v1/admin/roof-requests/{id}/refinements`, skeem `RoofRefinement` (`obstacles`, `facetFindings`, `layoutImpact`, `summary`, `confidence`, `costUsd`). Mõisted lisatud roof-measurements.md §1-sse. Mockid: Pilliroo tn 11-l on valmis ülevaade (`tools/fixtures` genereerib `fixtures/refinements/pilliroo-11.json`), uus ülevaade valmib 5 s-ga.
- **BE:**
  - `src/providers/imagery/orthophoto.ts`: WMS `EESTIFOTO`, EPSG:3301, BBOX põhjakoordinaat ees, kontrollitud.
  - `src/ai/refiner/`: pilt + mudeli joonte ja pikslijoonlaua kiht (sharp), agendi seadistus, sessiooni juhtimine, tööriistad `zoom_image` / `submit_refinement`, vastuse teisendus pikslitest polügooniks + `imageOffsetPx`, paigutuse mõju.
    - Sessiooni juhtimine: voog enne saatmist, `requires_action`-i järgi ootamine, katkenud voo jätkamine ajaloost, ajalimiit + `user.interrupt`, eelarve, arhiveerimine.
  - Töö `refine-roof`: üks katse, pg-boss aegub 3700 s pärast.
  - `modules/refinements`: repo, mapper, teenus, marsruudid.
  - Tabel `roof_refinements` + migratsioon.
  - `AI_REFINEMENT=off|manual|auto`: `auto` = `measure-roof` → `onMeasured`.
  - CLI: `pnpm --filter @roofit/api ai:setup [--write-env]` loob/uuendab agendi ja keskkonna (võrguta); `ai:try [roof-id] [--out dir]` jooksutab agenti fixture-katusel ilma andmebaasita.
  - Uued sõltuvused: `@anthropic-ai/sdk` 1.6.0, `sharp` 0.35.5.
- **FE:** admin-detailis vahekaart „AI“ (`AiRefinementTab.tsx`):
  - kokkuvõte, kindlus, mudel, hind;
  - ettepanekud plaanil (`RoofMap` `suggestions`, sinised katkendkastid);
  - paigutuse mõju; tabelid „Puuduvad takistused“ ja „Märkused tahkude kohta“;
  - „Käivita AI-ülevaade“ (töö ajal 3 s järel uuesti), varasemad ülevaated, 409-vead eesti keeles.
  - Kliendi hoone sammus AI-vahekaarti pole.
  - Brauseris kontrollitud mockiga (Pilliroo: ettepanek AI1 plaanil; uus ülevaade: järjekorras → valmis, ajalugu).
- **Kontroll:** `pnpm lint`, `typecheck` (7/7), `format:check`, `contract:lint`, `fixtures:check`, fixture'i uuesti genereerimine annab sama faili.
  - Testid: contracts 39, web 70 (+4 AI), roof-geometry 179, api unit (andmebaasita) 66 (+13 AI-refiner, +1 config); web ja api build.
  - **Andmebaasiga API-testid** (`test/contract/refinements.test.ts`: 401/404/409, töö lõpuni võltsagendiga, ebaõnnestumine, auto-režiim, isikuandmeid ei saadeta) **jooksevad CI-s** (siin pole Postgresit).
Jäi:
- Päris agenti pole veel jooksutatud. Vaja on `ANTHROPIC_API_KEY`-d juur-`.env`-is (mitte gitis), siis `ai:setup --write-env` ja `ai:try pilliroo-11 --out <kaust>`.
- Ettepanekute rakendamine („Rakenda“) ja täpsuse mõõtmine (INT-4) on hilisemad sammud.
- AI-2 (kliendi fotod) on vaba.
Järgmisele: agendi käitumine on `src/ai/refiner/agent-config.ts`-is. Pärast muutmist käivita `ai:setup` uuesti (agent saab uue versiooni). Dockeris on vaja fonti (nt `fonts-dejavu-core`), muidu pildilt puuduvad tahkude ID-d.

2026-11-21 · turvaviga: API-võti gitis · kasutaja + Claude · **vajab tegevust**
Commit `6831c4f` („Update .env.example“) pani `.env.example`-sse päris Anthropicu API-võtme. Väärtus eemaldati failist, aga see jääb git-ajalukku: **võti tuleb Anthropicu konsoolis (platform.claude.com → API keys) kohe tühistada**. Commit `6f21d0b` („Create .env“) lisas reposse ka faili `.env` **teise päris võtmega**: fail võeti gitist välja (see on `.gitignore`-s), aga ka see võti tuleb tühistada. Kes `6f21d0b` tõmbas, peab oma `.env`-i `.env.example`-st uuesti looma ja uus panna ainult kohalikku `.env`-i (AGENTS.md reegel 8). Lisaks parandatud AI-1 järel aegunud testid: `auth.test.ts` (kaitstud operatsioonid + `listRoofRefinements`, `startRoofRefinement`) ja `app.test.ts` (16 teed pärast CC-5 + CC-6). Kõik testid rohelised (api 232, web 70, contracts 39, roof-geometry 179).

2026-11-21 · AI-1.1 · Lead / BE-API (Claude, FE-meeskonna sessioon, Alex33196) · töös
Päris agendi esimene jooks Pilliroo tn 11-l (61 s, $0,17) pidas tumedat maapinda ja sinist ristkülikut maapinnal katuseks ja võimalikuks katuseaknaks. Maa- ja Ruumiameti kõrgusmudel (WMS `nDSM`, 1 m) näitab, et seal on maapind. Lisan agendile kolmanda pildi: kõrgusmudel koos legendiga. Parandan ka Pilliroo mocki näidisülevaate. Haru `be/AI-1.1-ndsm-heights`. Muudab faile `src/ai/refiner/*` ja `providers/imagery/*`; AI-2 sessioon peab need sisse merge'ima.

2026-11-21 · AI-1.1 · Lead / BE-API (Claude, FE-meeskonna sessioon, Alex33196) · ülevaatusel
Tehtud: agent saab kolmanda pildi, Maa- ja Ruumiameti kõrgusmudeli (WMS `nDSM`, 1 m, PNG), samas raamis ja joonlauaga, mudeli piirjoontega tumesinisena, legend tekstis (`HEIGHT_LEGEND`, GetLegendGraphic 21.11.2026). Kui kiht ei vasta, jätkab agent kahe pildiga. Süsteemiviip: tume või sinine ala, mis kõrgusmudelil on alla 2 m, on maapind, mitte katus ega katuseaken; kõrged ebaühtlased alad on puud (`shaded`). Agent uuendati (`ai:setup` → versioon 2).
Päris jooks Pilliroo tn 11-l (52 s, $0,16): tumeda ala F4 loodes tundis agent nüüd maapinnaks ja katuseakent ei raporteerinud. Ta leidis idast kõrge puu (15–20 m), mis varjutab F3-e ja F2 idanurka. Mocki näidisülevaade (`fixtures/refinements/pilliroo-11.json`) on nüüd selle jooksu tegelik vastus; eelmine käsitsi tehtud näide pidas maapinnal olevat asja ekslikult katuseaknaks. Mõisted: roof-measurements.md §1 „Kõrgusmudel“, ADR 0003-ai p 3a.
Kontroll: lint, typecheck (7/7), format, contract:lint, fixtures:check; testid: contracts 39, web 71, api AI-refiner 14 (+ config, queue), api build.
Järgmisele (AI-2): fotod lisada kickoff'is **pärast** kolme pilti; `RefinementContext.images.heights` võib olla `null`.

2026-11-21 · AI-2 · Lead / BE-API / FE-klient / FE-admin (Claude, AI-2 sessioon, Alex33196) · töös
Kasutaja soov: klient saab staatuse lehel vabatahtlikult üles laadida fotosid oma katusest. AI-agent (AI-1) kasutab neid lisatõendina, töötaja mitte. Haru `be/AI-2-customer-photos`. Leping CC-7 (lisav, v0.6.0). **Teised sessioonid: palun ärge võtke AI-2-te.** NB: harul `frontend` on CC-4 ja ADR 0003 teise sisuga; `main`-is on need juba kasutusel, nii et nende numbrid tuleb merge'imisel muuta.

2026-11-21 · AI-2 · Lead / BE-API / FE-klient / FE-admin (Claude, AI-2 sessioon, Alex33196) · ülevaatusel
Tehtud: klient saab staatuse lehel vabatahtlikult lisada kuni 10 fotot oma katusest. AI-agent (AI-1) kasutab neid ortofoto kõrval lisatõendina. Otsus ja andmekaitse: [ADR 0003 → AI-2](../decisions/0003-ai-roof-refiner.md).
- **Leping v0.6.0 (CC-7, lisav):**
  - `POST /v1/roof-requests/{id}/photos?token=` (multipart `photos` 1–10 + `consent=true`; 404/409/413/415/422/429);
  - `GET /v1/admin/roof-requests/{id}/photos` ja `…/photos/{photoId}` (JPEG);
  - `PublicRoofRequest.photoCount`, `RoofRefinement.photoIds`.
  - Mockid: kõik kolm; Pilliroo tn 11-l on joonistatud näidisfoto (`src/mocks/sample-photo.ts`); mocki täpsustus täidab `photoIds`. Mõiste „Kliendi foto“ on roof-measurements.md §1-s.
- **BE:**
  - `src/storage/photo-storage.ts`: liides; kohalik kaust `PHOTO_STORAGE_DIR` (vaikimisi `apps/api/data/photos`, gitignore'is, failid 0600), testides mälu.
  - `src/modules/photos/`:
    - vorming baitidest, SVG jm keeldutakse;
    - sharp eemaldab EXIF/GPS/XMP/ICC, pöörab foto õigetpidi ja vähendab ≤ 1568 px JPEG-iks;
    - kõik või mitte midagi; 10 üleslaadimist IP kohta tunnis.
  - Tabel `roof_photos` + `roof_refinements.photoIds` (migratsioon `20261121230000_roof_photos`, SQL `prisma migrate diff`-iga).
  - `refine-roof` saadab agendile kuni 4 uusimat fotot pärast mudeli teksti (`kickoffContent`; AI-1.1 kõrgusmudeli korral pildid 4…, muidu 3…); ilma fotodeta on kickoff sama mis enne. `main` (AI-1.1) on sisse merge'itud. Süsteemiviip (`agent-config.ts`) selgitab fotosid, keelab inimeste ja numbrimärkide kirjeldamise.
  - `AI_REFINEMENT=auto`: üleslaadimine käivitab täpsustuse (kui mõõtmine on valmis). Agendi töö ajal tulnud fotod käivitavad lõpus uue täpsustuse.
  - Hoidmine: foto aegub `RETENTION_MONTHS` pärast päringu loomist. API kustutab aegunud fotod käivitudes ja kord päevas (`schedulePhotoRetention`).
  - `ai:try … --photos a.jpg,b.jpg`.
  - Uus sõltuvus: `@fastify/multipart` 9.4.0.
- **FE:**
  - `features/customer/components/PhotoUpload.tsx`: staatuse lehel (mõõdetud või käsitsi mõõtmine) „Lisa fotod oma katusest“ + „Vabatahtlik“;
    - eelvaated ja eemaldamine;
    - nõusolekurida (Roofit + AI-assistent Anthropic, kustutamine 24 kuu pärast, privaatsuslink);
    - ilma linnukeseta ei saadeta.
  - Brauser kodeerib fotod enne saatmist JPEG-iks (≤ 2048 px, ilma EXIF-ita), kui oskab.
  - Admin AI-vahekaardil „Kliendi fotod (n)“: pisipildid, mida näidatud ülevaade nägi, on märgitud „AI nägi“.
  - Brauseris kontrollitud mockiga: 2 fotot 3000 px → 2048 px ilma EXIF-ita → loendur 1 → 3 → admin-pisipildid → uus ülevaade märgib need; 375 px, konsoolis vigu pole.
- **Kontroll:** `pnpm lint`, `typecheck` (7/7), `format:check`, `contract:lint`, `fixtures:check`, `build` rohelised.
  - Testid: contracts 40 (+1), web 76 (+6), roof-geometry 179.
  - API unit andmebaasita: 95 rohelist (+10 `photos.test.ts`). 13 testi `app`/`contract`/`errors` failides ühendub käivitusel Postgresiga ja kukub siin `ECONNREFUSED`-iga (nagu enne).
  - Marsruudid (multipart, 201/404/422/413/415/409/429, admin-pilt) on läbi proovitud ajutise mäluandmebaasiga.
  - **Andmebaasiga testid** `test/contract/photos.test.ts` (üleslaadimine ja metaandmete eemaldus, piirangud, admin, agent näeb 4 uusimat, auto-režiim, hoidmine) **jooksevad CI-s**.
Jäi:
- **`pnpm --filter @roofit/api ai:setup` tuleb pärast merge'i uuesti käivitada** (põhikaustas, kus on `.env`), et agent saaks uue süsteemiviiba (versioon 3; AI-1.1 tegi versiooni 2). Selles sessioonis jäi see käivitamata, sest õiguste kontroll ei lubanud päris agenti muuta.
- Privaatsustingimustesse on vaja fotode punkti (`NEXT_PUBLIC_PRIVACY_URL`).
- Dockeris/tootmises vajab `PHOTO_STORAGE_DIR` püsivat köidet, mis on API-l ja workeril ühine (Integraator, INT-1.1).
- HEVC-HEIC-i server ei ava (valmis-sharp); brauser teisendab tavaliselt ise, muidu 415 koos juhisega.
- Päringu kustutamine (kui see tuleb) peab kustutama ka fotofailid; praegu kustutab `onDelete: Cascade` ainult read.
Järgmisele: harul `frontend` on CC-4 ja ADR 0003 teise sisuga. `main`-is on need numbrid juba kasutusel (CC-4…CC-7, v0.6.0), nii et merge'imisel tuleb sealne ettepanek ümber nummerdada (CC-8, ≥ v0.7.0).

2026-11-21 · CC-8 AI-ülevaatus hoone sammus · kasutaja + Claude · ülevaatusel
Tehtud (kasutaja soov: „AI“ vahekaart ka lehel `/paring/hoone`, mitte ainult adminis): leping v0.7.0 (CC-8; AI-2 võttis CC-7/v0.6.0): avalik `GET`/`POST /v1/buildings/{buildingId}/refinements`. BE: `roof_refinements.buildingId`, `requestId`/`measurementId` valikuliseks (migratsioon `20261121230000_building_refinements`); refine-roof töö mõõdab hoone ise, kui päringut pole (`measureBuilding` + `roofModelOf`, `modules/buildings/roof-preview.ts`); hoone ülevaatusel fotosid pole. **Kulukaitse:** sama hoone käiv või 30 päeva jooksul lõpetatud ülevaatus tagastatakse uue asemel, 3 käivitust/h/IP, päevas kokku `AI_PUBLIC_DAILY_LIMIT` (vaikimisi 20, uus `.env` muutuja). FE: `useRefinements`/`useStartRefinement` ja `AiRefinementTab` võtavad `target` (päring või hoone), `RoofExplorer` näitab „AI“ vahekaarti mõlemale (`aiTarget`).
AI-2 merge'iga: `refine-roof.ts` ühendatud (fotod ainult päringu ülevaatusel), `useRoofPhotos(null)` hoone puhul välja lülitatud. `apps/web/test/jsdom-environment.ts` jätab ka Node'i `FormData`/`File`/`Blob` (Node 24 `fetch` ei loe jsdom-i multipart-keha; AI-2 fototest kukkus Windowsis/Node 24-ga).

2026-11-21 · CC-9 AI-parandused 3D-s, fotod hoone sammus, AI auto · kasutaja + Claude · ülevaatusel
Tehtud (kasutaja soovid): (1) AI täiustab 3D-mudelit: `RoofRefinement.refinedLayout` (paigutus koos agendi takistustega, toodang skaleeritud tahu kWh/kWp järgi, `context.ts` `refinedLayout`), `RoofExplorer`-is lüliti „AI-parandustega“ (vaikimisi sees): agendi takistused kaardil ja 3D-s, paigutus `refinedLayout`. Salvestatud mõõtmine ja paigutus ei muutu. (2) Fotod hoone sammus enne 3D-mudelit: `POST /v1/buildings/{buildingId}/photos`, siduta foto kustub 7 päeva pärast, `CreateRoofRequest.photoIds` seob need päringuga; hoone AI-ülevaade saab `photoIds` (salvestatakse ≤ 4 uusimat, mida agent näeb). (3) Hoone AI-ülevaade käivitub ise; kohalik `.env` `AI_REFINEMENT=auto`. Leping v0.8.0, migratsioon `20261121235900_refined_layout_building_photos`.
Parandatud käigu pealt: katkenud (serveri taaskäivitus) `queued`/`running` ülevaadet ei kasutata enam uuesti pärast `AI_TIMEOUT_SECONDS` + 5 min (muidu jäi leht „AI vaatab katust üle“ peale). Kontroll: AI ja fotode testid (130), web 78, contracts 40; `photos.test.ts` (AI-2) kukub ainult täiskomplektis paralleelselt, üksi roheline — omanikule (BE-API) ülevaatamiseks.

2026-11-22 · AI märkused ja takistused 3D-s · kasutaja + Claude · ülevaatusel
Tehtud: `Roof3D` joonistab takistused (varem polnud 3D-s ühtegi): korstnad ja katuseakna-kujulised väljaehitised püsti, katuseaknad/ventid katuse tasandil; AI takistused (`AI…`) aktsendivärviga. Valikuline `facetTints`: AI märkuste järgi värvitud tahud (varjus sinine, fotoga mittesobiv oranžikaspunane), `RoofExplorer` loetleb märkused lüliti all (klõps valib tahu). Agendi kastid joondatakse nüüd tahu pikima serva suunas (`alignToFacet`, `ai/refiner/submission.ts`): varem järgisid need ortofoto põhjasuunalist ruudustikku ja olid pööratud katusel viltu. Olemasolevad 3 ülevaatust joondati ühekordse skriptiga ümber (`refinedLayout` uuesti arvutatud). Kontrollitud Chrome'is: Pilliroo tn 63 (Laagri) — F1 varjus sinine, 2 katuseakent mööda harja.

2026-11-22 · FE-2 / FE-6.3 / FE-7.2 · mõõtude ja paigutuse täpsus · ülevaatusel
Tehtud: kahemõttelise aadressipunkti korral valib hoone kasutaja. Mõõtude vaade selgitab pindala plaanis ja kaldes ning näitab pööratud takistuse mõõte selle enda suunas. AI paigutuse eelvaade järgib kehtivaid seadeid, uus ümberarvutus jääb nähtavaks. Kliendivaade täpsustab paneelidega kaetud pinda, salvestatavaid seadeid ja aastatoodangu hinnangut.
Kontroll: 81 veebitesti, lint, tüübikontroll ja kliendivoo brauserikontroll telefonivaates läbisid kontrolli. Füüsiline mõõtmistäpsus vajab endiselt INT-4 võrdlusandmeid.

2026-11-22 · Tahu ilmakaar adminis · kasutaja + Claude · valmis
Tehtud (kasutaja: „ilmakaarte osa pole loogiline“): admin-tabelites, mille veerg on „Ilmakaar“ (Mõõdud → Katusetahud, päringu tahutabel ja valitud tahu kaart, Paigutus), näitab lame tahk (`FLAT`, kalle < 5°) nüüd „—“, mitte „lame“. Lamedal tahul ilmakaart pole, asimuudi veerg näitas juba „—“ ja kalle on kõrval näha. `common.orientation.NW` „loe“ → „loode“ (tavalisem sõna, „loe“ loeti käskivana). Kliendi tabel („Katuse külg“) näitab endiselt „lame“. Geomeetria on õige: 310° → NW, 130° → SE. Test: `RequestDetail.test.tsx` pilliroo-11.

2026-11-21 · FE-klient · kliendi 3D paigutuse kiht · töös
FE-1–FE-4.2 on `valmis`; järgmist vaba FE-kliendi vaheetappi tahvlil pole (AI-2 on ülevaatusel). Lukustus logisse, ridu ei muudeta. Haru `fe/customer-3d-layout-overlay`. Esimene lõik: `measured` olekulehel pööratav 3D, LOD2 / `Facet.vertexHeightsM` hoone + `PanelLayout` pealmine kiht (fixture Pilliroo tn 11, prototüüp `docs/prototypes/pilliroo-3d/`). Paigutust ei arvutata uuesti. BIM-importi ja admini 3D-d ei tehta.

2026-11-21 · FE-klient · kliendi 3D paigutuse kiht · ülevaatusel
Tehtud: `measured` olekulehel (`RoofResult`) pööratav 3D kahe kihina. Alus = LOD2 hoone `Facet.vertexHeightsM`-ist (sama geomeetria mis lepingus). Pealmine kiht = `roofView.panels` (`PanelLayout`, roof-geometry; uut paigutusmootorit pole). Uus `LayoutOverlay3D.tsx` (prototüübi kaamera/valgus/orbit; paneelid paksusega ja valtsijoonega). Legend (hoone / paneelid / valitud), HUD (paneelid · kWp · kWh/aastas), lülitid „Näita seinu“ / „Näita paneele“, LOD2-hinnangu märkus. Tekstid `customer.status.*`. Mock: Pilliroo tn 11 (`/paring/435acb8b-8214-424d-a053-dd3ddaf5fb43?token=fixture-token-measured-pilliroo-11`). Brauseris: 3D + 74 paneeli, pööre, paneelide peitmine, kagu-rea klõps värvib tahu, 375 px. `pnpm --filter @roofit/web lint`, `typecheck`, `test` (80) rohelised.
Jäi: BIM/glTF import, prototüübi fotomaterjalid/räästad/autovarjualune, admini 3D, Roofiti tooteparameetrite kinnitus domeeni vaikeväärtustesse.
Oletused: `PublicRoofView.panels` on juba API paigutus; servatüübid jäävad töötajale. Tahvli rida ei muudetud (FE-4.2 on `valmis`).
Järgmisele: haru `fe/customer-3d-layout-overlay`. Admini 3D-d ei puututud (`src/components/roof/Roof3D.tsx` jääb töötajale).

2026-11-22 · In-ADS + LOD2 kohalik paar · BE-API · ülevaatusel
Tehtud: lokaalne päris aadressiotsing (mitte mock): `.env.example` on `GEOCODER=inads`, `BUILDINGS=lod2`, `NEXT_PUBLIC_API_MOCK=0`. Import laiendab kausta, globi ja `--demo` (Windows `cmd.exe` ei laienda `*.gml`); zip → juhis lahti pakkida. Tühi `lod2_buildings` logitakse hoiatusena (`GET /buildings []`). In-ADS eelistab `ipikkaadress` ja `EHITISHOONE`. Windows: `C:\Users\matti\Documents\roofit.solar`, Maa-ameti GML ADR 0001. Juhend `apps/api/README.md`. Haru `be/inads-lod2-local`.
Jäi: koodi Zod-vaikimisi jääb `fixture` (testid ilma env-ita ei lähe võrku). Täis omavalitsus tuleb kasutajal geoportaalist alla laadida.
Järgmisele: `pnpm --filter @roofit/api data:import-lod2 --demo`, siis `pnpm dev:api` + `pnpm dev:web`.

2026-11-22 · House X kujundus kogu rakendusele · kasutaja + Claude · ülevaatusel
Tehtud (kasutaja soov: artefakti „House X“ kujundus, nimi House X, tekstid eesti keeles, kogu rakendus): tokenid `globals.css` (roheline `#4e8845`, paber `#fbfcf3`, tume navigeerimisriba `#162014`, uus `soft`), fondid Outfit (pealkirjad, paks, mitte kaldkiri) ja Figtree (tekst; mono-klass kasutab ka Figtree't), pillinupud ja ümarad väljad, kaardid heleda piiri ja varjuga, `rounded-panel` 20 px. Uus avaleht (`src/app/(public)/page.tsx`): kangelasplokk pööreva 3D-majaga (Pilliroo fixture, `Roof3D bare`), „Kuidas see käib“ 4 sammu, „Meist“, aadressiotsing; tume päis (`SiteHeader`) ja jalus (`SiteFooter`), logo `components/brand/Logo.tsx`; admin-päis samas stiilis. Avalik layout on täislaiuses, sammud kasutavad `PageContainer`-it. „Roofit“ jääb ettevõtte ja toodete nimeks (meeskond, NuClick), platvormi nimi on House X.
Kontroll: lint, typecheck, format, web 84 testi; Chrome: avaleht, hoone samm (fotod, 3D, AI), admin, telefonivaade (375 px, horisontaalset kerimist pole).

2026-11-22 · FE-1.1 · House X sünteetiline avalehe maja · töös
Omanik: FE-klient (Codex), haru `fe/housex-hero-model`. Kasutaja soovib avalehe 3D-maja ilusaks ja korralikuks; sünteetiline mudel on lubatud. FE-0.5 ja FE-1.1 on valmis, uut tahvlirida ei võeta. Muudatus piirdub avalehe illustratsiooni, selle tekstide ja renderdusega. Oletus: täiustame avalehe esitlusmudelit, mõõtmisandmete mudel jääb andmepõhiseks.

2026-11-22 · FE-1.1 · House X sünteetiline avalehe maja · ülevaatusel
Omanik: FE-klient (Codex), haru `fe/housex-hero-model`.
Tehtud: eraldi sünteetiline Three.js esitlusmaja (hele krohv, puitviil, terrass, räästad, rennid, korsten, süvistatud saledate raamide ja peegeldustega aknad). Katuse välimus järgib Roofit.Solari NuClick 2.0 tootefotosid ja tootelehte: 475 × 2051 mm proportsiooniga kitsad katusega tasa moodulid, kaks päikesepatareide tulpa, 18 rida, pidevad valtsid. Allikas: https://roofit.solar/solar-roof/solar-roof-panels/ . Illustratsioon ei ole paigaldusprojekt. Tekst nimetab mudelit sünteetiliseks. Hiirega ja nooleklahvidega pööramine, Home taastab vaate; ühe sõrmega saab telefonis lehte kerida. Vähendatud liikumise eelistus peatab automaatse liikumise, väljaspool vaadet ja peidetud sakis renderdus peatub. Läbipaistev pehme vari; sama mudeli PNG laadimise ja WebGL-i tõrke varupildiks. Three.js laetakse dünaamiliselt, korduvad paneelid ja päikesepatareid on instantsitud, ressursid vabastatakse komponendi eemaldamisel.
Kontroll: `pnpm --filter @roofit/web lint`, `typecheck`, `test` (84/84), `build` ja muudetud failide Prettier kontroll rohelised. Chrome / Playwright: 1440 px ja 375 px, nähtav 3D, nooleklahvid, hiirega lohistamine, mõõtmise CTA, horisontaalset ülevoolu pole, WebGL-i konteksti kaotamisel varupilt, käitusaegseid JS-vigu pole.
Oletused: kasutaja lubas sünteetilise avalehe mudeli; mõõtmiste ja kliendi päris hoonete geomeetriat ei muudeta. Leping ei muutunud. Järgmisele: esitlusgeomeetria on `features/customer/components/hero-house-scene.ts`, varupilt `public/images/hero-house.png`.

2026-11-22 · INT-5.1, INT-5.2 · Integraator · töös
Kasutaja palve: juuruta MVP Azure'i (uus tellimus, GitHub Actions + Container Apps + PostgreSQL). INT-5.2 sõltuvus INT-3.2 pole valmis — alustan kasutaja otsesel palvel erandina; staging on demo, mitte valideeritud M4.

2026-11-22 · INT-5.1, INT-5.2 · Integraator · töös
Tehtud: ADR 0002 (Azure Container Apps + PostgreSQL Flexible + ACR), deploy/docker (api, web), deploy/azure/main.bicep, deploy.sh (Docker või ACR Tasks), setup-github.sh, .github/workflows/deploy-azure.yml (OIDC hallatud identiteediga). Kujutised ja kogu stack kontrollitud lokaalselt (migratsioonid, seed, API, veeb, /api proxy, admin-login).
Jäi: esimene juurutus käib kasutaja Azure Cloud Shellis (TalTechi tingimuslik ligipääs blokeerib device-code sisselogimise agendi sessioonist). GitHub Actions hakkab tööle pärast setup-github.sh-i ja haru merge'i main'i.
Järgmisele: staging kasutab fixture'eid (GEOCODER/BUILDINGS=fixture), fotod konteineri kettal, RUN_SEED=true — vt ADR 0002 lihtsustused.

2026-11-22 · INT-5.2 · Integraator · töös
Kasutaja palve: kõik andmed päris. Staging: GEOCODER=inads, BUILDINGS=lod2, SEED_MODE=production (ainult tooted + admin, näidisandmed kustutatakse). Uus Container Appsi töö roofit-lod2-import laadib kogu Eesti LOD2 (deploy/scripts/import-lod2-estonia.sh, voogedastus, kasutab apps/api lod2 mooduleid muutmata). Kontrollitud lokaalselt: tootmise seed, import võltsportaalist, API leiab ja mõõdab imporditud hoone.
Jäi: In-ADS-i ei saanud siit testida (võrk); tooted on endiselt fixture'i „(ajutine)“ väärtused — vaja Roofiti päris spetsifikatsioone (BE / Lead).

2026-11-22 · House X planeerija ja inglise keel · FE-klient (kasutaja + Claude) · ülevaatusel
Omanik: haru `claude/sweet-davinci-a05ubz`. Kasutaja soov: tuua House X eelvaate (artefakt) UI ja UX repo veebi; avalehe 3D-maja (`HeroHouse`) jääb muutmata.
Tehtud: kliendi voog on nüüd kolm sammu (Aadress → Fotod → 3D-mudel): `/paring` (aadress + kaart + hoone valik, pealkiri „Vali õige hoone“ nagu main'is), `/paring/fotod` (valikulised fotod), `/paring/mudel` (3D-planeerija). Planeerija külgpaneel: Sinu katus, Mõõtmine (kaugus, pindala tahkude või punktidega; salvestatud mõõdud localStorage'is), Katuse suund ja päikesepotentsiaal (API paigutuse `perFacet`), Katusetooted (ainult Roofit.Solar: NuClick® 2.0, Velario® Slim ja 3 värvi; spetsifikatsioonid roofit.solar-i lehtedelt ja andmelehtedelt, `features/customer/planner/catalog.ts`), Vihmaveesüsteem (räästad mudelil valitavad, kogused API `drainage`-ist), Paigalduskulud, Kättesaadavus, Hinnad ja pakkumine. Eelhindu pole: hind on „X“, kuni see sisestatakse, vorming „3000.00 €“. „Küsi pakkumist“ avab kontaktivormi; planeerija kokkuvõte läheb päringu `notes`-i (≤ 2000 märki). `Roof3D` sai valikulised propid (esiletõst, värvid, punktirežiim, polügoonid, rennid, serva valik). Uus keelelüliti ET/EN (küpsis `NEXT_LOCALE`, URL-is keelt pole), `messages/en/*` ja võtmete võrdlustest. Favicon (X `#162014` taustal). Eemaldatud: `BuildingStep`, `RoofPreview`, `AddressForm`; `/paring/hoone` suunab `/paring`-ule.
Kontroll: `pnpm --filter @roofit/web lint`, `typecheck`, `test` (97), `build` rohelised. Playwright mock-režiimis: kogu voog kuni päringu saatmiseni, mõõtmine, EN, 360 px telefon ilma horisontaalse kerimiseta. `e2e:mock`: 2/3 läbis; a11y-test kukub `/dev/ui` lehel valge teksti kontrastil rohelisel `#4e8845` (4,25 : 1). See on main'is juba olemas (House X kujunduse värv), seda haru see ei muutnud.
Oletused: leping ei muutunud (CC-d pole vaja). Planeerija hinnad ja kogused on kliendi abivahend, mitte API andmed; Roofiti töötaja näeb neid päringu märkustes.
Jäi: nupuvärvi kontrast (disaini otsus, kas `accent` tumedamaks); admin-vaates planeerijat pole; `velario` värvide pildid on värvilaigud.

2026-11-22 · INT-5.2 OIDC parandus · Integraator (Claude) · ülevaatusel
Omanik: haru `int/INT-5.2-oidc-immutable-subject`.
Probleem: kõik kolm „Deploy (Azure staging)“ käivitust kukkusid sammus azure/login: `AADSTS700213: No matching federated identity record found`. Repo on loodud pärast GitHubi muutumatute OIDC subjektide kasutuselevõttu, seega saadab GitHub `repo:UPPS1@75800436/roofit.solar@1466465688:environment:staging`, aga setup-github.sh registreeris ainult `repo:UPPS1/roofit.solar:environment:staging`. Veebi koodi viga see polnud (CI samal merge'il roheline).
Tehtud: setup-github.sh registreerib mõlemad subjektid (`github-staging`, `github-staging-ids`; ID-d `gh api` kaudu, olemasolevad jäetakse vahele). deploy/README.md §3: tunnuste tabel ja AADSTS700213 tõrke parandus. Kontroll: `bash -n` ja kuivkäivitus võlts-az/gh-ga (olemasolev tunnus jäetakse vahele, puuduv luuakse täpselt logis oleva subjektiga).
Jäi: kasutaja peab Cloud Shellis lisama puuduva tunnuse (käsk README §3-s või setup-github.sh uuesti) ja deploy uuesti käivitama — Azure'i sisselogimine siit on TalTechi reeglitega blokeeritud. Päris Azure'i vastu kontrollimata.

2026-11-22 · INT-5.2 oma domeen · Integraator (Claude) · ülevaatusel
Omanik: haru `int/INT-5.2-oidc-immutable-subject` (sama PR, mis OIDC parandus).
Probleem: totally.ee seoti 08:29–08:34 UTC käsitsi `roofit-web`-iga. 09:45 UTC jooksis GitHubi juurutus (OIDC parandus töötas) ja main.bicep kirjutas veebirakenduse üle ilma domeenita, nii et totally.ee TLS-ühendused katkevad.
Tehtud: main.bicep param `webCustomDomains`; deploy.sh loeb enne juurutust `roofit-web`-i praegused domeenid (`az resource show`) ja annab need edasi. Ainult uus rakendus (esimene juurutus) alustab ilma domeenideta; kui olemasolevat rakendust ei saa lugeda, juurutus peatub, mitte ei eemalda domeeni vaikselt (tervisekontrolli sessiooni ettepanek). deploy/README.md §3: domeeni sidumine ja uuesti sidumise käsk. Kontroll: `bash -n`; võlts-az-ga 4 juhtu (uus rakendus, seotud domeen, domeenita, lugemine ebaõnnestub → exit 1); Bicepi skeem (ingress.customDomains = name, certificateId, bindingType). Bicepi kompileerimine ja päris juurutus kontrollimata (az/bicep pole siin, CI Bicepit ei ehita).
Jäi: kasutaja peab totally.ee üks kord uuesti siduma (portaal: roofit-web → Custom domains → olemasolev sertifikaat totally.ee-roofit-e-261122082935, või käsk README-s); praegune seoste nimekiri on tühi, seega alles pärast seda hoiavad juurutused domeeni alles.

2026-11-22 · Teksi tn 27 näidismaja main'i · Integraator (Claude, kasutaja palvel) · ülevaatusel
Omanik: haru `int/teksi-showcase-merge` (sisaldab ka `int/INT-5.2-oidc-immutable-subject` juurutusparandusi).
Kasutaja palve: Teksi tn 27 (Aespa, Kohila vald, `ehr-120667867`) peab totally.ee-s näitama sama 3D-mudelit ja seitset fotot nagu harul `be/inads-lod2-local`.
Tehtud: `be/inads-lod2-local` merge main'i. Konfliktid #46 planeerijaga: BuildingStep ja RoofPreview jäävad kustutatuks; teadaoleva hoone fotod on nüüd `/paring/fotod` lehel (`KnownPhotos`), fassaadi joonistab planeerija `Roof3D` (`appearance` koos planeerija propidega; katuse värv tuleb valitud tootest). `.env.example` vaikeväärtused jäävad main'i omadeks (mock + fixture), inads + lod2 paar on kommentaaris ilma isikliku teeta. Haru punased kontrollid parandatud: inglise tekstid, veebitestide MSW 404 fassaadi teedele, lidar'i alamprotsess (`execFile`, @fastify/busboy tüübid), Windowsi tee testis, Prettier haru failidel. Uus test `KnownPhotos.test.tsx`.
Kontroll: `pnpm lint`, `typecheck`, `format:check`, `fixtures:check` rohelised; testid: roof-geometry 185, contracts 40, api 279 (kohaliku Postgresiga), web 105. `@roofit/api` ja `@roofit/web` production build õnnestub, API kimbus sisaldab Teksi fassaadi; fotod tulevad konteineris `src/showcase/photos` kaustast. Brauser (mock): aadress → fotod → 3D-planeerija töötab, konsoolis ainult oodatud 404 `known-appearance` päringult.
Jäi: Teksi mudelit päris LOD2 katusega pole brauseris nähtud, sest totally.ee oli kontrolli ajal maas (domeeni seos kadus juurutusel). Uus migratsioon `roofed_areas` (ainult uus tabel) jookseb stagingus esimesel juurutusel. Katuse lõpetamine (`ROOF_COMPLETION`) on stagingus väljas.

2026-11-23 · CC-10 · Lead (FE-meeskond) · valmis
Tehtud: leping **v0.9.0** ([contract-changes.md](contract-changes.md) CC-10): `RoofPhotoUpload.captures` (üks JSON-osa, massiiv fotode järjekorras), `RoofPhotoCapture` (liik, pildistamiskoht, seina joon(ed), seina suund, kuidas sein määrati, telefoni asukoht ja suund, kvaliteedihoiatused), `RoofPhoto.capture`. Mockid kontrollivad ja salvestavad.
Kontroll: `contract:lint`, `contract:gen`, contracts testid (41) rohelised.
**BE-API (BE-10.1):** `captures` vastuvõtt mõlemas üleslaadimises, salvestus `roof_photos` juurde, `RoofPhoto.capture` admin-vastuses, info fassaadilugejale ja AI täpsustajale. Operatsioonide arv ei muutunud (api lepingutest ei vaja muutust).
Järgmisele: FE-11.1–11.2 (pildistamisjuhend) saadab `captures`.

2026-11-23 · FE-11.1, FE-11.2 · FE-klient · ülevaatusel
Tehtud: pildistamisjuhend fotode sammus (`/paring/fotod`, `PhotoGuide`).
- `features/customer/capture/`: seinad põhjajoonest (lühikesed nõksud liidetakse, W1 = lõunapoolseim põhisein, edasi päripäeva), pildistamiskohad (iga põhisein otse eest, nurgad diagonaalis, üks räästa lähivõte, kokku ≤ 10 − juba saadetud fotod), seina tuvastus telefoni asukoha ja kompassi järgi, kvaliteedikontroll (udune, tume, ülevalgustatud, väike lahutus).
- Vaade: plaan numbritega ja kaamera suunaga, aktiivse koha juhis, asukoha ja kompassi luba (valikuline), „pööra X° paremale“ ja kaugus kohani, foto järel seina kinnitus; kui telefon nägi teist seina, valib klient. Muud fotod (korsten, pööning) eraldi nupuga. Iga foto saadetakse CC-10 `captures`-iga.
- `apps/web/vendor/roofit-contracts` uuendatud v0.9.0-le. NB: vendoritud mockides on käsitsi parandus (mock-admini parool ainult Vitestis), see on alles.
Kontroll: web lint, typecheck, test (127) rohelised; contracts lint, typecheck, test (41) rohelised. Brauseris (mock, 375 px): plaan, 10 kohta Pilliroo peal, foto sidumine plaani järgi, kvaliteedihoiatus tumedal fotol, saatmine.
Jäi: päris telefonis kompassi ja GPS-i pole proovitud (iOS vajab HTTPS-i ja loa nuppu, Android `deviceorientationabsolute`). Kaamera suund on ligikaudne, kui telefon on väga kaldu. Staatuse lehe (`StatusStep`) fotod jäävad vanaks üleslaadijaks, sest seal pole põhjajoont.
Oletused: telefoni horisontaalne vaatenurk 65°, pildistamiskaugus 4–25 m, seina kinnituseks piisab ühest ühisest seinast.
Järgmisele: **BE-10.1** (BE-API) peab `captures`-i vastu võtma, salvestama ja AI-le andma; kuni selleni server ignoreerib seda välja ja fotod salvestuvad nagu varem. **FE-11.3** (admin) näitab fotosid seinte kaupa pärast BE-10.1-te.

2026-11-23 · CC-10.1, FE-11.4 · Lead + FE · ülevaatusel
Tehtud:
- **CC-10.1:** mock-admini kaitse on nüüd lepingu lähtekoodis (`MOCK_LOGIN.password` on tühi, login töötab ainult Vitestis parooliga `MOCK_STAFF_PASSWORD`). Varem oli see ainult vendoritud koopias käsitsi ja CC-10 uuendus kaotas selle ära: harus `fe/FE-11-photo-guide` oli vahepeal koopias `password123` (parandatud 575e5c5, `main`-i see ei jõudnud). Uued käsud `pnpm contracts:vendor` (ehitab ja kopeerib `apps/web/vendor/roofit-contracts`-i) ja `pnpm contracts:vendor:check` (vananenud koopia või mock-parool → viga). AGENTS.md uuendatud.
- **FE-11.4:** `PhotoGuide` võtab `target` ja `footprint`. Hoone samm kasutab `BuildingPhotoGuide`-i (laeb katuse), staatuse leht annab `roofView.footprint`-i. Ilma põhijooneta (käsitsi ülevaatus) jääb vana üleslaadija.
Kontroll: web lint, typecheck, test (128); contracts lint, typecheck, test (41); `contracts:vendor:check` roheline. Brauseris (mock, 375 px): mõõdetud Pilliroo staatuse lehel on juhend 9 kohaga (üks foto juba olemas).
**Integraator:** palun lisa CI-sse `pnpm contracts:vendor:check` (sama koht, kus `fixtures:check`).
Jäi: staatuse lehel ei tea juhend, milliseid kohti on varem pildistatud (avalik vastus annab ainult arvu). Vajadusel lisav lepingumuudatus `PublicRoofRequest.capturedSpotIds`. Olemasolev viga, mitte siit: `StatusStep` `fetchFacade` jätab vea püüdmata (mock-režiimis 500, konsoolis „Uncaught FacadeRequestError“).

2026-11-23 · BE-10.1 · BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: pildistamisinfo (CC-10) backendis, haru `be/BE-10.1-photo-captures` (põhineb `contract/v0.9.0-photo-capture`-il).
- Andmebaas: `roof_photos.capture JSONB` (migratsioon `20261123090000_roof_photo_capture`, ainult uus veerg).
- Vastuvõtt: `captures` osa (fail või väli) mõlemas üleslaadimises, kontroll `src/modules/photos/capture.ts` (`parseCaptures`): vigane kirje või rohkem kirjeid kui fotosid → 422 koos väljaga (`captures[1].facingDeg`), salvestatakse ainult lepingu väljad. Hoone sammu fotode sidumisel päringuga info jääb.
- Vastus: `RoofPhoto.capture` admin-nimekirjas (ainult kui on).
- AI täpsustaja: `forAgent` valib kuni 4 fotot võimalikult paljudest külgedest (seinad ja nurgad enne, udused viimasena, ilma infota fotod nagu varem uusimad ees) ja annab iga foto kohta märkuse („south-east wall (faces 152°), straight on, about 12 m from the wall, …“). Koordinaate agendile ei saadeta.
- Fassaadilugeja: iga foto seotakse fassaadi seintega (`matchWalls`, ka kaheks jagatud otsasein) ja prompt ütleb, millist seina foto näitab.
Kontroll: API `typecheck`, `eslint`, `prettier` rohelised; unit-testid ilma andmebaasita (`photo-capture`, `ai-refiner`, `facade`, `photos`: 61) rohelised. **Andmebaasiga testid (`test/contract/photos.test.ts`, uus plokk „photo guide capture info“) jäid kohapeal jooksutamata, sest Postgresit pole: CI peab need kinnitama.**
Jäi: hoone sammu ülevaatus (CC-8) kasutab `imagesFor`-i, mis võtab endiselt valitud fotod uusimad ees (märkused tulevad kaasa, külgede valikut seal pole).
Järgmisele: FE-11.3 (admin näeb fotosid seinte kaupa) saab alata.

2026-11-23 · FE-11.3 · FE-admin (Lead + FE sessioon) · ülevaatusel
Tehtud: admin näeb kliendi fotosid seinte kaupa, haru `fe/FE-11.3-admin-photo-walls` (põhineb `fe/FE-11-photo-guide`-il).
- AI vahekaardil: kui vähemalt ühel fotol on pildistamisinfo (CC-10), näidatakse `PhotosByWall` (`features/admin/components/PhotosByWall.tsx`): hoone plaan, kus on fotodega seotud seinad (vajuta → selle külje fotod) ja pildistamiskohad numbriga koos telefoni suunaga (ainult kui GPS-i täpsus ≤ 30 m ja koht ≤ 60 m majast), filter külgede kaupa, iga foto juures võtte liik ja koht (`sein · W1`), kuidas külg otsustati (juhendi koht / telefon kinnitas / klient valis) ja telefoni kvaliteedihoiatused.
- Rühmitus `features/admin/photo-sides.ts`: külg = seina suund (8 ilmakaart), siis katus, pööning, muu, teadmata; fotode numbrid samad mis „Kliendi foto n“.
- Ilma pildistamisinfota fotod: vana ruudustik nagu enne.
- Mock (Lead): Pilliroo näidisfotol on pildistamisinfo (hoone kõige lõunapoolsem sein, telefon 10 m eest), `contracts:vendor` tehtud.
Kontroll: web `lint`, `typecheck`, `test` (135) rohelised; contracts testid (41) rohelised; `contracts:vendor:check` ajakohane. Brauseris mockidega 1280 px: plaan, sein, kaamera, märgid ja seinale vajutamine töötavad.
Teadmiseks: brauseri mock-režiimis admin sisse ei logi (mock-kontol pole parooli, CC-10.1, nii ka `main`-is). Kontrolliks panin ajutise parooli ainult paigaldatud koopiasse `node_modules`-is ja võtsin selle tagasi; gitis seda pole.
Järgmisele: roadmap D „Valmis kui“ (alla 10 min, ≥ 95% õige sein) vajab proovi päris telefoniga päris majadel.

2026-11-23 · A0 · Lead (Lead + FE sessioon) · ülevaatusel
Tehtud: [ADR 0004](../decisions/0004-oblique-aerial-photos.md) (proposed) ja [kirja mustand Maa- ja Ruumiametile](../decisions/0004-oblique-aerial-photos-letter.md); STATUS-es roadmap A read A0–A5 ja CC-11; roadmap A täpsustatud.
- Fotoladu `etak.php` annab 2017+ fotodel pildi neli nurka maapinnal → kaamera esimene asend ilma inimeseta (A2). HD-pilt `data/<kaust>/hd/<fail>.jpg`.
- Otsus: Fotoladu ainult serverist (`providers/oblique`), ainult päringuga hoonetele, ≤ 1 päring/s, ≤ 8 pilti hoone kohta, vahemälu, lüliti `OBLIQUE_PHOTOS` (vaikimisi `off`). Fotosid näeb ainult admin, klient ainult tuletatud tulemust. Viide „Kaldaerofoto <kuupäev>, Maa- ja Ruumiamet“.
- Risk: õiguskantsler (11/2025) ja ministeerium (4/2026) kaaluvad detailsete aerofotode piiramist tuvastatud kasutajatele. Varuvariant on kliendi fotod (roadmap D).
Jäi: kiri on saatmata (saadab inimene, täida nurksulgudes kohad); ADR vajab inimese kinnitust. A0 on `valmis`, kui ADR on `main`-is ja kiri saadetud.
Järgmisele: A1 (BE-API) võib alata ADR punkti 1–2 järgi; parseri testid salvestatud HTML-iga `apps/api/test-data/oblique/`. Kaamera asendi matemaatika (A2) läheb `packages/roof-geometry`-sse.

2026-11-23 · A1 · BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: kaldaerofotod seinte kaupa, haru `be/A1-oblique-photos` (põhineb `docs/A0-oblique-photos-adr`-il, ADR 0004).
- `apps/api/src/providers/oblique`: Fotoladu nimekirja parser (`OBLIQUE_FORMAT_CHANGED`, kui lehe kuju muutub), maapinnalt pildile homograafia nelja nurga järgi, vaatesuund, seinale fotode valik (vaatab seina poole ≤ 60°, sein kaadris, uuem, suurem), klient (1 päring/s, `User-Agent`, ainult Eesti koordinaadid ja Fotoladu failinimed).
- Nurkade järjekord: x1..y4 = all paremal, üleval paremal, üleval vasakul, all vasakul (lehe oma vaatur; kontrollitud Pilliroo kahel fotol).
- `apps/api/src/oblique/find.ts` + tabel `oblique_photos` (migratsioon `20261123150000_oblique_photos`): salvestab ainult fotod, mis näitavad mõnda seina, ja kuni 8 eelvaadet; tulemus kehtib 30 päeva; kustub koos päringu säilitusajaga (`server.ts`).
- CLI `pnpm --filter @roofit/api oblique:find <requestId> | --measurement <json|gml>`; konfiguratsioon `OBLIQUE_PHOTOS` (vaikimisi 0), `OBLIQUE_USER_AGENT` (`.env.example`).
Kontroll: api `lint`, `typecheck` rohelised; ühiktestid ilma andmebaasita (159, sh uued 22) rohelised; andmebaasiga testid jooksevad CI-s (kohapeal Postgresit pole). Kuivkäik päris Fotoladu vastu 7 majal (Pilliroo 11, Teksi 27, Kakumäe tee 50 ja 37, Sihi 127, Võru 70 Tartu, Peetri Urvaste): **igal seinal ≥ 5 kandidaati**.
Teadmiseks:
- Pilliroo 11: uusimad fotod on 2024-05, kus krunt on veel tühi (maja ehitati hiljem). `OLDER_THAN_MODEL` hoiatab ainult siis, kui LOD2 laserskaneerimise aasta on foto aastast suurem; ehitusaasta (EHR) võrdlus on veel tegemata.
- Seina jalam pildil on maapinna homograafiast: Sihi 127 langes fassaadile, Kakumäe tee 50 oli mõni meeter katuse peal. Valiku jaoks piisab, täpne asend on A2 töö.
- Eelvaade on ~1917×1280 (täiskaader 7952×5304). Seina lugemiseks (A3) on vaja täisresolutsiooni plaate: `read_tiles.php?<fail>/<z>/<veerg>_<rida>.jpg`, 256 px, ülekate 4 px, z 13 = täissuurus.
Järgmisele: A2 (BE-geomeetria) saab `oblique_photos.groundCorners`, `widthPx`/`heightPx`, `flightAltitudeM` ja seinte `foot` algväärtuseks. Automaatset käivitust pärast mõõtmist veel pole (ainult CLI); see tuleb koos A3 tööga.

2026-11-23 · AI-1.2 · BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: AI täpsustaja näeb ka kaldaerofotosid, haru `be/AI-1.2-oblique-refiner` (põhineb `be/A1-oblique-photos`-il).
- `providers/oblique/crop.ts`: maja kast pildil (seinte jalamid + 6 m külgedele + maja kõrgus ülespoole), väljalõige täisresolutsiooni plaatidest (256 px, ülekate 4 px), kuni 1200 px ja 16 plaati, suurem kast jämedamalt tasemelt.
- `oblique/find.ts`: kuni 4 väljalõiget, üks iga suuna kohta, kuhu kaamera vaatab (N/E/S/W veerand). Veerg `oblique_photos.crop` (migratsioon `20261123180000_oblique_photo_crop`), failid kustuvad koos eelvaadetega.
- `oblique/agent.ts` + `refine-roof`: kui `OBLIQUE_PHOTOS=1`, otsib töö päringu fotod (või kasutab salvestatuid) ja saadab väljalõiked agendile pärast kliendi fotosid („kaldaerofoto n“: kuupäev, kuhu kaamera vaatab, mõõtkava, vanema foto hoiatus). Fotoladu viga → agent jätkab ilma. Kasutatud fotode ID-d: `roof_refinements.usage.obliquePhotos`.
- ADR 0004 ja kiri: Tallinna 2024. a fotodel on vesimärk „Tallinna Strateegiakeskus“ (võib olla linna lend, teine litsents) — küsimus kirjas; koormuse arvud täpsustatud.
Kontroll: api `lint`, `typecheck` rohelised; ühiktestid ilma andmebaasita 162 rohelised (uued: väljalõiked, suunad, märkused, algussõnumi järjekord). Päris proov Kakumäe tee 37: 4 väljalõiget (E, W, N, S), igaüks ~16 s, ~4 cm/px, maja on keskel, näha päikesepaneelid kahel katusepoolel, katuseaknad, korsten.
Jäi: päris agendiga (Anthropic) pole proovitud: kohapeal pole andmebaasi ega agendi seadistust. Agendi süsteemiviipa ei muudetud (juhis on algussõnumis), `ai:setup` pole vaja uuesti teha.
Järgmisele: admin-vaade ei näita veel, et agent nägi kaldaerofotosid (andmed on `usage.obliquePhotos`-is); see sobib A4 või lepingu CC-11 juurde.

2026-11-23 · A1.1 · BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: kaldaerofotod otsitakse kohe pärast mõõtmist, haru `be/A1.1-oblique-after-measure` (põhineb `be/AI-1.2-oblique-refiner`-il).
- Uus töö `find-oblique` (`jobs/find-oblique.ts`): `measure-roof` → `find-oblique` → (`AI_REFINEMENT=auto`) `refine-roof`. Kui `OBLIQUE_PHOTOS=0`, on kõik nagu enne (mõõtmine → täpsustus otse).
- Fotoladu ei vasta → pg-boss proovib uuesti (kuni 3 korda, 60 s vahega); pärast viimast katset või kui pole midagi leida (mõõtmata, lehe kuju muutunud) läheb täpsustus järjekorda ilma fotodeta.
- Üks Fotoladu klient protsessi kohta: 1 päring/s kehtib mõlemale tööle koos.
- `findObliquePhotos`: sama päringu teine samaaegne kutse samas protsessis ootab esimese tulemust; kui andmebaasi kirjutamine ebaõnnestub (teine protsess jõudis ette), kustutatakse selle käivituse failid.
Kontroll: api `lint`, `typecheck` rohelised; ühiktestid ilma andmebaasita 166 rohelised (uued: töö, kordus, samaaegsus, koristus). Ühendus API (inline) ja workeri vahel on tüübikontrolliga kaetud, päris pg-boss'iga pole kohapeal proovitud (Postgresit pole).
Järgmisele: admin-vaade võiks näidata, et kaldaerofotod on leitud (A4 / CC-11).

2026-11-23 · A2 · BE-geomeetria + BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel (osaliselt: „Valmis kui“ ≤ 0,5 m pole automaatselt täidetud)
Tehtud: kaldaerofoto kaamera asend, haru `geo/A2-oblique-pose` (põhineb `be/A1.1-oblique-after-measure`-il).
- `packages/roof-geometry/src/oblique-pose.ts`: homograafia, asend nelja maapinna nurga järgi (fookus, pööre, asukoht), kinnitatud fookusega asend, `poseAtHeight` (fookus lennukõrgusest), `focalOf` (mediaan), PnP Levenberg–Marquardtiga (admini 4–6 klõpsu).
- `packages/roof-geometry/src/oblique-refine.ts`: suunatundlik servade kauguskaart (8 suunda), katuseservade sobitamine (ruudustikuotsing + Nelder–Mead, jäme → peen), nähtavad tahud.
- `apps/api/src/oblique/pose.ts` + `find.ts`: iga maja väljalõike juurde asend (`oblique_photos.pose`, migratsioon `20261123200000_oblique_photo_pose`): fookus lennukõrgusest (lennukõrgus − LOD2 maapinna kõrgus) või kaamera mediaanist, täpsustus servade järgi vastu võetud ainult ≥ 30% paranemise ja ≤ 5 m nihke korral (`source: edges`), muidu `corners`.
- CLI `oblique:find --measurement … --overlay <kaust>`: kontrollpildid (kollane = nurgad, punane = salvestatud, sinine = tagasi lükatud täpsustus); väljalõiked salvestatakse kausta ja korduskäivitus ei küsi Fotoladult uuesti.
Leitud:
- Fotoladu nurgad on maapinnal (mitte merepinnal): 5 majal 7–54 m üle merepinna sobis parim maapind 0 ± 18 m.
- Ühe kaadri nurgad annavad fookuse 9 000 – 326 000 px; lennukõrgusega on see ühtlane (cm2 37–39k, a7r3 ~19k, a7r4 ~9,8k). a7r3 kaadritel kaamera kõrgus + maapinna kõrgus = lennukõrgus 2% piires.
- Nurkade asend on 3–8 m nihkes. Servade järgi täpsustamine leiab maja ~pooltel kaadritel (Kakumäe 37: 3/4 head; Sihi 127, Peetri, Võru: osa), ülejäänutel jääb kinni puude, varjude, tee või naabermaja servadesse; servade kaugus ei erista õiget valest usaldusväärselt. Kakumäe 50 (keeruline katus, puud) ei õnnestu.
Kontroll: roof-geometry `lint`, `typecheck`, `test` (193) rohelised; api `lint`, `typecheck`, ühiktestid ilma andmebaasita (170) rohelised; päris kontroll 5 majal 20 kaadriga (pildid ei ole gitis).
Jäi: „Valmis kui“ (LOD2 kontuur ≤ 0,5 m 5 majal) vajab admini parandust: PnP on olemas ja testitud, aga klõpsamiseks on vaja leping (CC-11: kaldaerofotod, asend, `POST …/pose`) ja admin-vaade (A4).
Järgmisele: CC-11 (Lead) — admin näeb väljalõiget koos LOD2 joonisega ja klõpsab 4–6 nurka; API kutsub `refinePoseOnPoints` ja salvestab `source: admin`.

2026-11-23 · CC-11 · Lead (Lead + FE sessioon) · ülevaatusel
Tehtud: leping v0.10.0, haru `contract/v0.10.0-oblique-photos` (põhineb `geo/A2-oblique-pose`-il). Ettepanek ja versioon: [contract-changes.md](contract-changes.md) CC-11.
- Uued admin-endpointid (kõik lisavad): `GET`/`POST /v1/admin/roof-requests/{requestId}/oblique-photos` (seinad + fotod / otsi uuesti, 202), `GET …/{obliquePhotoId}/crop` (JPEG), `POST …/{obliquePhotoId}/pose` (4–12 klõpsu → uus asend ja joonis).
- Skeemid: `ObliquePhotoList`, `ObliqueWall`, `ObliquePhoto` (viide `credit`, suund, väljalõike mõõdud, asendi kokkuvõte, `outline` = LOD2 katus väljalõike pikslites + klõpsatavad nurgad), `ObliquePoseCorrection`, enumid `ObliqueDirection`, `ObliqueWarning`, `ObliquePoseSource`.
- FE ei arvuta projektsiooni: joonis tuleb API-st, klõpsud lähevad API-sse.
- Fixture `fixtures/oblique/pilliroo-11.json`; mockid (`src/mocks/oblique.ts`): Pilliroo päringul üks väljalõige (joonistatud näidisfoto) ja üks ilma, joonis algul ~20 px nihkes, klõpsud nihutavad selle paika; vead 404/409/422.
- `contract:gen`, `contracts:vendor` tehtud; API test `operations.size` 24 → 28.
- Fassaadi tulemus lepingusse eraldi: uus rida CC-12 (koos A3-ga).
Kontroll: `contract:lint` ok; contracts `lint`, `typecheck`, `test` (43) rohelised; `fixtures:check` ok; `contracts:vendor:check` ajakohane; web `lint`, `typecheck`, `test` (135) rohelised; api `typecheck` roheline.
Järgmisele: API endpointid (A4 backend, BE-API) `oblique_photos` peale: joonis = `projectPoint` salvestatud asendiga, punktid = katuse tipud (`v1…`, sama järjestus iga kord), parandus = `refinePoseOnPoints` → `pose.source = admin`; admin-vaade (A4, FE-admin) mockide peal.

2026-11-24 · A4.1 · BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: CC-11 endpointid API-s, haru `be/A4.1-oblique-endpoints` (põhineb `contract/v0.10.0-oblique-photos`-il).
- `apps/api/src/modules/oblique/routes.ts`: `listObliquePhotos`, `refreshObliquePhotos` (töö `find-oblique` `force: true`; 409 `OBLIQUE_DISABLED`, `NO_MEASUREMENT`), `getObliqueCrop`, `correctObliquePose` (409 `NO_CROP`, 422 tundmatu või korduv nurk).
- `mapper.ts`: read → leping. Joonis = LOD2 katus salvestatud asendiga väljalõike pikslites; nurkade id-d `v1…` tulevad katuse tippude järjekorrast (ei sõltu asendist). Parandus `correctedPose` = `refinePoseOnPoints` (6+ klõpsuga ka fookus), `pose.source = admin`, `rmsPx` väljalõike pikslites. Sein, mida uusim mõõtmine enam ei tunne, jäetakse nimekirjast välja (fotod jäävad).
- `StoredPose.source` sai väärtuse `admin`; `FindObliqueJob.force`.
Kontroll: api `lint`, `typecheck` rohelised; ühiktestid ilma andmebaasita 174 rohelised (uus `oblique-mapper.test.ts`: leping, nurkade id-d, 6 klõpsu 14/9 px nihkega → kõik nurgad < 2 px, ka klõpsamata nurk liigub kaasa). Lepingutest `test/contract/oblique-photos.test.ts` (andmebaasiga) jookseb CI-s — kohapeal Postgresit pole.
Järgmisele: A4 admin-vaade (FE-admin) saab nüüd mockide ja päris API vastu: väljalõige, joonis, nurga valik ja klõps, `POST …/pose`, viide `credit`.

2026-11-24 · A4 · FE-admin (Lead + FE sessioon) · ülevaatusel
Tehtud: admini vahekaart „Kaldaerofotod“, haru `fe/A4-oblique-tab` (põhineb `be/A4.1-oblique-endpoints`-il).
- `features/admin/components/ObliqueTab.tsx` + `api/oblique.ts`: seinte filter (sein, külg, suund, fotode arv), maja väljalõige koos LOD2 katuse joonisega (punane; pärast parandust roheline), viide `credit`, kaamera suund, asendi märk (nurkade / servade järgi / parandatud koos veaga), „Otsi uuesti“, teised fotod ilma väljalõiketa (parim sein, hoiatus „vanem kui mudel“), litsentsi link, tühi olek.
- Asendi parandus: „Paranda asendit“ → vali nurk (valge ring) → vajuta fotol tegelikule kohale (sinine joon näitab nihet) → ≥ 4 klõpsu → „Salvesta asend“; „Eemalda viimane“, „Tühista“. Klõpsud teisendatakse väljalõike pikslitesse sõltumata pildi suurusest ekraanil.
- Vahekaart on ainult päringu admin-vaates (mitte hoone sammus).
- Tekstid `messages/{et,en}/admin.json` (`oblique.*`, `detail.tabs.oblique`).
Kontroll: web `lint`, `typecheck`, `test` (139, uued 4: kuvamine, parandus 4 klõpsuga, filter ja tühistamine, tühi olek + uus otsing) rohelised. Brauseris mockidega (1024 px ja 375 px): vahekaart, väljalõige ja joonis, 4 klõpsu said väljalõike pikslites ≤ 1 px täpsusega, salvestus → joonis roheline ja majal, teade „Asend parandatud, keskmine viga 0,8 px“.
Teadmiseks: brauseri mockis admini sisselogimiseks oli kontrolli ajal ajutine paik paigaldatud koopias (`node_modules`, mis tahes parool); see on tagasi võetud (muidu kukub `LoginForm` test), gitis seda polnud.
Järgmisele: A3 (seinad fotolt, fassaadilugeja) + CC-12 (fassaadi tulemus lepingusse); A5 kontroll 5 võrdlusmajal, kui admin on asendid parandanud.

2026-11-24 · A3 · BE-API (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: seinad kaldaerofotodelt fassaadilugejasse, haru `be/A3-oblique-facade` (põhineb `fe/A4-oblique-tab`-il).
- `apps/api/src/oblique/facade.ts`: `wallQuadsOnCrop` — iga LOD2 seina nurgad väljalõikel kaamera asendist (`groundLeft` = seina algus, nagu `rectifyWall` eeldab); `obliqueFacadeImages` — väljalõiked, kus on nähtavaid seinu, koos märkuse ja nurkadega; usaldatud, kui asend on `admin` või `edges`.
- `facade/read.ts` + `apply.ts`: lugeja saab iga pildi liigi, märkuse ja teadaolevad nurgad. Usaldatud nurgad asendavad mudeli märgitud nurgad, ebakindlad on varuvariant, kui mudel nurki ei märgi. Sein saab `sources` (`customer`/`oblique`).
- `facade/routes.ts`: lugemine on ühises funktsioonis; avalik POST lisab väljalõiked; uus admini `POST /v1/admin/roof-requests/{id}/facade` (väljaspool lepingut nagu teised fassaadi teed); `NO_PHOTOS` ainult siis, kui pole ei kliendi fotosid ega väljalõikeid.
Kontroll: api `lint`, `typecheck` rohelised; ühiktestid ilma andmebaasita 179 rohelised (uus `oblique-facade.test.ts`: nurgad, usaldatud / ebakindlad nurgad `applyGuess`-is, viiba märkus, piltide valik). Päris maja Kakumäe tee 37: 4 väljalõikel langevad seinte nelinurgad õigele fassaadile (jalamist räästani). Päris AI-lugemist ei käivitatud (maksab).
Jäi: „Valmis kui“ (aknad ≥ 90%, seina pindala ±5%) vajab päris lugemist 5 majal pärast admini asendi parandust — A5. Admin-vaade ei näita veel fassaadi tulemust ega nuppu „Loe fassaad“: see tuleb koos CC-12-ga (fassaadi tulemus lepingusse).

2026-11-24 · CC-12 · Lead (Lead + FE sessioon) · ülevaatusel
Tehtud: leping v0.11.0, haru `contract/v0.11.0-facade` (põhineb `be/A3-oblique-facade`-il). Ettepanek: [contract-changes.md](contract-changes.md) CC-12.
- Skeemid `FacadeAppearance`, `FacadeWall` (+ `sources`), `FacadeOpening`, `FacadeEave`, `FacadeShelter`, `FacadeAccuracy`, `FacadeImageKind` — sama kuju mis `apps/api/src/facade/types.ts`.
- Operatsioonid (teed on API-s juba olemas, kuju ei muutu): `getFacadePublic`, `readFacadePublic` (`/v1/roof-requests/{id}/facade?token=`), `getFacade`, `readFacade` (`/v1/admin/roof-requests/{id}/facade`).
- Fixture `fixtures/facades/pilliroo-11.json` (generaatorist), mockid `src/mocks/facade.ts`: enne lugemist 404 `NO_FACADE`; lugemine vajab mõõtmist ja fotosid või väljalõikeid (409 `NOT_MEASURED` / `NO_PHOTOS`); Pilliroo → fixture.
- `contract:gen`, `contracts:vendor`; API testid: operatsioone 28 → 32, kaitstud + `getFacade`, `readFacade`, Swaggeri teid 24 → 26.
Kontroll: `contract:lint` ok; contracts `lint`, `typecheck`, `test` (45) rohelised; `fixtures:build` muutusteta, `fixtures:check` ok; `contracts:vendor:check` ajakohane; web `lint`, `typecheck`, `test` (139) rohelised; api `typecheck` roheline.
Järgmisele: API fassaadi teed `app.operation`-iga (vastuse kontroll), veebi kopeeritud tüüp (`features/customer/facade.ts`) lepingu tüüpidega, admin-vaates fassaadi tulemus ja nupp „Loe fassaad“.

2026-11-24 · A4.2 · BE-API + FE-admin + FE-klient (Lead + FE sessioon, kasutaja loal) · ülevaatusel
Tehtud: fassaad lepingu järgi, haru `fe/A4.2-facade-admin` (põhineb `contract/v0.11.0-facade`-il).
- API: `facade/routes.ts` teed on lepingu operatsioonid (`getFacade`, `readFacade`, `getFacadePublic`, `readFacadePublic`) → vastuseid kontrollitakse lepingu järgi; kuju ei muutunud. Uus lepingutest `test/contract/facade.test.ts` (andmebaasiga, CI-s).
- Veeb: `features/customer/facade.ts` tüübid tulevad lepingust (kopeeritud tüüp kadus, funktsioonid jäid); admini fassaadi päring API kliendiga, uus `useReadFacade`.
- Admin: vahekaardi „Kaldaerofotod“ ülaosas paneel „Fassaad“: kokkuvõte, kindlus, fotode arv, seina ja katuse värv, iga sein akende ja uste arvuga, „mõõdetud“/„hinnang“, allikas („kliendi foto“/„kaldaerofoto“), nupp „Loe fassaad“ / „Loe uuesti“ ja vead tavakeeles. Pärast lugemist uueneb ka 3D-vaade.
Kontroll: web `lint`, `typecheck`, `test` (141, uued 2) rohelised; api `lint`, `typecheck` rohelised, ühiktestid ilma andmebaasita 179 rohelised.
Järgmisele: A5 — 5 võrdlusmajal admin parandab asendid, loeb fassaadi ja võrdleb aknaid ja seina pindala joonisega.

2026-11-24 · A5 · Integraator (Lead + FE sessioon, kasutaja loal) · blokeeritud (osaliselt tehtud)
Tehtud: kontrolli tööriist ja esimene mõõtmine, haru `int/A5-oblique-validation`. Tulemus: [docs/validation/oblique-a5.md](../validation/oblique-a5.md).
- `pnpm --filter @roofit/api oblique:validate --out <kaust> [--truth <json>] [--read] <maja.gml>…`: fotod seinte kaupa, väljalõiked ja asend, seinte nurgad väljalõikel, soovi korral AI fassaadi lugemine ja võrdlus käsitsi loendusega; `report.md`, `report.json`, kontrollpildid.
- Kaldaerofotodel väiksem seina pindala piir (1 500 px², `MIN_OBLIQUE_QUAD_AREA_PX`): nurgad väljalõikel 13 → 25 seinal 36-st.
- 5 maja (Kakumäe tee 37 ja 50, Sihi 127, Võru 70 Tartu, Peetri Urvaste; Pilliroo ei sobi — maja on fotodest uuem): **igal seinal ≥ 1 kaldaerofoto (36/36)**; nurgad väljalõikel 25/36, täpse asendiga (`edges`) 2/36. `corners` asendiga langevad nurgad sageli kõrvale (Võru hoov, Kakumäe 50 puud).
Blokeeritud: aknad ≥ 90 % ja seina pind ±5 % vajavad (1) admini asendi parandust päris päringutel, (2) AI fassaadi lugemist (`--read`, maksab) ja (3) käsitsi loendust/jooniseid — mall `docs/validation/oblique/ground-truth.example.json`.

2026-11-24 · A5 · Integraator (Lead + FE sessioon, kasutaja loal) · blokeeritud
Tehtud (kasutaja soov: AI loendab ise): `oblique:validate --count` — AI loendab aknad ja uksed seinte kaupa kliendi fotodelt ja kaldaerofotodelt (`facade/count.ts`, ilma geomeetriata) ning võrdleb fassaadilugejaga; `--photos <maja>=<kaust>`; maja võib olla ka seintega JSON (Teksi tn 27 näidismaja koos 7 kliendi fotoga). Märgitud: AI kontrollib AI-d, mitte sõltumatu mõõtmine.
Blokeeritud: `.env`-i `ANTHROPIC_API_KEY` on kehtetu (`401 invalid x-api-key`; vorm õige) — vaja uut võtit. Katvus mõõdetud: 42/42 seina (koos Teksi tn 27).

2026-11-24 · A5 · Integraator (Lead + FE sessioon, kasutaja loal) · blokeeritud (API võti)
Tehtud (kasutaja soov: test ilma API võtmeta): sessiooni Claude luges Kakumäe tee 37 väljalõiked ise — kastid ja loendus `docs/validation/oblique/claude-reading/`; `oblique:validate --offline <kaust>` kasutab neid Claude'i kutse asemel. Ahel paigutas 9/9 akent ja 3/3 ust.
- Leitud viga: `boxFractions` lükkas viltuse seina (kaldaerofoto) peal kastid tagasi, sest pildiga joondatud kasti nurgad ulatusid seinast välja (enne 4/9 akent). Nüüd keskpunkt + keskjooned; test `facade-rectify.test.ts`.
- See testib ahelat, mitte AI täpsust (sama lugeja loendas ja märkis).
Blokeeritud endiselt: päris Claude'i lugemine vajab kehtivat `ANTHROPIC_API_KEY`-t.

2026-11-24 · Teksi tn 27 3D mudel fotodelt · Lead + FE (kasutaja palvel) · ülevaatusel
Tehtud: näidismaja (`ehr-120667867`) seitse kliendi fotot loeti üle (sessiooni Claude, ilma API võtmeta) ja fassaad kirjutati uuesti (`apps/api/src/showcase/ehr-120667867.json`): veranda kogu loodekülje pikkuses (2,5 m), kirdeotsas viilkatusega sissepääs ukse kohal, rombaken mõlemas viilus, 4 akent ja 2 ust, seina värv fotolt. Kaldaerofotod on Kohilas alla 150 px ja kinnitavad ainult värve.
- Katus: reposse LOD2 faili pole, nii et `tools/fixtures` (`teksi27`) ehitab viilkatuse fassaadi seintest: otsaseinte murdepunktid = hari, räästad = pikkade seinte kõrgused, hari 2·h − räästas (5,86 m, kalle ~30°), korsten fotode järgi. Uued fixture'id `measurements|layouts|facades/teksi-27.json` (99 m², 17 paneeli).
- Veeb: `/demo/teksi-27` näitab maja 3D-s ilma API-ta (`ShowcaseHouse3D`, Roof3D). Roof3D: veranda avatud ots ei lõika otsaseina sissepääsu varikatuse alt ära (enne fikseeritud 0,9 m).
Jäi: loodekülje verandaaluse seina ukse ja akna kohad on ligikaudsed (fotod erinevad). Majutatud planeerija kasutab sama fassaadi faili, aga katus tuleb seal LOD2-st.

2026-11-24 · Pilliroo tn 11 3D mudel fotodelt · Lead + FE (kasutaja palvel) · ülevaatusel
Tehtud: kasutaja seitse fotot loeti üle (sessiooni Claude), fassaad `tools/fixtures/data/pilliroo-11-photos.json` → fixture `facades/pilliroo-11-photos.json` (katus = LOD2 `pilliroo-11`). Aiapool (SE): 3 ülakorruse akent, lai aken, lükanduks, väike aken, tiival uks ja aken; edelaotsas kahekorruseline klaasosa ja aken harja all; tänavapool (NW): must sissepääsumaht suure aknaga ja kummalgi pool lame katusealune. `/demo/pilliroo-11`, ühine `ShowcaseHousePage` (ka Teksi).
- Leping v0.12.0, CC-13 (lisav): `FacadeWall.color`; `FacadeShelter` kirjeldus — katusealune ka siis, kui `heightM` = katuse serv, ühel seinal võib neid olla mitu.
- Roof3D: mitu katusealust ühe serva peal (sein taandub nende all, vahel jääb serva peale, otstes külgsein), seina oma värv, lühike otsasein avaneb täielikult.
Jäi: lõunanurga sisseaste, terrass ja kirdepoolne paadi katusealune puuduvad (LOD2-s pole, Roof3D ei oska); katusealuste all on sein musta mahu värvi (päriselt oranž puit); katusealused on LOD2 järgi 1,8 m sügavad.

2026-11-24 · Pildistamisjuhend punkt-punktilt · FE (kasutaja palvel) · ülevaatusel
Tehtud: fotode sammus plaani all avatav „Kogu juhend punkt-punktilt“ (`GuideSteps`): ettevalmistus (valgus, telefon rõhtsalt, järjekord, kaader, takistused, privaatsus, failinimed) ja iga koht numbri järgi koos suunaga, kuhu telefon keerata (`photoGuide.toward`). Nupp „Kopeeri juhend“ annab sama teksti sõnumi jaoks, et juhendi saaks saata pildistajale. Test `PhotoGuide.test.tsx`.
Jäi: plaani pilti kopeeritud tekstis pole, see tuleb saata eraldi (ekraanipilt).

2026-11-24 · A2/CC-14 maja otsing laiemalt väljalõikelt · Lead + BE (kasutaja palvel) · ülevaatusel
Tehtud: kui katus langeb väljalõikel taimestikule (Fotoladu nurgad 20+ m nihkes), tehakse sama (uusima) foto pealt 45 m varuga lai väljalõige ja maja otsitakse sealt üles: katuse servad peavad klappima ja sees ei tohi olla rohelust. Seejärel tehakse uus väljalõige ja asend täpsustatakse. Kood: `roof-geometry` `searchHouse` (+ testid), `apps/api/src/oblique/locate.ts` (`find.ts` ja CLI kasutavad seda). Leping v0.13.0: `ObliquePoseSource` += `search`; admin-vaates on uus silt.
- Loode tn 3 Karksi-Nuia: 3/3 möödalõiget leiti õigele majale (kaks täpse `edges` asendiga). Kakumäe tee 37 jäi samaks, Sihi 127 juures valeleide pole. Tabel: `docs/validation/oblique-a5.md`.
Jäi: lävendid on kahe maja peal paika pandud; roheline katus ja sillutatud hoov on teadaolevad piirangud; `locateHouseCrop`-il pole API ühiktesti (kontrollitud päris Fotoladu vastu).

2026-11-24 · Loode tn 3 Karksi-Nuia 3D mudel · Lead + FE (kasutaja palvel) · ülevaatusel
Tehtud: `/demo/loode-3-karksi`. Katus on Maa- ja Ruumiameti LOD2 (lennulaserskaneeringust; kohalikust andmebaasist `tools/fixtures/data/loode-3-karksi.gml`, mitte `test-data` kausta, sest demo-import ja test eeldavad 15 hoonet). LOD2-le on lisatud fotodelt korsten, katuseluuk ja suitsutoru (`roofs.ts` `loode3Karksi`). Fassaad on loetud 9 kliendi fotolt pildistamisjuhendi kohtadest 1, 3–10 ning kaldaerofotodelt (`tools/fixtures/data/loode-3-karksi-photos.json`): 22 ava, trepiga peauks, garaaž, kahe tiivaga uks, idaviilu tume laudis (`FacadeWall.color`). Roof3D ja LayoutOverlay3D: ukse lävi (`sill`) kehtib nüüd ka ukse puhul (trepi otsas peauks), tavaline uks on endiselt maapinnal.
Jäi: katuseterrassi piire, krundi kalle ja keldrikorrus, sokli hall riba ning pruunid aknaraamid jäid mudelist välja. Paigutus (109 paneeli) arvestab ka põhjakallet ja lamekatust.

2026-11-24 · Loode tn 3 Karksi-Nuia admin-vaade · Lead + FE (kasutaja palvel) · ülevaatusel
Tehtud: kohalikus andmebaasis on testpäring `2f39eb13-958b-468f-93b9-c5fe342ab1db` (kliendi avalik API, hoone `ehr-117007137`, 9 kliendi fotot koos pildistamiskohtadega). Kaldaerofotod on otsitud uue maja otsinguga (`oblique:find --force`: 4 väljalõiget, kaks asendiga `edges` ja üks `search`). Fassaadi lugemine on salvestatud `data/photos/facade/` alla. Admin-vaate 3D (`LayoutOverlay3D`) tunneb nüüd seina oma värvi (CC-13): idaviil on tume.
Kontroll: worktree API pordil 4001 ja veeb pordil 3007 jagavad andmebaasi ja fotokausta põhikausta API-ga. Sisselogimiseks loodi kohalik testtöötaja `claude-test@roofit.test` (parool genereeritud, gitis ei ole).

2026-11-24 · Loode tn 3 joonistelt + täpsuse süsteemid · Lead + BE + FE (kasutaja palvel) · ülevaatusel
Tehtud:
- Loode tn 3 fassaad on joonistelt (`tools/fixtures/data/loode-3-karksi-drawings.json`): 25 ava täpsete kohtade ja kõrgustega, maapind seinte kaupa, korsten 0,65 × 2,05 m harjast, luuk, suitsutoru lamekatuse kirdenurgas. Fotolugemine jääb võrdluse lähtepunktiks.
- Leping v0.14.0, CC-15: `FacadeWall.groundM`. Roof3D joonistab maapinna seinte kõrguste järgi kaldu.
- Maapind laserandmetest: `lidar_roof.py --ground` (ALS klass 2), `lidar/ground-points.ts`, `facade/ground.ts` (`withGround`, `liftWall`).
- Fassaadi korrastamine: `facade/regularize.ts`. `POST …/facade` teeb nüüd järjest: lugemine → korrastamine → maapind → salvestamine.
- Võrdlusalus: `facade/score.ts`, `pnpm --filter @roofit/api facade:score`, `docs/validation/facade-benchmark.md`. Loode tn 3: kohad 0,39 m, laiused 0,21 m; kõrguse viga 1,6 m → 0,6 m, kui maapind on seinte kaupa teada.
Laseri maapind päris kaardiga (kasutaja loal laaditud `440591_2020_madal.laz`, 267 MB): 7948 maapinna punkti, välisseintel joonistest keskmiselt ~0,3 m erinev; täisautomaatne fotolugemine + laseri maapind + korrastamine: kõrguse viga 1,6 m → 0,65 m (alaserv) / 1,02 m (ülaserv).
Jäi: LayoutOverlay3D (kliendi olekuvaade) kaldu maapinda veel ei joonista; maapinna punktid tulevad Pythoni skriptist (vajab `laspy`), kaart peab olema kettal (`data:fetch-laz`).

2026-11-24 · Fassaadi mõõtmine punktist punkti · FE (kasutaja palvel) · ülevaatusel
Tehtud: admini 3D mõõtepaneelil on valik „Katus | Fassaad“. Fassaadil langevad punktid ainult seintele ja haakuvad akende ja uste nurkadesse ning seina nurkadesse räästa all ja maapinnal (CC-15 `groundM`). Seinad lülituvad nähtavaks. Roof3D: `measureSurface`, `facadeSnapPoints`. Kontroll Loode tn 3 läänefassaadil: akna nurgast nurka 1,8 × 1,2 m (joonisel 1,83 × 1,2 m). Test `MeasurePanel.test.tsx`.

2026-11-24 · Võrdsed haarad viilkatusel · Lead + BE (kasutaja palvel) · ülevaatusel
Tehtud: domeenireegel §3.6 (`roof-measurements.md`): viilu kaks kallet on vaikimisi sama pikad. Kui haarad erinevad 3–15%, lõigatakse pikem lühema räästa kõrguseni (kalle ja hari jäävad samaks); üle 15% või erinev kalle = päris asümmeetria. `roof-geometry` `equalizeGables`, `lod2ToRoofModel` `equalGables` (vaikimisi true), hoiatus `GEOMETRY_REPAIRED`. API-s tehakse võrdsustamine pärast katuse täiendamist (`withRoofCompletion`), muidu täidaks täiendus lõigatud riba.
- Loode tn 3: lõunahaar 8,7 → 8,1 m (nagu põhi; joonistel võrdsed). Testmajadest muutusid veel Kreutzwaldi 31 Võru, Palmse mõis ja Raekoja plats 1 (üks viilupaar igaühel).
- Leitud ja parandatud: katuse täiendamise tükk võis muuta katuse mõõdetamatuks (Loode tn 3 pärast laserkaardi allalaadimist: „facet C1 touches itself“), mis saatis mõõtmise käsitsi ülevaatusele. Nüüd jäetakse sel juhul täiendus ära ja mõõdetakse LOD2 katus.
Jäi: admini „Mõõda uuesti“ oli API-s teostamata (404) — tehtud allpool; testpäring mõõdeti siis uuesti skriptiga.

2026-11-24 · Admini „Mõõda uuesti“ · BE + FE (kasutaja palvel) · ülevaatusel
Tehtud: API `POST /v1/admin/roof-requests/{id}/remeasure` (`remeasureRoofRequest`): päring läheb tagasi `queued` olekusse ja mõõtmistöö lisatakse järjekorda; vastus on 202. 409 `MEASUREMENT_IN_PROGRESS`, kui mõõtmine juba käib; 409 `QUEUE_UNAVAILABLE`, kui järjekord puudub või lisamine ebaõnnestub (siis olek `failed`). Varasemad mõõtmised jäävad alles. Admini päringu päises on nupp „Mõõda uuesti“ (mõõtmise ajal keelatud) ja toast. Testid: API kontraktitestid (202/409/404/401), veebis `RequestDetail.test.tsx`. Kontroll Loode tn 3 testpäringul pordil 3007/4001: mõõdeti uuesti, mõõdud jäid samaks, fassaad (13 seina, 25 ava) jäi alles.
Jäi: kui uus mõõtmine muudab katuse geomeetriat, tuleb fassaad (seinte koordinaatide järgi) ja ülevaatus uuesti salvestada.

2026-11-25 · Räästad 3D-mudelil (CC-16) · Lead + BE + FE (kasutaja palvel) · ülevaatusel
Tehtud: LOD2 katuse kontuur on katuse välisserv (ETAK; ehitisregistri ruumikuju = LOD2 kontuur, ehitisalune pind on 13-l testmajal 16-st väiksem), seinad on räästa võrra sees. Domeenireegel §3.7, leping v0.15.0: `Edge.overhangM`, `BuildingInfo.overhangSource`.
- roof-geometry `estimateOverhang` / `withOverhangs`: ehitisregistri ehitisalune pind vs kontuur (kaalud räästas 1 · otsaserv 0,6 · lamekatus 0,3, piirid 60–99,5% ja 0,15–1,2 m) või tüüpiline 0,5 / 0,3 / 0,15 m; madalama katuse kohal serv 0.
- API: `BUILDING_REGISTER=ehr` (livekluster.ehr.ee, ainult hoone kood; vaikimisi off, testides off), LOD2 mõõtmine täidab `overhangM`, register läheb `raw.register` alla. Fassaadi lugeja märgib `roofLeft`/`roofRight` (katuse otsad seina nurkade taga) → nurga taga oleva seina räästas, `wall = L / (1 + vasak + parem)`; see on ees `eaveOuter` hinnangust.
- Veeb: `components/roof/overhangs.ts` (fotod > fotode hinnang > mõõtmine > tüüpiline); Roof3D (admin) kasutab sama `buildRoofShell` seinte nihet kui kliendivaade, katus jääb paigale.
- Loode tn 3: register 0,29 m (joonisel 1,1 m) — fassaadi fixture'il ja testpäringul on räästad joonistelt (pikiküljed 1,1, lääneviil 0,6), viilusein tuleb 8,94 m nagu joonisel. Tulemused `docs/validation/facade-benchmark.md`.
Jäi: fotodelt katuse otste lugemist ei saanud päris fotodega proovida — `.env` ANTHROPIC_API_KEY andis 401 (kehtetu). Kui võti on korras, loe Loode tn 3 fotod uuesti ja võrdle joonisega. Kaldaerofotodel (teadaoleva kaamera asendiga) saaks seina nurgad maapinnal otse mõõta — järgmine samm.

2026-11-25 · Räästad fotodelt, Loode tn 3 · Lead + BE (kasutaja palvel) · ülevaatusel
Tehtud: API võtme asemel märkisin Loode tn 3 kliendi fotodel seina nurgad ja katuse otsad ise ning arvutasin need sama koodiga (`rectifyWall`, `roofEndMetres`). Viilufoto otse eest: räästad vähemalt 0,7–1,0 m (põhi) ja 1,0–1,3 m (lõuna), otsad jäävad kaadrist välja; lõunakülje fotolt tuli lääne otsaräästaks 1,15 m, aga joonisel on 0,615 m (sein 11,40 m, kontuur 12,63 m) — fotol oli seina idanurk garaaži taga. Fassaadi fixture ja testpäring: pikiküljed 1,1, lääneviil 0,615 (joonised).
Süsteemi parandused: katuse otsi loetakse ainult otse eest tehtud fotodelt (`isFrontal`; loodenurga foto andis 0,38 seina laiusest), ja ots tõmmatakse pildi keskme poole tagasi, sest see on kaamerale lähemal kui sein (`PHONE_FOCAL_SHARE`, `ROOF_END_DEPTH_M`). Tulemused `docs/validation/facade-benchmark.md`.
Jäi: pikikülje räästa täpset väärtust fotodelt ei saa, kui otsad kaadrisse ei mahu — pildistamisjuhend võiks paluda viilu foto kaugemalt (terve katus kaadris).

2026-11-25 · Avad sissenihutatud seintel · FE (kasutaja palvel) · ülevaatusel
Tehtud: fassaadi murdosad on LOD2 seina (`start` → `end`, katuse kontuur) omad; pärast CC-16 seinte nihet paigutas 3D need lühemale ja kõrgemale seinale (aknad kitsamad ja kõrgemal). Nüüd viiakse kontuuri otsad seina joonele (`ontoWallLine`) ja kõrgused jäävad kontuuri omaks — Roof3D, kliendivaade ja viilud.

2026-11-25 · Ehitaja vaade · FE + BE (kasutaja palvel) · ülevaatusel
Tehtud: `features/builder` — 3D (Roof3D) punktist punkti mõõtmisega (fassaad vaikimisi, katus), seinte tabel (katuse serv, seina pikkus, räästas, kõrgus maapinnast räästani ja kõrgeim punkt, avade arv), akende ja uste tabel (laius, kõrgus, alaserv maapinnast, kaugus nurgast), katuse tabelid (admini `MeasurementTables`), allikad ja CSV allalaadimine (seinad, avad, mõõdud). Mõõdud tulevad samast seinte nihkest kui 3D (`builderDims` → `buildRoofShell`). Teed: `/admin/paringud/<id>/ehitaja` (nupp päringu päises) ja `/demo/loode-3-karksi/ehitaja` (link demolehel). Tõlked `messages/{et,en}/builder.json`.
- Loode tn 3: pikiküljed 11,43 m (joonis 11,40), lääneviil 9,01 m (joonis 8,94).
- Parandus (§3.7): serv, mille all on madalam katus, saab räästa nagu teised (idaviilu otsaräästas garaaži kohal); registri hinnangus seda ei arvestata. Enne oli 0 ja põhjasein tuli 12,04 m.
Jäi: mõõdud on ainult ekraanil ja CSV-s (ei salvestata); ehitaja vaade on admini sees (ehitajal on vaja töötaja kontot) — eraldi ehitaja ligipääs (link tokeniga) oleks järgmine samm.

2026-11-25 · Pilliroo tn 11 (Tammiste) admin- ja ehitaja vaates · Lead + BE + FE (kasutaja palvel) · ülevaatusel
Tehtud: kohalik testpäring nagu Loode tn 3-l (`9d9bb1b3-…`, LOD2 `ehr-121388566`, 6 kliendi fotot, kaldaerofotod 12 seinale `oblique:find`, laseri maapind 5794 punkti 2024 kaardilt). Fassaad (`tools/fixtures/data/pilliroo-11-photos.json`) on tehtud fixture'i katusele; päringu LOD2 on teine (katusealused laserist), nii et avad, katusealused ja räästad viidi päringu seintele üle meetrite järgi (15/15 ava, 2 katusealust). Otsaräästad fotolt: 0,83 m edelas, 0,79 m kirdes (`facade-benchmark.md`); ehitisregistrist räästast ei saa (ehitisalune = kuju 224 m²). Ehitaja vaade: aiapoolne põhisein 13,14 m. Fixture'id ja demoleht `/demo/pilliroo-11` said samad otsaräästad.
Jäi: pikikülje räästas tüüpiline 0,5 m (viilu fotot otse eest pole). Fassaadi ülekandmise skript on kohalik (scratchpad) — kui seda on vaja sagedamini, tasuks see API-sse teha (fassaad uuele mõõtmisele pärast „Mõõda uuesti“).

2026-11-25 · Katusealused laserandmetest postidele · BE-geomeetria + FE (kasutaja palvel) · ülevaatusel
Tehtud: Pilliroo tn 11 kirdepoolne paadi katusealune puudus 3D-st. Laseris oli see olemas (674 hoone klassi punkti, tasane, 3,7–4,2 m), aga katuse täiendus lükkas selle tagasi („cover-large“): kumer ümbris haaras maja sisenurga endasse ja tuli suurem kui 60% majast; osa läks lamekatusele 1,5 m „räästaks“.
- `complete-roof.ts`: katusealuse kuju punktide asukohast (`occupancyRing`: 0,5 m ruudustik, sulgemine, augud täis, maja lahtrid välja, vahe seinani täis, suurim tükk, kontuur, lihtsustus 0,7 m); lamekatuse „räästas“ üle 0,6 m jääb katusealuseks. Testid: L-maja sisenurga autovarjualune, lamekatuse jätk.
- 3D (Roof3D, kliendivaade): katusealune `C1…` postidel (`cover-posts.ts`), seinu ei joonistata; fassaadi seinad (`exteriorWalls`), ehitaja vaate seinad ja registri räästa hinnang jätavad katusealused välja.
- Pilliroo: C1 47,9 m² kirdenurgas, paneelide paigutusest välja jäetud. Domeenireegel §3.7.
Jäi: kas katusealune on lahtine või kinnine, saab praegu ainult reeglist (väljaspool hoonekontuuri = postidel); kaldaerofotodelt või kliendi fotodelt seda veel ei kontrollita. Täiendus töötab ainult siis, kui hoone laserkaart on kettal (`data:fetch-laz`) ja `ROOF_COMPLETION=1`.

