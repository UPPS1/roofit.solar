# Backendi rada

## Agendi kontekst

Backendi rada jaguneb **kolme agendi** vahel. Kui agente on vähem, teeb üks agent mitu rolli järjest.

| Agent | Etapid | Kaust | Haru eesliide |
|---|---|---|---|
| **BE-uurija** | BE-0 | `docs/decisions/`, `apps/api/test-data/`, `spikes/` | `be/` |
| **BE-geomeetria** | BE-5 | `packages/roof-geometry/` | `geo/` |
| **BE-API** | BE-1–BE-4, BE-6–BE-8 | `apps/api/` | `be/` |

| | |
|---|---|
| **Loe enne** | [AGENTS.md](../../AGENTS.md), [mvp-plan.md](../mvp-plan.md) §4–§7, [roof-measurements.md](../domain/roof-measurements.md), `packages/contracts/openapi.yaml` |
| **Sisend teistelt** | Lead: leping, genereeritud tüübid (`@roofit/contracts`), fixture'id. BE-uurija → BE-API ja BE-geomeetria: ADR 0001 + toorandmete näidised. BE-geomeetria → BE-API: `@roofit/roof-geometry` avalik API. |
| **Väljund teistele** | Lepinguga täpselt ühilduv API. FE ei oota sind kunagi: tal on mockid. Integraatorile: töötav `docker compose` backend + demo-skript. |
| **Ära tee** | Ära muuda `openapi.yaml`-i ega genereeritud tüüpe (tee ettepanek). Ära puuduta `apps/web`-i. Ära pane võrgu- ega andmebaasikoodi `packages/roof-geometry` alla. |
| **Kuidas testida ilma frontendita** | `app.inject()` integratsioonitestid, iga vastus valideeritakse lepingu vastu. Swagger UI `/docs`. `apps/api/requests.http` (VS Code REST Client / JetBrains) kogu voo jaoks. |
| **Konventsioonid** | `src/modules/<feature>/{routes,service,repo,mapper}.ts`, teenused on puhtad (sõltuvused sisse süstitud), välised teenused `src/providers/<name>/` liidese taga, igal liidesel on `Fixture*` implementatsioon. |

**Backendi MVP (M2b) on valmis, kui** kogu voog (aadress → hooned → päring → mõõtmine → admin-vaade → paigutuse ümberarvutus) töötab ilma frontendita: FixtureProvideriga deterministlikult ja päris andmeallikaga vähemalt 3 testaadressil. Lepingutestid katavad 100% endpointidest.

---

## BE-0 Andmeallika spike — L · BE-uurija · sõltub: — (algab kohe)

**Eesmärk:** otsustada, kust tuleb katuse 3D-geomeetria (tahud, kõrgused) Eesti aadresside jaoks. See on projekti suurim risk.

### BE-0.1 Testaadresside komplekt
- **Tee:** koosta inimesega koos `apps/api/test-data/addresses.json`: 15 Eesti aadressi eri katusetüüpidega (viil, kelp, L-kujuline, mansard, lame, korstnaga, katuseakendega, ridaelamu, uus- ja vanaehitis, linn ja maa). Lisa iga aadressi juurde võimalusel käsimõõtmise tulemus (`manual` väli, võib esialgu puududa).
- **Valmis kui:** fail on olemas, iga kirje sisaldab `label`, `lat`, `lng`, `roofType`, `notes`.

### BE-0.2 Kandidaatide hindamine
- **Tee:** hinda vähemalt järgmisi allikaid (kontrolli ise, ära eelda):
  - Maa- ja Ruumiameti andmed: aadressiteenus (aadress → koordinaadid), ehitiste jalajäljed, 3D-hoonemudelid (LOD2), aerolaserskaneerimise (LiDAR) punktipilved, ortofotod
  - Google Maps Platform Solar API (Building Insights: katusesegmendid, kalle, asimuut)
  - kommertslikud katusemõõtmise teenused (nt EagleView, Nearmap jt), kui need Eestit katavad
