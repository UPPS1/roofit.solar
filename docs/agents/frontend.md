# Frontendi rada

## Agendi kontekst

Frontendi rada jaguneb pärast FE-0-i **kaheks paralleelseks agendiks**. Kui agente on vähem, teeb üks agent kõik järjest.

| Agent | Etapid | Kaust (omand) | Haru eesliide |
|---|---|---|---|
| **FE-alus** | FE-0, FE-9 | `apps/web/**` ühised osad: `src/components/ui`, `src/lib`, `src/app/layout.tsx`, konfiguratsioon | `fe/` |
| **FE-klient** | FE-1–FE-4 | `src/app/(public)/**`, `src/features/customer/**`, `messages/et/customer.json` | `fe/` |
| **FE-admin** | FE-5–FE-8 | `src/app/admin/**`, `src/features/admin/**`, `messages/et/admin.json` | `fe/` |

| | |
|---|---|
| **Loe enne** | [AGENTS.md](../../AGENTS.md), [mvp-plan.md](../mvp-plan.md) §3–§7, [roof-measurements.md](../domain/roof-measurements.md) (§1 sõnastik = UI-terminid, §2 ümardamine), `packages/contracts/openapi.yaml` |
| **Sisend teistelt** | Lead: `@roofit/contracts` (tüübid, `createApiClient`, MSW handlerid `@roofit/contracts/mocks`, fixture'id). Backendit **ei ole vaja** kuni integratsioonini. |
| **Väljund teistele** | Täielik UI, mis töötab mock-režiimis kõigi stsenaariumidega. Integraatorile: `pnpm dev:web` päris API vastu ilma koodimuudatusteta (ainult env). |
| **Ära tee** | Ära kirjuta API tüüpe käsitsi (impordi `@roofit/contracts`-ist). Ära muuda mocke ega fixture'eid (tee ettepanek). Ära puuduta `apps/api`-t ega teise FE-agendi kausta. Ära tee API-kõnesid otse `fetch`-iga mööda klienti. |
| **Ühised osad** | `src/components/ui` ja `src/lib` võib FE-klient/FE-admin **ainult täiendada** (uus komponent või funktsioon). Olemasoleva muutmine → märge STATUS.md logisse ja teise FE-agendi teavitamine. Uus komponent pannakse esmalt `features/<sinu>/components`-isse ja tõstetakse `ui`-sse alles siis, kui teine agent seda vajab. |
| **Kuidas testida ilma backendita** | `pnpm dev:web:mock` (MSW brauseris). Stsenaarium: lisa URL-ile `?mock=needs_manual` või kasuta mock-tööriistariba (FE-0.3). Vitest + Testing Library (MSW node). Playwright mock-režiimi vastu. |
| **Konventsioonid** | Andmed ainult TanStack Query hookidega `features/<x>/api/*.ts` failides. Iga päringuga vaade kuvab olekud „laadib“, „tühi“, „viga“ ja „andmed“. Kõik UI-tekstid `messages/et/*.json`-is (next-intl). Numbrid `formatNumber` / `formatArea` / `formatLength` abil (`src/lib/format.ts`, eesti formaat). Komponendid Tailwind + (soovi korral) shadcn/ui. |

**Frontendi MVP (M2a) on valmis, kui** kõik kliendi ja admini vood töötavad mock-režiimis algusest lõpuni, kõik olekud (sh vead ja `needs_manual_review`) on nähtavad, Playwright mockide vastu on roheline ja üleminek päris API-le vajab ainult env-muutujat `NEXT_PUBLIC_API_MOCK=0`.

---

## FE-0 Karkass — M · FE-alus · sõltub: 0.6

### FE-0.1 Struktuur ja kujundus
- **Tee:** kaustad (vt omanditabel), juur-layout, Tailwind teema (Roofiti stiil: grafiit/must, valge, üks rõhuvärv; fondid `next/font`-iga), põhikomponendid `ui/`: Button, Input, Select, Checkbox, Card, Badge, Table, Tabs, Dialog, Toast, Spinner, EmptyState, ErrorState.
- **Valmis kui:** näidisleht `/dev/ui` (ainult arenduses) kuvab kõiki komponente.

### FE-0.2 API klient
- **Tee:** `src/lib/api.ts`: `createApiClient('/api')` jagatud instantsina, vigade teisendamine `ApiError`-iks (sisaldab `Problem`-i), TanStack Query provider, vaikimisi `retry` ainult 5xx/võrguvigade korral, 401 → suunamine `/admin/login`-ile (ainult admin-marsruutidel).
- **Valmis kui:** ühiktest: 422 vastusest tuleb `ApiError` väljavigadega.

### FE-0.3 Mock-režiim
- **Tee:** `NEXT_PUBLIC_API_MOCK=1` korral käivitub MSW (`@roofit/contracts/mocks`) enne rakendust. Stsenaarium tuleb URL-ist `?mock=<stsenaarium>` ja salvestatakse küpsisesse. Väike ujuv tööriistariba (ainult mock-režiimis) stsenaariumi vahetamiseks. Käsk `pnpm dev:web:mock`.
- **Valmis kui:** `pnpm dev:web:mock` → `/dev/ui` lehel tagastab nupp „Testi API-t“ mock-tooted; stsenaariumi vahetus muudab vastust.

### FE-0.4 i18n ja vormindamine
- **Tee:** next-intl, `messages/et/{common,customer,admin}.json`, `src/lib/format.ts` (domeenidokumendi §2 ümardamine), ilmakaarte ja servatüüpide tõlked `common.json`-is (sõnastikust §1).
- **Valmis kui:** `format.ts` ühiktestid (nt `formatArea(92.376) === '92,4 m²'`).

### FE-0.5 Testiraamistik
- **Tee:** Vitest + Testing Library + MSW node, Playwright (`e2e-mock/` kaust, käivitab `dev:web:mock`), axe-core kontroll Playwrightis.
- **Valmis kui:** üks komponenditest ja üks Playwrighti test on rohelised; `pnpm --filter @roofit/web test` ja `pnpm --filter @roofit/web e2e:mock`.

> Pärast FE-0-i alustavad **FE-klient** ja **FE-admin** paralleelselt.

---

## FE-1 Aadressi sisestus — M · FE-klient · sõltub: FE-0

### FE-1.1 Avaleht
- **Tee:** `/` — pealkiri, lühike väärtuspakkumine („Saa oma katuse mõõdud ja päikesepaneelide paigutus mõne minutiga“), aadressi väli, 3 sammu selgitus.
- **Valmis kui:** leht töötab mobiilis (375 px) ja lauaarvutis.

### FE-1.2 Automaatne täitmine
- **Tee:** `AddressAutocomplete` (ARIA combobox): viivitus 250 ms, min 3 märki, nooleklahvid / Enter / Esc, olekud „laadib“, „tulemusi pole“ ja „viga“ (`?mock=errors`), vanemad päringud tühistatakse.
- **Valmis kui:** komponenditestid klaviatuurikasutuse ja kõigi olekute kohta.

### FE-1.3 Voo olek
- **Tee:** valitud aadress salvestatakse voo olekusse (`features/customer/flow-store.ts`, sessionStorage-varundusega, try/catch). Navigeerimine `/paring/hoone` lehele. Otse URL-ile tulles ilma olekuta suunatakse tagasi `/` lehele.
- **Valmis kui:** lehe värskendamine voo keskel ei kaota andmeid.

## FE-2 Hoone kinnitamine kaardil — L · FE-klient · sõltub: FE-1

### FE-2.1 Kaardikomponent
- **Tee:** `features/customer/components/BuildingMap.tsx` (MapLibre GL, `dynamic(..., { ssr: false })`). Aluskiht env-ist `NEXT_PUBLIC_BASEMAP_STYLE_URL` (ortofoto/satelliit; vaikimisi avalik tänavakaart, kuni allikas on valitud). Keskendub aadressile, suum ~19.
- **Valmis kui:** kaart laeb mock-režiimis, aadressi marker on nähtav.
- **Märkus:** kaardi aluskihi allikas (nt Maa- ja Ruumiameti ortofoto WMTS) lepitakse kokku Leadiga ja kirjutatakse `.env.example`-sse.

### FE-2.2 Hoonete kuvamine ja valik
- **Tee:** `GET /v1/buildings` → jalajäljed GeoJSON-kihina. Automaatselt valitakse `containsAddressPoint` või lähim. Klõps vahetab valikut. Valitud hoone on esile tõstetud. Lisaks nimekiri kaardi all (ligipääsetavus: valik ka ilma kaardita).
- **Valmis kui:** mock-stsenaariumid: 1 hoone, mitu hoonet, 0 hoonet.

### FE-2.3 Kinnitamine
- **Tee:** nupp „See on minu maja“ → `/paring/kontakt`. Link „Minu maja pole kaardil“ → `buildingId = null`, teade „mõõdame käsitsi“.
- **Valmis kui:** mõlemad teed salvestavad voo olekusse õige `buildingId`.

### FE-2.4 Mobiil ja testid
- **Tee:** kaart täislaiuses, nupud pöidla ulatuses. Ühiktestides on kaart asendatud, Playwrightis päris.
- **Valmis kui:** Playwright: aadress → hoone valik → kontaktileht (mock).

## FE-3 Kontakt ja saatmine — M · FE-klient · sõltub: FE-2

### FE-3.1 Vorm
- **Tee:** nimi, e-post, telefon (valikuline), märkused, nõusoleku märkeruut koos lingiga privaatsustingimustele (`NEXT_PUBLIC_PRIVACY_URL`), `consent.textVersion` konstandist. Valideerimine (react-hook-form + zod, piirangud lepingu järgi). Peidetud honeypot-väli `website`.
- **Valmis kui:** valideerimisvead on väljade juures; ligipääsetavad sildid.

### FE-3.2 Saatmine
- **Tee:** `POST /v1/roof-requests`. 202 → salvesta `id` + `publicToken` (sessionStorage + URL), suuna `/paring/{id}?token=…`. 422 → serveri väljavead vormi. 429 → teade koos ooteajaga. Topeltsaatmise vältimine.
- **Valmis kui:** komponenditestid 202/422/429.

## FE-4 Kliendi staatuse leht — M · FE-klient · sõltub: FE-3

### FE-4.1 Olekupäring
- **Tee:** `GET /v1/roof-requests/{id}?token=` iga 3 s järel, kuni olek on lõplik või möödub 2 min. Siis kuva „Võtab tavapärasest kauem, saadame tulemuse e-postiga“.
- **Valmis kui:** päringud lõppevad lõpliku oleku korral (test võltsitud taimeritega).

### FE-4.2 Olekuvaated
- **Tee:** `queued`/`measuring`: animatsioon + sammud („Leiame hoone“, „Mõõdame katust“, „Paigutame paneelid“). `measured`: kokkuvõttekaardid (katuse pindala, sobiv pind, paneelide arv, kWp, aastatoodang) + „Roofiti meeskond võtab ühendust“. Kui `summary: null`, siis ainult kinnitus. `needs_manual_review`: rahustav tekst. `failed`: vabandus + kontakt. 404: „Päringut ei leitud“.
- **Valmis kui:** iga olek on mock-stsenaariumiga nähtav ja testitud.

## FE-5 Admin: sisselogimine ja nimekiri — M · FE-admin · sõltub: FE-0

### FE-5.1 Sisselogimine ja kaitse
- **Tee:** `/admin/login` vorm, `POST /v1/auth/login`. Admin-layout kontrollib `GET /v1/auth/me`; 401 → login (koos `?next=`). Väljalogimine päises.
- **Valmis kui:** mockis `admin@roofit.test` / `password123` töötab, vale parool annab veateate.

### FE-5.2 Päringute nimekiri
- **Tee:** `/admin` tabel: aadress, klient, kuupäev, mõõtmise staatus (värviline Badge), müügi staatus, kWp. Filtrid (staatused), otsing (viivitusega), lehekülgede kaupa, filtrid URL-is. Värskendus iga 30 s järel.
- **Valmis kui:** tühi nimekiri (`?mock=empty`), viga ja paljud lehed on testitud.

## FE-6 Admin: päringu detail ja mõõdud — L · FE-admin · sõltub: FE-5

### FE-6.1 Lehe struktuur
- **Tee:** `/admin/paringud/[id]`: päis (aadress, klient koos kontaktiga, staatused, kuupäev, andmeallikas + kvaliteedi Badge), vahelehed **Kaart · Mõõdud · Paigutus · Aruanne**. Olekud: mõõtmine käib (päring iga 5 s järel), `needs_manual_review` / `failed` koos `measurementError`-iga.
- **Valmis kui:** kõik 5 fixture-katust ja kõik olekud avanevad ilma vigadeta.

### FE-6.2 Katuse kaart
- **Tee:** `features/admin/components/RoofMap.tsx`: tahud (täide, sildina ID), servad joontena tüübi järgi värvitud (legend: hari, nurgahari, neel, räästas, otsaserv, seinaliide), takistused, kihtide lülitid. Hover → tooltip (pikkus, tahu pindala, kalle). Klõps tahul → vastav rida tabelis tõstetakse esile (ühine valiku olek).
- **Valmis kui:** `hip-12x8-25` näitab 4 tahku, harja ja 4 nurgaharja õigete värvidega; värvid eristuvad ka värvipimedale (joonestiil + legend).

### FE-6.3 Mõõtmistabelid
- **Tee:** vahelehel „Mõõdud“:
  - **Kokkuvõte:** tahkude arv, pindala plaanis ja kaldes, servade pikkused tüübi kaupa.
  - **Katusetahud:** ID, pindala plaanis, pindala kaldes, kalle, asimuut + ilmakaar.
  - **Vihmaveesüsteem:** renni kogupikkus, lõigud (pikkus, suletud/avatud, torud), sise- ja välisnurgad, otsakorgid, lehtrid, torud ja nende kogupikkus, kasutatud reeglid (`rules`), räästa kõrgus koos märkega „hinnanguline“.
  - **Takistused:** tüüp, tahk, mõõdud.
  - **Hoiatused:** kood → inimloetav tekst (i18n), seotud tahk.
- **Valmis kui:** väärtused on ümardatud §2 järgi; `gable-10x8-30` tabelid vastavad domeenidokumendi oodatavatele väärtustele.

## FE-7 Admin: paneelide paigutus — M · FE-admin · sõltub: FE-6

### FE-7.1 Parameetrid
- **Tee:** vahelehel „Paigutus“: toote valik (`GET /v1/products`), servakauguste väljad (vaikeväärtused lepingust), paigaldussuund, tahkude kaasamine (märkeruudud, vaikimisi automaatne). „Arvuta uuesti“ → `POST …/layout`, laadimisolek, 409/422 käsitlus.
- **Valmis kui:** ümberarvutus uuendab kaarti ja tabelit ilma lehte värskendamata.

### FE-7.2 Paigutuse kuvamine
- **Tee:** paneelide kiht `RoofMap`-il (lülitatav), tabel tahkude kaupa (kaasatud või välistatud koos põhjusega, paneelid, kWp, kWh), kokkuvõte (paneelid, kWp, aastatoodang, sobiv pind), `production.method` + eeldused.
- **Valmis kui:** `gable-chimney` puhul on korstna ümber vaba ala kaardil nähtav.

## FE-8 Admin: aruanne, eksport ja haldus — M · FE-admin · sõltub: FE-7

### FE-8.1 Katuse skeem
- **Tee:** `RoofDiagram` (SVG, ülaltvaade, mõõtkavas): tahud koos pindala ja kaldega, servad koos pikkustega, renn ja torude asukohad sümbolitena, põhjanool, mõõtkava. Kasutatakse aruandes ja vahelehel „Aruanne“.
- **Valmis kui:** kõigi 5 fixture-katuse skeemid on loetavad (ilma kattuvate siltideta lihtsatel katustel).

### FE-8.2 Prinditav aruanne
- **Tee:** `/admin/paringud/[id]/aruanne`: A4 print-CSS, päis (Roofit, aadress, kuupäev, allikas, kvaliteet), skeem, tabelid (FE-6.3, FE-7.2), hoiatused, jalus. Nupp „Prindi / salvesta PDF“.
- **Valmis kui:** Chrome'i prindivaates mahub lihtsa katuse aruanne kahele lehele.

### FE-8.3 CSV
- **Tee:** brauseris genereeritud CSV (UTF-8 BOM, eraldaja `;`, koma kümnendmärgina Exceli jaoks): tahud, servad, vihmavesi, paigutus.
- **Valmis kui:** fail avaneb Excelis õigesti (test kontrollib sisu).

### FE-8.4 Haldus
- **Tee:** müügistaatuse vahetus, sisemärkmed (salvestus `PATCH`-iga, „salvestatud“ indikaator), „Mõõda uuesti“ koos kinnitusdialoogiga (409 → teade).
- **Valmis kui:** komponenditestid PATCH-i ja remeasure'i kohta.

## FE-9 Kõvendamine — FE MVP — M · FE-alus · sõltub: FE-4, FE-8

### FE-9.1 Ligipääsetavus
- **Tee:** axe kõigil lehtedel, klaviatuuriga läbitav kliendi voog, fookuse haldus dialoogides, kontrast vähemalt AA.
- **Valmis kui:** Playwright + axe ilma kriitiliste ja tõsiste vigadeta.

### FE-9.2 Vastupidavus
- **Tee:** error boundary'd (marsruudi tasemel), globaalne võrguvea toast, 401 käsitlus kõikjal, tühjad olekud üle kontrollitud, `slow` stsenaariumiga laadimisolekud.
- **Valmis kui:** kõik mock-stsenaariumid on läbi klikitud ja kontrollnimekiri PR-is täidetud.

### FE-9.3 E2E mockide vastu
- **Tee:** Playwright: (1) kliendi voog algusest lõpuni → `measured`, (2) `needs_manual`, (3) admin login → nimekiri → detail → ümberarvutus → aruanne → CSV.
- **Valmis kui:** CI-s roheline.

### FE-9.4 Demo
- **Tee:** README jaotis „Frontendi demo“: `pnpm dev:web:mock`, stsenaariumide nimekiri, testkasutaja.
- **Valmis kui:** **M2a:** inimene on demo üle vaadanud. STATUS.md logisse `M2a valmis`.

---

## FE-10 Admin: katuse parandus ja lidari ettepanekud (ADR 0003) — L · FE-admin · sõltub: CC-4

Vaheetapid FE-10.1, FE-10.2 ja FE-10.3: kirjeldused (Tee, Valmis kui), sõltuvused ja järjekord on [ADR 0003-s](../decisions/0003-roof-completion.md). Lukusta need [STATUS.md](STATUS.md) jaotises „Katuse täiendamine (ADR 0003)“.

## Häkatoni plaan (3 päeva)

Otsus 2026-11-21 (FE-meeskond): häkatoni ajal teeme frontendist ainult demo jaoks vajaliku osa. Ülejäänud vaheetapid jäävad plaani ja STATUS.md-sse alles, märkega „pärast häkatoni“.

| Päev | Vaheetapid | Sisu |
|---|---|---|
| **1. päev — vundament** (Lead, Faas 0 lühendatud) | 0.1–0.6 | Monorepo, `apps/web` (Next.js) ja tühi `apps/api` karkass, millest backend saab edasi minna. Leping v0.1 + v0.2.0 3D-väli (`Facet.vertexHeightsM`), tüüpide genereerimine (lükkame kohe GitHubi, et backend saaks alustada). Fixture'id ja MSW mockid: 5 sünteetilist katust ja Pilliroo tn 11 päris LOD2 andmetest. Ainult minimaalne CI ja STATUS.md täitmine, täielik CI jääb hilisemaks. |
| **2. päev — kliendi voog** | FE-0 (lühendatud), FE-1–FE-4 | Põhikomponendid, API klient, mock-režiim, `format.ts`, eestikeelsed tekstid. Avaleht ja aadressi automaatne täitmine. Hoone valik kaardil (MapLibre + Maa-ameti ortofoto). Kontaktivorm ja saatmine. Staatuse leht: „Mõõdame…“ → kokkuvõte (pindala, paneelid, kWp, kWh). |
| **3. päev — admin ja 3D** | FE-5, FE-6, FE-7, FE-8.2 | Sisselogimine ja päringute nimekiri. Detailvaade: 2D-katusekaart (tahud, servad), 3D-vahekaart (prototüüp `docs/prototypes/pilliroo-3d/` Reacti komponendiks) ja mõõtmistabelid. Paneelide paigutus kaardil ja „Arvuta uuesti“. Prinditav aruanne (FE-8.2), kui aega jääb. |

**Pärast häkatoni:** CSV eksport (FE-8.3), SVG-skeem (FE-8.1), müügistaatus ja märkmed (FE-8.4), ligipääsetavuse ja vastupidavuse kõvendamine (FE-9.1, FE-9.2), täielik E2E (FE-9.3).

**Testid häkatonil:** ainult `format.ts` ühiktestid ja üks Playwrighti läbimäng (kliendi voog → kokkuvõte). Vaheetappide „Valmis kui“ testipunktid, mis sellest välja jäävad, on PR-i kirjelduses ja STATUS.md logis märgitud „pärast häkatoni“.

**Demo lugu:** sisestad aadressi „Pilliroo tn 11“ ja valid hoone. Saad kokkuvõtte. Admin-vaates näed sama maja katuse mõõte ja 3D-mudelit koos paneelidega. Kõik see töötab mockidega (`pnpm dev:web:mock`), nii et backendit demoks vaja pole.
