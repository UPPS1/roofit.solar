# Lepingumuudatuste ettepanekud

> **Märkus (2026-12-15):** päris hoonete andmed, fixture'id, MSW mockid ja mock-režiim (`dev:web:mock`, `e2e:mock`, `?mock=`), demolehed, prototüübid, `docs/validation/`, `tools/fixtures` ja `.env.example` on repost eemaldatud. Allpool olevad viited neile on ajaloolised.

Protsess: [AGENTS.md → Lepingu muutmise protsess](../../AGENTS.md#lepingu-muutmise-protsess). Ettepaneku võib kirjutada iga agent, rakendab ainult Lead.

**Olekud:** `ettepanek` · `nõusolek ootel` (murdev muudatus, ootab teist rada) · `rakendatud vX.Y.Z` · `tagasi lükatud` (põhjusega)

## Mall

```
### CC-<n>: <lühike pealkiri>
- Esitaja: <roll> · <kuupäev> · seotud vaheetapp: <ID>
- Tüüp: lisav | murdev
- Muudatus: <skeem/endpoint, mis täpselt muutub>
- Põhjus: <miks praegusest ei piisa>
- Mõju: FE … / BE … / fixture'id …
- Nõusolek (ainult murdev): FE ☐  BE ☐
- Olek: ettepanek
```

## Ettepanekud

### CC-1: tahu tippude kõrgused 3D-vaate jaoks
- Esitaja: Lead (FE-meeskond) · 2026-11-21 · seotud vaheetapp: 0.3, FE-6 (3D-vahekaart)
- Tüüp: lisav
- Muudatus: `Facet.vertexHeightsM` (valikuline `number[]`): iga `polygon.coordinates[0]` tipu kõrgus maapinnast meetrites, sama järjekord ja pikkus kui välimisel rõngal.
- Põhjus: `Position` on ainult `[lon, lat]`, seega lepingust ei saa katust 3D-s joonistada. Häkatoni demo vajab admin-detailis 3D-vaadet (inimese otsus 2026-11-21). EHR-i LOD2 (Maa- ja Ruumiamet, 3D-kaksiku API) annab tahkude tippude kõrgused otse, näide: `docs/prototypes/maja-a-3d/`.
- Mõju: FE: 3D-vahekaart kasutab välja, kui see on olemas, muidu tuletab kuju `pitchDeg` + `building.eaveHeightM` põhjal. BE: täidab välja, kui andmeallikas annab kõrgused (LOD2 annab); väli on valikuline, seega olemasolev kood ei murdu. Fixture'id (0.4): sünteetilistel katustel ja testmaja A näidisel on väli täidetud.
- Olek: rakendatud v0.2.0

### CC-2: fixture'id genereerida paketiga `@roofit/roof-geometry`
- Esitaja: BE-geomeetria · 2026-11-21 · seotud vaheetapp: BE-5.8
- Tüüp: lisav (lepingu skeem ei muutu; muutuvad ainult fixture'ite väärtused)
- Muudatus: `packages/contracts/scripts/build-fixtures.ts` arvutab mõõtmised ja paigutused oma `src/fixture-engine`-iga. Ettepanek: kasutada selle asemel `@roofit/roof-geometry` funktsioone `measureRoof`, `layoutPanels` ja `simpleSpecificYield`. Sünteetiliste katuste tipud võivad jääda samaks (`scripts/fixtures/roofs.ts`). Kontroll: `pnpm --filter @roofit/roof-geometry fixtures:check`.
- Põhjus: kontrollskript (BE-5.8) leidis 6 fixture'ist 3 lahknevusega. `flat-15x10`, `gable-10x8-30` ja `gable-chimney` klapivad täielikult. Lahknevused:
  1. **Toodang (`annualKwh`), `hip-12x8-25`, `l-shape-valley`, `maja-a`:** mõlemad mootorid kasutavad §3.5 `simple` meetodit, aga erinevate „ligikaudsete“ suunateguritega (ida/lääs: fixture ≈ 0,65, roof-geometry 0,80). Otsus on vaja: üks tabel, ideaalis PVGIS-iga kontrollitud. Kui tabel jääb roof-geometry-sse, kasutavad seda ka fixture'id.
  2. **`building.eaveHeightM` (`maja-a`):** fixture 5,615 m, roof-geometry 3,76 m. roof-geometry kasutab madalaima räästa kõrgust (vihmaveetoru algab sealt). Ettepanek: kirjutada see määratlus roof-measurements.md §1-sse.
  3. **`drainage.downpipeLengthM` (`maja-a`):** fixture 50,535 (= 9 × 5,615, §3.3 sõna-sõnalt), roof-geometry 33,24 (lõigu kaupa: torude arv × lõigu madalaim räästas). Ühel kõrgusel räästastega on tulemus sama. Ettepanek on juba STATUS logis (BE-5.4): täpsustada §3.3.
  4. **`maja-a` lame tahu F3 serv (7,68 m):** fixture `eave`, roof-geometry `wall`. Serv on hoone jalajäljest 2,5 m sees. Fixture'i jalajälg on EHR-ist, katus LOD2-st, ja need on ~1 m nihkes. roof-geometry reegel: lame tahu välisserv, mis on jalajäljest > 1 m sees, kuulub katusel olevale pealisehitisele (`wall`). Ettepanek: kasutada `maja-a` jalajäljena LOD2 põhjapinda (sama allikas, mis katusel), nagu teeb adapter `lod2-ee`.
  5. **`maja-a` paigutus:** F3 (lame) 15 vs 14 paneeli. Põhjus on ruudustiku erinev joondus lamedal tahul (roof-geometry joondab pikima serva järgi). Mõlemad on lubatud; fixture peaks näitama sama tulemust, mida API annab.
- Mõju: FE: mockides muutuvad numbrid (renni pikkus, torud, toodang, ühe paneeli võrra paigutus), kuju ei muutu. BE: API ja mockid annavad samad numbrid; BE-8 lepingutestides saab võrrelda täpselt. Fixture'id: genereerida uuesti, `pnpm --filter @roofit/roof-geometry fixtures:check` peab olema roheline.
- Lahendus (Lead, 2026-11-21): generaator kolis `packages/contracts/scripts/` → **`tools/fixtures`** (`@roofit/fixture-builder`, `pnpm fixtures:build`), sest `contracts` ei saa sõltuda `roof-geometry`-st (see sõltub `contracts`-ist, tsükkel). Mõõtmised ja paigutused tulevad `measureRoof` / `layoutPanels`-ist. Punktid: (1) toodang = `simpleSpecificYield`, tabel kirjas roof-measurements.md §3.5; (2) `eaveHeightM` = madalaim räästas, §1; (3) torude pikkus lõigu kaupa, §3.3; (4) `maja-a` jalajälg LOD2 põhjapinnast (EHR-i jalajälg jääb ainult kaardi hoonekandidaadiks); (5) paigutus tuleb roof-geometry-st. Fixture'ides on mõõdud ümardatud 3 komakohani, koordinaadid ja tippude kõrgused täpsusega (ümardamine muutis `maja-a` F4 paneelide arvu). CI: `fixtures:build` + diff ja `fixtures:check`. MSW „Arvuta uuesti“: samade parameetritega tagastab fixture'i paigutuse; muudetud parameetritega lähend (`contracts/src/fixture-engine/layout.ts`, sama toodangutabel).
- Olek: rakendatud (leping v0.2.0 ei muutu, muutusid ainult fixture'ite väärtused)

### CC-3: valideerimisvea vastus `login` ja `listRoofRequests` jaoks
- Esitaja: BE-API · 2026-11-21 · seotud vaheetapp: BE-1.3 (ja BE-7.1, BE-7.2)
- Tüüp: lisav (uus vastuse kood ainult väljundis)
- Muudatus: `POST /v1/auth/login` lisada `'400': $ref BadRequest` (või `'422': ValidationFailed`). `GET /v1/admin/roof-requests` lisada `'400': $ref BadRequest`.
- Põhjus: API valideerib iga päringu lepingu vastu (BE-1.3). Neil kahel operatsioonil pole dokumenteeritud vastust vigase sisendi jaoks: login ilma `email`/`password` väljata, vigane `status` või `limit` filter. Praegu vastab API 400 `ValidationProblem`, aga range kontroll (testid) loeb selle dokumenteerimata staatuseks. Teised operatsioonid on kaetud: 422 → `ValidationProblem`, 400 → `Problem`, ainult 404 → 404 (vale ID/token, BE-4.4).
- Mõju: FE: login ja admin-nimekiri peavad 400-t näitama tavalise veana (kontrollib ka klient). BE: muudatust pole vaja, API vastab juba nii. Fixture'id: puuduvad.
- Olek: ettepanek

### CC-9: AI-parandused 3D-mudelis ja fotod hoone sammus
- Esitaja: kasutaja + Claude · 2026-11-21 · seotud vaheetapp: AI-1, AI-2, CC-8
- Tüüp: lisav (uus endpoint, uued valikulised väljad, uus skeem `StartBuildingRefinement`)
- Muudatus: `RoofRefinement.refinedLayout` (valikuline, `PanelLayout | null`): kehtiv paigutus koos agendi takistustega. `POST /v1/buildings/{buildingId}/photos` (`uploadBuildingPhotos`, multipart nagu `uploadRoofPhotos`) → 201 `RoofPhotoUploadResult`. `startBuildingRefinement` valikuline keha `StartBuildingRefinement { photoIds }`. `CreateRoofRequest.photoIds` (valikuline): hoone sammu fotod seotakse päringuga.
- Põhjus: kasutaja otsus 2026-11-21: AI peab 3D-mudelit päriselt täiustama (takistused 3D-s, paigutus nendega), mitte ainult ettepanekuid näitama; fotod lisatakse hoone sammus enne 3D-mudeli nägemist, et AI arvestaks neid kohe.
- Mõju: FE: hoone sammus fotode samm enne katuse eelvaadet; `RoofExplorer`-is lüliti „AI-parandustega“ (takistused 3D-s ja kaardil, paigutus `refinedLayout`). BE: `roof_refinements.refinedLayout`, `roof_photos.buildingId` (+ `requestId` valikuline, siduta foto kustub 7 päeva pärast); ülevaatust sama fotokomplektiga kasutatakse uuesti. Varjurežiim jääb: salvestatud mõõtmine ja paigutus ei muutu.
- Olek: rakendatud v0.8.0

### CC-8: AI-ülevaatus katuse eelvaates (hoone kinnitamise samm)
- Esitaja: kasutaja + Claude · 2026-11-21 · seotud vaheetapp: AI-1, CC-5
- Tüüp: lisav (kaks uut avalikku endpointi, olemasolevad skeemid)
- Muudatus: `GET /v1/buildings/{buildingId}/refinements` (`listBuildingRefinements`) → `RoofRefinementList`; `POST /v1/buildings/{buildingId}/refinements` (`startBuildingRefinement`) → 202 `RoofRefinement`. Hoone ülevaatusel on `measurementId` = ülevaatuse enda id (eelvaate mõõtmist ei salvestata). 409 `AI_DISABLED` / `AI_DAILY_LIMIT`, 404 `NO_ROOF_DATA` / `GEOMETRY_INVALID`.
- Põhjus: kasutaja otsus 2026-11-21: kõik admin-vaate vahekaardid, ka „AI“, peavad olema ka lehel `/paring/hoone`.
- Kulukaitse (avalik endpoint, iga ülevaatus maksab kuni `AI_BUDGET_CENTS`): sama hoone lõpetatud või käiv ülevaatus (30 päeva) tagastatakse uue asemel; 3 käivitust/h/IP; päevas kokku `AI_PUBLIC_DAILY_LIMIT` (vaikimisi 20).
- Mõju: FE: „AI“ vahekaart ühises katusevaates (`RoofExplorer`) nii adminis kui kliendil. BE: `roof_refinements.buildingId`, `requestId`/`measurementId` valikuliseks; refine-roof töö mõõdab hoone ise, kui päringut pole. Mockid mõlemale.
- Olek: rakendatud v0.7.0

### CC-5: katuse eelvaade hoone kinnitamise sammus (mõõdud, 3D, paigutus enne päringut)
- Esitaja: kasutaja + Claude · 2026-11-21 · seotud vaheetapp: FE-2.3, BE-6.3
- Tüüp: lisav (kaks uut avalikku endpointi, uus skeem `BuildingRoof`, uus parameeter `BuildingId`)
- Muudatus: `GET /v1/buildings/{buildingId}/roof` (`getBuildingRoof`) → `BuildingRoof` (`buildingId`, `measurement: RoofMeasurement`, `layout: PanelLayout | null`, vaikepaigutus esimese aktiivse tootega). `POST /v1/buildings/{buildingId}/layout` (`previewBuildingLayout`, keha `LayoutParams`) → `PanelLayout`. Mõlemad arvutavad iga kord uuesti ega salvesta midagi, `id`-d on ajutised. 404 = `NO_ROOF_DATA` / `GEOMETRY_INVALID`.
- Põhjus: kasutaja otsus 2026-11-21: klient peab juba hoone kinnitamise lehel (`/paring/hoone`) nägema kogu admin-vaate sisu: katuse kaarti, 3D-mudelit, mõõtmistabeleid ja paigutust koos parameetritega.
- Mõju: FE: `/paring/hoone` näitab valitud hoone kohta samu vahekaarte kui admin (Kaart · 3D · Mõõdud · Paigutus). BE: mõõdab `RoofDataProvider`-iga (LOD2 / fixture) ilma andmebaasi kirjutamata, kiiruspiirang nagu `findBuildings`. Mockid: mõlemad operatsioonid fixture-hoonetele.
- Olek: rakendatud v0.4.0

### CC-4: katuse 3D-vaade ja paigutus kliendi staatuse lehel
- Esitaja: Lead (FE-meeskond) · 2026-11-21 · seotud vaheetapp: FE-4.2, BE-4.4
- Tüüp: lisav (uus valikuline väli ainult väljundis)
- Muudatus: `PublicRoofRequest.roofView` (valikuline, `PublicRoofView | null`). Uus skeem `PublicRoofView` (`footprint`, `facets`, `edges`, `panels`, `perFacet`) kasutab olemasolevaid skeeme `GeoJsonPolygon`, `Facet` (koos `vertexHeightsM`-iga), `Edge`, `PlacedPanel` ja `FacetLayout`. `null` samadel tingimustel kui `summary` (mõõtmine pole valmis või `PUBLIC_SUMMARY_ENABLED=false`).
- Põhjus: kasutaja otsus 2026-11-21: klient peab staatuse lehel alati nägema oma maja 3D-mudelit koos paneelidega ja paigutust, mitte ainult numbreid. Avalik vastus andis seni ainult kokkuvõtte. Vihmaveesüsteem, hoiatused, takistused ja andmeallikas jäävad endiselt ainult töötajale.
- Mõju: FE: staatuse lehel 3D-vaade ja paigutuse tabel, kui `roofView` on olemas. BE: `toPublic` täidab välja kehtivast mõõtmisest ja paigutusest. Kuni seda pole, väli puudub ja klient näeb ainult kokkuvõtet. Mockid: `getRoofRequestPublic` annab `roofView`. Fixture'id ei muutu.
- Olek: rakendatud v0.3.0

### CC-6: AI-agendi täpsustused (ortofoto järgi, varjurežiim)
- Esitaja: Lead (FE-meeskond, AI-1) · 2026-11-21 · seotud vaheetapp: AI-1
- Tüüp: lisav (kaks uut admin-endpointi, uued skeemid)
- Muudatus: `GET /v1/admin/roof-requests/{requestId}/refinements` (`listRoofRefinements`) → `RoofRefinementList` (uusim esimesena). `POST …/refinements` (`startRoofRefinement`) → 202 `RoofRefinement` (`queued`); 409 `AI_DISABLED` / `NO_MEASUREMENT` / `REFINEMENT_RUNNING`. Uued skeemid: `RefinementStatus`, `RoofRefinement`, `RefinementObstacle`, `FacetFinding`, `FacetFindingKind`, `RefinementLayoutImpact`, `RoofRefinementList`. Mõisted lisatud roof-measurements.md §1-sse.
- Põhjus: kasutaja otsus 2026-11-21: AI-agent (mitte töötaja) peab automaatset mõõtmist täpsustama. Esimene samm: agent võrdleb mõõtmist Maa- ja Ruumiameti ortofotoga ja teeb ettepanekuid; mudelit ei muudeta (varjurežiim), töötaja näeb ettepanekuid admin-vaates. Kliendi fotod tulevad AI-2-s.
- Mõju: FE: admin-detailis vahekaart „AI“ (kokkuvõte, ettepanekud plaanil, tabelid, „Käivita AI-ülevaade“). Kliendile midagi ei muutu. BE: `refine-roof` töö (Claude Managed Agents), tabel `roof_refinements`. Mockid: mõlemad operatsioonid, testmaja A-l on valmis ülevaade (`fixtures/refinements/maja-a.json`, genereerib `tools/fixtures`), uus ülevaade valmib mockis 5 s-ga.
- Olek: rakendatud v0.5.0

### CC-7: kliendi fotod AI-agendile (vabatahtlik)
- Esitaja: Lead (AI-2 sessioon) · 2026-11-21 · seotud vaheetapp: AI-2
- Tüüp: lisav (uued endpointid, uued valikulised väljundväljad)
- Muudatus:
  - `POST /v1/roof-requests/{requestId}/photos?token=` (`uploadRoofPhotos`, avalik, `multipart/form-data`): `photos` (1–10 faili, igaüks ≤ 10 MB, JPEG/PNG/WebP/HEIC) ja `consent=true`. Vastus 201 `RoofPhotoUploadResult` (`items`, `photoCount`, `maxPhotos`). Vead: 404 (vale ID või token), 409 `PHOTO_LIMIT_REACHED` (> 10 fotot päringu kohta), 413 `PHOTO_TOO_LARGE`, 415 `PHOTO_TYPE_UNSUPPORTED`, 422 (nõusolek või fail puudub), 429.
  - `GET /v1/admin/roof-requests/{requestId}/photos` (`listRoofPhotos`) → `RoofPhotoList` (vanim esimesena; `RoofPhoto`: `id`, `createdAt`, `expiresAt`, `widthPx`, `heightPx`, `sizeBytes`).
  - `GET /v1/admin/roof-requests/{requestId}/photos/{photoId}` (`getRoofPhotoContent`) → `image/jpeg`.
  - Valikulised väljad: `PublicRoofRequest.photoCount` ja `RoofRefinement.photoIds` (kuni 4 fotot, mida agent nägi).
- Põhjus: kasutaja soov: kliendi fotod aitavad mudelit täpsustada (korstnad, katuseaknad, mida ortofotol pole näha). Fotode lisamine on kliendile vabatahtlik. Fotosid kasutab AI-agent, mitte töötaja.
- Mõju:
  - FE: staatuse lehel vabatahtlik fotode samm nõusolekureaga. Admin AI-vahekaardil pisipildid.
  - BE: tabel `roof_photos`, salvestus kettale (`PHOTO_STORAGE_DIR`). Metaandmed (sh EXIF GPS) eemaldatakse, foto vähendatakse ≤ 1568 px-ni ja kustutatakse `RETENTION_MONTHS` järel. `refine-roof` saadab agendile kuni 4 uusimat fotot.
  - Mockid: kõik kolm operatsiooni, testmaja A-l on üks joonistatud näidisfoto.
- Olek: rakendatud v0.6.0
- NB: harul `frontend` on ettepanek „CC-4: mõõtmise parandus ja versioonid“, sealne leping on v0.3.0. `main`-is on CC-4 ja v0.3.0–v0.6.0 juba kasutusel, nii et merge'imisel tuleb see ettepanek ümber nummerdada (järgmine vaba on CC-8, versioon ≥ 0.7.0).

### CC-10: foto pildistamisinfo (pildistamisjuhend, roadmap D)
- Esitaja: Lead (FE-meeskond) · 2026-11-23 · seotud vaheetapp: CC-10, FE-11.1–11.3, BE-10.1
- Tüüp: lisav (uus valikuline sisendväli, uus valikuline väljundväli, uued skeemid)
- Muudatus:
  - `RoofPhotoUpload.captures` (valikuline, `uploadRoofPhotos` ja `uploadBuildingPhotos`): üks JSON-osa (`application/json`), massiiv samas järjekorras nagu `photos`, `null` fotol, mille kohta infot pole.
  - `RoofPhotoCapture`: `kind` (`PhotoKind`: wall, corner, eave, roof, attic, other), `spotId`, `walls` (0–2 `GeoJsonLineString`, pildistatud põhjajoone servad), `facingDeg` (seina välisnormaal), `sideSource` (`PhotoSideSource`: guide, device, customer), `camera` (`PhotoCamera`: `position`, `accuracyM`, `headingDeg`, `pitchDeg`), `qualityWarnings` (`PhotoQualityWarning`: blurry, dark, overexposed, low_resolution).
  - `RoofPhoto.capture` (valikuline) admin-vastuses.
  - Vigane kirje → 422, `errors[].field` nt `captures[1].facingDeg`.
- Põhjus: roadmap D. Klient pildistab juhendi järgi ja iga foto on seotud seina ja suunaga, et AI ei peaks oletama, mida foto näitab. Seinad on jooned, mitte id-d, sest seinte id-d sõltuvad algoritmist (`apps/api/src/facade/walls.ts` ja veebi oma erinevad).
- Mõju:
  - FE: FE-11.1–11.2 pildistamisjuhend saadab `captures`. FE-11.3 admin näeb fotosid seinte kaupa.
  - BE: BE-10.1 parsib `captures`, salvestab `roof_photos` juurde (nt JSON veerg), tagastab `RoofPhoto.capture` ja annab fassaadilugejale ning AI täpsustajale (seina joon ja suund iga foto juures). Kaamera asukoht on isikuandmed: kustub koos fotoga (`RETENTION_MONTHS`). EXIF eemaldatakse endiselt.
  - Mockid: mõlemad üleslaadimised kontrollivad `captures`-it (`src/mocks/captures.ts`). Päringu fotodel on `capture` admin-nimekirjas, hoone sammu fotodel jäetakse see meelde foto id järgi.
- Olek: rakendatud v0.9.0

### CC-11: kaldaerofotod seinte kaupa ja kaamera asendi parandus (roadmap A)
- Esitaja: Lead (Lead + FE sessioon) · 2026-11-23 · seotud vaheetapp: CC-11, A1, A2, A4
- Tüüp: lisav (uued admin-endpointid, uued skeemid; olemasolevaid ei muudeta)
- Muudatus:
  - `GET /v1/admin/roof-requests/{requestId}/oblique-photos` → `ObliquePhotoList`: seinad (`ObliqueWall`: id, suund, põhjajoon, fotod parimast alates) ja fotod (`ObliquePhoto`: Fotoladu id, kuupäev, viide, suund, kaamera asendi kokkuvõte, maja väljalõike suurus, LOD2 katus väljalõikel pikslites koos klõpsatavate punktidega).
  - `POST /v1/admin/roof-requests/{requestId}/oblique-photos` → 202: otsi uuesti (töö `find-oblique`, ka 30 päeva vahemälu mööda). 409 `OBLIQUE_DISABLED`, `NO_MEASUREMENT`.
  - `GET /v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/crop` → `image/jpeg` maja väljalõige.
  - `POST /v1/admin/roof-requests/{requestId}/oblique-photos/{obliquePhotoId}/pose` (`ObliquePoseCorrection`: 4–12 punkti `pointId` + `x`, `y` väljalõike pikslites) → uuendatud `ObliquePhoto`, `pose.source = admin`, `pose.rmsPx`. 422 (tundmatu punkt, alla 4 punkti), 409 `NO_CROP`.
- Põhjus: A2 automaatne asend on 3–8 m nihkes ja servade järgi täpsustus tabab maja ~pooltel kaadritel. ≤ 0,5 m täpsuseks klõpsab admin 4–6 katusenurka (ADR 0004 §3). FE ei arvuta projektsiooni ise: API annab katuse joonise juba väljalõike pikslites ja võtab vastu klõpsud.
- Fassaadi tulemus (`/facade`, praegu väljaspool lepingut) tuleb eraldi CC-12-ga koos A3-ga, et see PR jääks väikeseks.
- Mõju:
  - FE (A4): admin-vaade näitab väljalõikeid seinte kaupa, katuse joonist ja klõpse; viide „Kaldaerofoto <kuupäev>, Maa- ja Ruumiamet“ iga pildi juures. Kliendile midagi ei näidata (ADR 0004 §5).
  - BE (A4 backend): endpointid `oblique_photos` peale; joonis = LOD2 katus projitseeritud salvestatud asendiga; parandus = `refinePoseOnPoints` (roof-geometry).
  - Mockid: testmaja A päringul üks kaldaerofoto (joonistatud näidisfoto väljalõikena), klõpsud nihutavad joonise.
- Olek: rakendatud v0.10.0

### CC-12: fassaadi tulemus lepingusse (roadmap A, A3)
- Esitaja: Lead (Lead + FE sessioon) · 2026-11-24 · seotud vaheetapp: CC-12, A3, A4
- Tüüp: lisav (uued skeemid ja operatsioonid teedele, mis API-s on juba olemas väljaspool lepingut)
- Muudatus:
  - Skeemid: `FacadeAppearance`, `FacadeWall` (koos `sources`, A3), `FacadeOpening`, `FacadeEave`, `FacadeShelter`, enumid `FacadeAccuracy`, `FacadeImageKind`.
  - `GET`/`POST /v1/roof-requests/{requestId}/facade?token=` (`getFacadePublic`, `readFacadePublic`): kliendi fassaadi tulemus ja lugemine (oli katsetusena väljaspool lepingut).
  - `GET`/`POST /v1/admin/roof-requests/{requestId}/facade` (`getFacade`, `readFacade`): töötaja vaade ja lugemine kaldaerofotodelt ka ilma kliendi fotodeta (A3).
  - Vead: 404 `NO_FACADE`; 409 `NOT_MEASURED`, `NO_WALLS`, `NO_PHOTOS`, `AI_DISABLED`; 429 (avalik); 502 `UPSTREAM_ERROR`, `UPSTREAM_TIMEOUT`.
- Põhjus: ADR 0004 §4 ja roadmap A „Sõltub“: fassaadi tulemus peab olema lepingus, et admin-vaade (A4) saaks seda näidata ja API vastuseid kontrollitaks. Veebis on praegu käsitsi kopeeritud tüüp (`apps/web/src/features/customer/facade.ts`).
- Mõju:
  - FE: kopeeritud tüübi asemel lepingu tüübid (FE-klient); admin-vaade näitab fassaadi tulemust ja nuppu „Loe fassaad“ (FE-admin). Kuju ei muutu, kopeeritud tüüp jääb kuni asenduseni tööle.
  - BE: fassaadi teed registreeritakse `app.operation`-iga (vastuse kontroll), kuju jääb samaks.
  - Mockid: testmaja A päringul fassaadi pole enne lugemist (404 `NO_FACADE`), lugemine annab fixture'i `fixtures/facades/maja-a.json`.
- Olek: rakendatud v0.11.0

### CC-13: seina oma värv ja mitu katusealust ühel seinal (näidismajad fotodelt)
- Esitaja: Lead (Lead + FE sessioon) · 2026-11-24 · seotud: testmaja A 3D mudel fotodelt
- Tüüp: lisav (uus valikuline väljundväli, kirjelduse täpsustus)
- Muudatus:
  - `FacadeWall.color` (valikuline, `#rrggbb`): seina värv, kui see erineb `wallColor`-ist (testmaja A must sissepääsumaht heledate seinte vahel).
  - `FacadeShelter` kirjeldus: katusealune on ka siis, kui `heightM` on sama kui katuse serv seina kohal; ühel seinal võib neid olla mitu (testmaja A tänavakülje kaks katusealust ja nende vahel maht).
- Põhjus: kasutaja palvel testmaja A mudel kliendi fotodelt; ilma nendeta oleks tänavakülg üks hele kinnine kast.
- Mõju: FE — Roof3D joonistab seina oma värviga ja mitu katusealust ühe serva peal. BE — fassaadi lugeja ei pea välja täitma (valikuline). Mockid ei muutu.
- Olek: rakendatud v0.12.0

### CC-14: kaamera asend „search“ (maja otsitakse laiemalt väljalõikelt)
- Esitaja: Lead (Lead + FE sessioon) · 2026-11-24 · seotud: A2, kasutaja palve (testmaja C)
- Tüüp: lisav (uus enum-väärtus ainult väljundis)
- Muudatus: `ObliquePoseSource` += `search`.
- Põhjus: mõne lennu Fotoladu nurgad on 10–20 m nihkes (testmaja C, 2024-05-18) ja väljalõige jääb majast mööda. Kasutaja soov: uusimat fotot ei vahetata, vaid maja otsitakse sama foto laiemalt väljalõikelt üles.
- Mõju: BE — `oblique/locate.ts` (katus rohelusel → lai väljalõige → `searchHouse` roof-geometry's → uus väljalõige). FE — admini kaldaerofotode vahekaart näitab uut asendi silti. Mockid ei muutu.
- Olek: rakendatud v0.13.0

### CC-15: maapinna kõrgus seina juures (kaldus krunt)
- Esitaja: Lead (Lead + FE sessioon) · 2026-11-24 · seotud: testmaja C (joonised: garaaž −2,4, lõuna −1,0, põhi ±0,0)
- Tüüp: lisav (uus valikuline väljundväli)
- Muudatus: `FacadeWall.groundM` — maapinna kõrgus seina juures mudeli nullist (LOD2 maapind on hoone madalaim punkt).
- Põhjus: LOD2 seinad algavad kõik ühelt kõrguselt; kaldus krundil jääb siis kõrgemal küljel uks õhku ja keldrikorrus ei paista. Allikas: laserskaneeringu maapinna punktid (klass 2) seinte ümber, joonised või fotod.
- Mõju: FE — Roof3D joonistab maapinna seinte kõrguste järgi (kaldu), seina maa-alune osa jääb maa sisse. BE — fassaadi lugeja ei pea välja täitma. Mockid ei muutu.
- Olek: rakendatud v0.14.0

### CC-16: räästa üleulatus servadel (seinad räästa võrra sees)
- Esitaja: Lead (Lead + BE + FE sessioon) · 2026-11-24 · seotud: kasutaja palve (testmaja C: joonisel katus 11,43 m, seinad 8,94 m; meie mudelis seinad katuse servas)
- Tüüp: lisav (uued valikulised väljundväljad)
- Muudatus: `Edge.overhangM` (räästa üleulatus `eave`/`rake` serva all), `BuildingInfo.overhangSource` (`register` | `default`). `FacadeEave` sai kirjelduse: fotodelt mõõdetud räästas on `Edge.overhangM` ees.
- Põhjus: LOD2 katuse kontuur on Maa- ja Ruumiameti hoonekontuur (ETAK), mis on mõõdetud katuse välisserva järgi — 16 testmajast 13-l on ehitisregistri ehitisalune pind 0,2–0,5 m × ümbermõõt väiksem. 3D-vaated panid seinad katuse servale ja maja oli liiga lai. Mõõtmisega joonistusi tulevikus pole, nii et räästas tuleb fotodelt, ehitisregistrist või tüüpilisest väärtusest.
- Mõju: BE — mõõtmine täidab `overhangM` (ehitisregister, kui `BUILDING_REGISTER=ehr`, muidu tüüpilised räästad); fassaadi lugeja mõõdab fotodelt katuse otsi seina nurkade taga. FE — Roof3D ja kliendi 3D-vaade nihutavad seinad räästa võrra sisse; katus jääb paigale. Mockid: fixture'ite servadel on `overhangM`.
- Olek: rakendatud v0.15.0

## Versiooniajalugu

| Versioon | Kuupäev | Muudatused |
|---|---|---|
| 0.1.0 | 2026-11-21 | Esimene mustand (MVP plaan) |
| 0.2.0 | 2026-11-21 | CC-1: `Facet.vertexHeightsM` (valikuline) 3D-vaate jaoks |
| 0.3.0 | 2026-11-21 | CC-4: `PublicRoofRequest.roofView` (valikuline) kliendi 3D-vaate ja paigutuse jaoks |
| 0.4.0 | 2026-11-21 | CC-5: `GET /v1/buildings/{buildingId}/roof`, `POST /v1/buildings/{buildingId}/layout` (katuse eelvaade enne päringut) |
| 0.5.0 | 2026-11-21 | CC-6: `GET`/`POST /v1/admin/roof-requests/{requestId}/refinements` (AI-agendi täpsustused, varjurežiim) |
| 0.6.0 | 2026-11-21 | CC-7: `POST /v1/roof-requests/{requestId}/photos`, `GET /v1/admin/roof-requests/{requestId}/photos[/{photoId}]`, `PublicRoofRequest.photoCount`, `RoofRefinement.photoIds` (kliendi fotod AI-agendile) |
| 0.7.0 | 2026-11-21 | CC-8: `GET`/`POST /v1/buildings/{buildingId}/refinements` (AI-ülevaatus katuse eelvaates) |
| 0.8.0 | 2026-11-21 | CC-9: `RoofRefinement.refinedLayout`, `POST /v1/buildings/{buildingId}/photos`, `StartBuildingRefinement.photoIds`, `CreateRoofRequest.photoIds` (AI-parandused 3D-s, fotod hoone sammus) |
| 0.9.0 | 2026-11-23 | CC-10: `RoofPhotoUpload.captures`, `RoofPhoto.capture`, `RoofPhotoCapture` (pildistamisjuhend, roadmap D) |
| 0.10.0 | 2026-11-23 | CC-11: `GET`/`POST /v1/admin/roof-requests/{requestId}/oblique-photos`, `…/{obliquePhotoId}/crop`, `…/{obliquePhotoId}/pose` (kaldaerofotod seinte kaupa, roadmap A) |
| 0.11.0 | 2026-11-24 | CC-12: `GET`/`POST /v1/roof-requests/{requestId}/facade`, `GET`/`POST /v1/admin/roof-requests/{requestId}/facade`, `FacadeAppearance` (fassaadi tulemus lepingusse) |
| 0.12.0 | 2026-11-24 | CC-13: `FacadeWall.color` (valikuline), mitu katusealust ühel seinal (`FacadeShelter` kirjeldus) |
| 0.13.0 | 2026-11-24 | CC-14: `ObliquePoseSource` += `search` (maja otsitakse laiemalt väljalõikelt) |
| 0.14.0 | 2026-11-24 | CC-15: `FacadeWall.groundM` (valikuline): maapinna kõrgus seina juures, kaldus krunt |
| 0.15.0 | 2026-11-24 | CC-16: `Edge.overhangM`, `BuildingInfo.overhangSource` (valikulised): räästa üleulatus, seinad räästa võrra sees |