- Kriteeriumid: katvus Eestis (kontrolli testaadressidel), kas annab tahud 3D-s / kalde / kõrgused, täpsus, andmete vanus, litsents (kas äriline kasutus on lubatud), hind 1000 päringu kohta, API latentsus, takistuste olemasolu.
- **Valmis kui:** võrdlusmaatriks on failis `docs/decisions/0001-roof-data-source.md` jaotises „Valikud“.

### BE-0.3 Prototüüp
- **Tee:** `spikes/roof-data/` skript (ei lähe toodangusse), mis 2 parima kandidaadi korral toob 3 testaadressi toorandmed ja näitab, et tahud on eraldatavad. Salvesta toorvastused faili `apps/api/test-data/raw/<provider>/<addressId>.*`.
- **Valmis kui:** toorandmed on salvestatud, lühike tulemuste tabel (mitu tahku leiti, kas kalle on usutav) on ADR-is.

### BE-0.4 Otsus
- **Tee:** ADR-i jaotised „Otsus“ (esmane allikas, varuallikas, käsitsi tee) ja „Tagajärjed“ (mida adapter BE-5.6 peab tegema, millised hoiatused on oodatavad, kulu). Esita inimesele kinnitamiseks.
- **Valmis kui:** ADR on staatusega `accepted` ja inimene on selle kinnitanud. **M1 saavutatud.** STATUS.md logisse: valitud allikas + järgmised sammud BE-3-le ja BE-5.6-le.

---

## BE-1 API karkass — M · BE-API · sõltub: 0.6

### BE-1.1 Rakenduse struktuur ja konfiguratsioon
- **Tee:** `src/app.ts` (buildApp, testitav), `src/server.ts` (listen), `src/config.ts` (Zod-valideeritud env, rakendus ei käivitu vigase konfiguratsiooniga), pino logimine koos `requestId`-ga, isikuandmete redaktsioon (`contact.*`, `email`, `password`).
- **Valmis kui:** vigane env annab selge veateate; logides on requestId.

### BE-1.2 Veakäsitlus
- **Tee:** globaalne error handler → `application/problem+json` (`Problem`, `ValidationProblem` skeemid). Abiklassid `NotFoundError`, `ConflictError`, `UpstreamError`. 404 tundmatutele marsruutidele.
- **Valmis kui:** testid kontrollivad kõigi veatüüpide kuju lepingu vastu.

### BE-1.3 Lepingu valideerimine
- **Tee:** päringute ja vastuste valideerimine `openapiDocument`-i põhjal (nt `fastify-openapi-glue` või oma Ajv plugin). Testides põhjustab skeemiga mittevastav vastus testi ebaõnnestumise, toodangus logitakse hoiatus. Swagger UI `/docs`.
- **Valmis kui:** test, mis tagastab meelega vigase vastuse, ebaõnnestub; `/docs` näitab kõiki endpointe.

### BE-1.4 Testiraamistik
- **Tee:** Vitest, `test/helpers/app.ts` (buildApp testkonfiguratsiooniga), `test/helpers/contract.ts` (`expectMatchesContract(res, operationId, status)`). Kataloogi `test/contract/` iga endpointi test lisatakse vastavas etapis.
- **Valmis kui:** `/health` lepingutest on roheline; `pnpm --filter @roofit/api test` on roheline.

## BE-2 Andmebaas — M · BE-API · sõltub: BE-1, 0.5

### BE-2.1 Prisma skeem
- **Tee:** mudelid `User`, `Session`, `Product`, `RoofRequest`, `RoofMeasurement`, `PanelLayout` (vt mvp-plan.md §5). Geomeetria ja massiivid JSONB-na. Indeksid: `RoofRequest(createdAt)`, `(measurementStatus)`, `(salesStatus)`. `publicTokenHash` (sha256).
- **Valmis kui:** `pnpm db:migrate` loob skeemi puhtale andmebaasile.

### BE-2.2 Seed
- **Tee:** `pnpm db:seed`: 2 toodet (`packages/contracts/fixtures/products.json`), admin-kasutaja env-ist (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`), päringud fixture'itest (kõik olekud).
- **Valmis kui:** seed on idempotentne (topeltkäivitus ei tee duplikaate).

### BE-2.3 Repositooriumid ja mapperid
- **Tee:** `repo.ts` iga mooduli jaoks, `mapper.ts` DB → lepingu DTO. Mapperi testid: DB-kirje → DTO vastab skeemile.
- **Valmis kui:** mapperi testid rohelised, testandmebaas isoleeritud (eraldi skeem või transaktsiooni tagasivõtt testi kohta).

## BE-3 Aadressid ja hooned — M · BE-API · sõltub: BE-1, BE-0

### BE-3.1 Geokodeerija liides
- **Tee:** `src/providers/geocoding/`: `GeocodingProvider { search(q, limit) }`, `FixtureGeocoder` (`addresses.json`), päris implementatsioon ADR-i järgi. Valik env-iga `GEOCODER=fixture|<real>`. Ajalõpp 3 s.
- **Valmis kui:** mõlema implementatsiooni ühiktestid; päris implementatsioon salvestatud vastusega (nock/msw-node).

### BE-3.2 `GET /v1/addresses/search`
- **Tee:** marsruut, LRU-vahemälu (5 min), rate limit (nt 30/min/IP), ajalõpp → 502 `UPSTREAM_TIMEOUT`.
- **Valmis kui:** lepingutestid 200/400/429/502.

### BE-3.3 Hoonete liides ja `GET /v1/buildings`
- **Tee:** `BuildingProvider { near(lat, lng, radiusM) }`, `FixtureBuildingProvider`, päris implementatsioon (jalajäljed ADR-i allikast). Arvuta `distanceM` ja `containsAddressPoint`, sorteeri kauguse järgi.
- **Valmis kui:** lepingutestid; ühiktest „punkt hoone sees → distanceM = 0“.

## BE-4 Päringud ja töösabajärjekord — M · BE-API · sõltub: BE-2, BE-3

### BE-4.1 `POST /v1/roof-requests`
- **Tee:** valideerimine (lepingust), honeypot `website` ≠ tühi → vasta 202 võltsitud ID-ga, aga ära salvesta. `publicToken` = 32 juhuslikku baiti base64url, salvestatakse ainult räsi. Salvesta nõusolek koos `acceptedAt`-iga. Lisa töö järjekorda. Kui `buildingId = null`, siis kohe `needs_manual_review` + `CUSTOMER_SKIPPED_BUILDING`.
- **Valmis kui:** lepingutestid 202/422/429; test „token tagastatakse, DB-s on ainult räsi“.

### BE-4.2 Järjekord ja worker
- **Tee:** pg-boss, töö `measure-roof` (`requestId`), 3 korduskatset eksponentsiaalse viivitusega, ajalõpp 120 s. Worker käivitub eraldi protsessina (`pnpm dev:worker`) või arenduses API-ga samas protsessis (`WORKER_INLINE=true`). Selles etapis on töö sisu ajutine kood, mis kasutab FixtureProviderit (päris töövoog tuleb BE-6.1-s).
- **Valmis kui:** integratsioonitest: POST → worker → olek `measured` (fixture-andmetega).

### BE-4.3 Olekumasin
- **Tee:** `transition(current, event)` puhas funktsioon. Lubatud üleminekud: `queued→measuring`, `measuring→measured|needs_manual_review|failed`, `measured|needs_manual_review|failed→queued` (remeasure). Kõik muu on `ConflictError`.
- **Valmis kui:** ühiktestid kõigi lubatud ja keelatud üleminekute kohta.

### BE-4.4 `GET /v1/roof-requests/{id}?token=`
- **Tee:** tokeni kontroll konstantse ajaga võrdlusega. Vale token või ID → 404 (mitte 401). `summary` arvutatakse kehtivast paigutusest. `PUBLIC_SUMMARY_ENABLED=false` → `summary: null`.
- **Valmis kui:** lepingutestid; test „vale token → 404“.

### BE-4.5 Rämpspostikaitse
- **Tee:** POST-i rate limit (5/h/IP), max 3 päringut e-posti kohta ööpäevas, keha suuruse limiit 16 kB.
- **Valmis kui:** testid 429 korral koos `Retry-After` päisega.

## BE-5 Katusegeomeetria — L · BE-geomeetria · sõltub: 0.2 (BE-5.6 sõltub ka BE-0-st)

**Pakett:** `packages/roof-geometry`. Puhas TypeScript, ilma I/O-ta, deterministlik. Avalik API eksporditakse `src/index.ts`-st ja dokumenteeritakse `packages/roof-geometry/README.md`-s, sest BE-API kasutab seda BE-6-s.

Sisemudel (ei ole API leping, aga stabiilne avalik tüüp):
```ts
type Vec3 = { x: number; y: number; z: number }           // EPSG:3301 meetrid, z = kõrgus maapinnast
type RoofModel = {
  facets: { id: string; vertices: Vec3[] }[]               // suletud, vastupäeva ülaltvaates
  obstacles: { id: string; type: ObstacleType; footprint: Vec3[]; heightM: number | null }[]
  footprint: Vec3[]
  groundZ: number
  source: { provider: string; quality: 'high' | 'medium' | 'low'; capturedAt: string | null }
}
measureRoof(model: RoofModel, rules?: Partial<DrainageRules>): RoofMeasurementResult   // vastab lepingu RoofMeasurement kujule (ilma id/measuredAt)
layoutPanels(m: RoofMeasurementResult, model: RoofModel, product, params): PanelLayoutResult
```

### BE-5.1 Tüübid ja projektsioon
- **Tee:** tüübid, `toLocal(lonLat) → EPSG:3301` ja `toWgs84()` (`proj4`), GeoJSON abifunktsioonid.
- **Valmis kui:** edasi-tagasi teisenduse test (viga < 1 mm) teadaoleva punktiga.

### BE-5.2 Tahu mõõdud ja testkatused
- **Tee:** tasandi sobitamine, `pitchDeg`, `azimuthDeg`, `orientation`, `areaPlanM2`, `areaSlopedM2`. Ehita `test/shapes/` generaatorid kõigile [testkatustele](../domain/roof-measurements.md#6-sünteetilised-testkatused-kohustuslik-testikomplekt) ja kirjuta analüütilised oodatavad väärtused faili `test/expected/*.json`.
- **Valmis kui:** `gable-10x8-30` ja `hip-12x8-25` tahkude väärtused on täpsusega 0,01. `l-shape-valley` oodatavad väärtused on kirjas ja dokumenteeritud.

### BE-5.3 Servade klassifitseerimine
- **Tee:** ühisservade leidmine (tipud tolerantsiga 0,05 m), kumerus, horisontaalsus, tüüp domeenidokumendi §3.2 järgi. 3D-pikkus.
- **Valmis kui:** kõigi testkatuste servatüübid ja pikkused vastavad oodatule; omaduspõhine test: iga tahu iga serv on täpselt ühes `Edge`-is.

### BE-5.4 Kokkuvõtted ja vihmaveesüsteem
- **Tee:** `totals`, rennilõigud, sise- ja välisnurgad, otsakorgid, lehtrid, torud, `rules` väljund (§3.3). Reeglid tulevad parameetrist, vaikeväärtused on konstandis `DEFAULT_DRAINAGE_RULES`.
- **Valmis kui:** `gable-10x8-30`: renn 20 m, 2 lõiku, 4 otsakorki, 2 toru. `hip-12x8-25`: 1 suletud lõik, 4 välisnurka, 0 otsakorki, 4 toru. `l-shape-valley`: vähemalt 1 sisenurk.

### BE-5.5 Takistused ja hoiatused
- **Tee:** takistuse sidumine tahuga (suurim kattuvus), hoiatused §5 järgi (`FLAT_ROOF`, `STEEP_FACET`, `SMALL_FACET`, `EAVE_HEIGHT_ESTIMATED`, `LOW_QUALITY_SOURCE`, `GEOMETRY_REPAIRED`). Vigase sisendi parandamine (iselõikuvus, dubleeritud tipud) või selge veaga keeldumine.
- **Valmis kui:** iga hoiatuse kohta on test; `flat-15x10` annab `FLAT_ROOF`.

### BE-5.6 Andmeallika adapter — sõltub: BE-0
- **Tee:** `src/adapters/<provider>.ts`: toorandmed → `RoofModel`. Testid BE-0.3-s salvestatud toorvastustega (kopeeri `test/fixtures/raw/`).
- **Valmis kui:** 3 päris aadressi toorandmed teisendatakse; tahkude arv ja kogupindala on usutavad (kirjas README-s); vigased toorandmed → `GEOMETRY_INVALID` viga, mitte crash.

### BE-5.7 Paneelide paigutus
- **Tee:** `layoutPanels` §3.4 järgi: kasutatav ala (servakaugused serva tüübi järgi, takistuste puhvrid), pööramine langussuunda, ruudustik, nihete otsing, välistamisreeglid koos põhjusega (`excludedReason`), `kwp`. Paneeli polügoonid teisendatakse tagasi WGS84-sse.
- **Valmis kui:** `gable-10x8-30` testtootega annab analüütiliselt kontrollitud paneelide arvu; `gable-chimney` puhul ei lõiku ükski paneel korstna puhvriga; põhjatahk on välistatud põhjusega `NORTH_FACING`. Jõudlus: 20 tahuga katus < 500 ms.

### BE-5.8 Fixture'ite kooskõla
- **Tee:** skript `pnpm --filter @roofit/roof-geometry fixtures:check`, mis arvutab testkatused ja võrdleb `packages/contracts/fixtures/measurements/*.json`-iga. Lahknevus → ettepanek Lead-agendile fixture'ite uuendamiseks (ära muuda fixture'eid ise).
- **Valmis kui:** skript töötab; lahknevused on parandatud või contract-changes.md-s kirjas.

## BE-6 Mõõtmise töövoog ja paigutuse API — M · BE-API · sõltub: BE-4, BE-5 (5.1–5.5, 5.7; päris allika jaoks 5.6)

### BE-6.1 `measure-roof` töö
- **Tee:** `RoofDataProvider` liides (`src/providers/roof-data/`), `FixtureRoofDataProvider` (sünteetilised katused aadressi ID järgi), päris provider ADR-i järgi (kasutab BE-5.6 adapterit). Töövoog: hoone → toorandmed → `RoofModel` → `measureRoof` → salvesta `RoofMeasurement` (+ `raw`) → vaikepaigutus → `measured`. Vead kaardistatakse: puuduvad andmed → `needs_manual_review` + `NO_ROOF_DATA`; tehniline viga pärast korduskatseid → `failed`.
- **Valmis kui:** integratsioonitestid iga lõppoleku kohta; 5 testkatust läbivad kogu töövoo.

### BE-6.2 Toodangu hinnang
- **Tee:** `ProductionEstimator` liides, `SimpleEstimator` (tabel §3.5), välise teenuse estimator (nt PVGIS, tahu kaupa, vahemälu `lat/lng/tilt/azimuth` järgi, ajalõpp 5 s, viga → `simple` varuvariant). `production.assumptions` täidetakse.
- **Valmis kui:** ühiktestid mõlemale; välise teenuse vastused salvestatud ja taasesitatud.

### BE-6.3 `POST /v1/admin/roof-requests/{id}/layout` ja `GET /v1/products`
- **Tee:** ümberarvutus antud parameetritega, vana paigutus `isCurrent = false`. 409, kui mõõtmist pole või see käib. Tooted andmebaasist.
- **Valmis kui:** lepingutestid 200/401/404/409/422.

## BE-7 Admin API ja autentimine — M · BE-API · sõltub: BE-2 (võib teha BE-3/4-ga paralleelselt)

### BE-7.1 Autentimine
- **Tee:** `POST /v1/auth/login` (argon2id, konstantne aeg ka olematu kasutaja korral), seanss andmebaasis, küpsis `rf_session` (httpOnly, `SameSite=Lax`, toodangus `Secure`, 7 päeva). `logout`, `me`. Login rate limit (5/min/IP + e-post). `requireStaff` plugin.
- **Valmis kui:** lepingutestid; test „admin-endpoint ilma küpsiseta → 401“.

### BE-7.2 `GET /v1/admin/roof-requests`
- **Tee:** filtrid, otsing (`ILIKE` aadressil, nimel, e-postil), lehekülgede kaupa, sorteerimine `createdAt desc`, `kwp` kehtivast paigutusest.
- **Valmis kui:** lepingutestid; filtrite kombinatsioonide test seed-andmetega.

### BE-7.3 `GET` ja `PATCH /v1/admin/roof-requests/{id}`
- **Tee:** täisdetail (mõõtmine + kehtiv paigutus), PATCH `salesStatus`/`internalNotes` + `updatedById`.
- **Valmis kui:** lepingutestid 200/401/404/422.

### BE-7.4 `POST …/remeasure`
- **Tee:** olekumasina kaudu tagasi `queued`, uus töö. 409, kui käib juba (`queued`/`measuring`).
- **Valmis kui:** lepingutestid 202/409.

## BE-8 Kõvendamine — BE MVP — M · BE-API · sõltub: BE-6, BE-7

### BE-8.1 Lepingu katvus
- **Tee:** skript `pnpm --filter @roofit/api contract:coverage`: iga `operationId` × iga dokumenteeritud staatuskood, millel on test. CI-s on lävend 100% operatsioonidest ja kõik 2xx vastused.
- **Valmis kui:** skript on roheline.

### BE-8.2 Turvalisus
- **Tee:** `@fastify/helmet`, CORS ainult `WEB_ORIGIN`, keha suuruse limiidid, isikuandmete redaktsiooni test logidele, sõltuvuste audit (`pnpm audit` CI-s, ainult hoiatus).
- **Valmis kui:** kontrollnimekiri on PR-is täidetud.

### BE-8.3 GDPR
- **Tee:** säilitusaeg `RETENTION_MONTHS` (vaikimisi 24), igaöine töö anonüümib vanemate päringute kontaktandmed. Admin-skript isiku andmete kustutamiseks e-posti järgi (`pnpm --filter @roofit/api gdpr:erase <email>`).
- **Valmis kui:** test anonüümimise kohta.

### BE-8.4 Docker
- **Tee:** `apps/api/Dockerfile` (mitmeastmeline, api ja worker samast image'ist, erinev käsk), `docker-compose.backend.yml` (postgres + api + worker + migratsioon).
- **Valmis kui:** `docker compose -f docker-compose.backend.yml up` → `/health` OK, seed'itud andmed nähtavad.

### BE-8.5 Demo
- **Tee:** `apps/api/requests.http` kogu voo kohta + `scripts/demo-backend.sh` (curl: otsing → hooned → POST → oota `measured` → login → detail → layout). README jaotis „Backendi demo“.
- **Valmis kui:** **M2b:** demo töötab FixtureProvideriga ja päris allikaga 3 testaadressil; inimene on demo üle vaadanud. STATUS.md logisse `M2b valmis`.

## BE-0.5, BE-5.9–5.10, BE-9 Katuse täiendamine (ADR 0003) — L · BE-uurija, BE-geomeetria, BE-API

Vaheetapid BE-0.5, BE-5.9, BE-5.10, BE-9.1, BE-9.2 ja BE-9.3: kirjeldused (Tee, Valmis kui), sõltuvused ja järjekord on [ADR 0003-s](../decisions/0003-roof-completion.md). Lukusta need [STATUS.md](STATUS.md) jaotises „Katuse täiendamine (ADR 0003)“.
