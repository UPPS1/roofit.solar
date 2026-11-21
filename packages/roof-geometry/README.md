# @roofit/roof-geometry

Katuse geomeetria: projektsioon, katusemudel, tahkude mõõdud, servad, vihmaveesüsteem, takistused ja paneelide paigutus. **Puhas TypeScript, ilma I/O-ta, deterministlik.** Omanik on BE-geomeetria (BE-5). BE-API kasutab paketti BE-6-s.

Mõisted ja reeglid: [docs/domain/roof-measurements.md](../../docs/domain/roof-measurements.md). Andmeallikas: [ADR 0001](../../docs/decisions/0001-roof-data-source.md).

## Koordinaadid

- Kõik arvutused toimuvad **EPSG:3301** (L-EST97) meetrites: `x` = ida, `y` = põhi.
- API kasutab GeoJSON-it WGS84-s `[lon, lat]`.
- `Vec3.z` on **kõrgus maapinnast** meetrites. Absoluutne maapinna kõrgus (EH2000) on `RoofModel.groundZ`.
- Rõngad (`vertices`, `footprint`) on **avatud** (esimest tippu lõpus ei korrata) ja ülaltvaates **vastupäeva**. GeoJSON-i väljund on suletud ja samuti vastupäeva (RFC 7946).

## Avalik API

### Tüübid (BE-5.1)

| Tüüp | Tähendus |
|---|---|
| `Vec3`, `Vec2` | punkt EPSG:3301 meetrites (`z` maapinnast) |
| `RoofModel` | ühe hoone katuse sisend: `facets`, `obstacles`, `footprint`, `groundZ`, `source` |
| `RoofFacetInput` | tahk: `id`, `vertices: Vec3[]` |
| `RoofObstacleInput` | takistus: `id`, `type` (lepingu `ObstacleType`), `footprint`, `heightM` |
| `RoofModelSource` | `provider` (nt `fixture`, `lod2-ee`), `quality` (`high` / `medium` / `low`), `capturedAt` |
| `GeoJsonPolygon`, `Position`, `ObstacleType`, `DataSource` | lepingu tüübid (`@roofit/contracts`), re-eksporditud |

### Projektsioon (BE-5.1)

| Funktsioon | Tähendus |
|---|---|
| `toLocal([lon, lat]) → { x, y }` | WGS84 → EPSG:3301 |
| `toWgs84({ x, y }) → [lon, lat]` | EPSG:3301 → WGS84 |
| `EPSG_3301` | proj4 definitsioon |

Täpsus: edasi-tagasi teisenduse viga < 1 mm. Tulemus klapib sõltumatu EPSG 9802 (Lambert 2SP) valemiga < 1 mm piires (`test/projection.test.ts`). Mittelõplik sisend (`NaN`, `Infinity`) annab `RangeError`.

### GeoJSON (BE-5.1)

| Funktsioon | Tähendus |
|---|---|
| `ringToGeoJson(ring)` | kohalik avatud rõngas → WGS84 `GeoJsonPolygon` (suletud, vastupäeva) |
| `geoJsonToRing(polygon, z = 0)` | `GeoJsonPolygon` välimine rõngas → kohalik avatud rõngas (augud jäetakse välja) |
| `facetToGeoJson(vertices)` | tahk → `{ polygon, vertexHeightsM }`. `vertexHeightsM` vastab lepingu väljale `Facet.vertexHeightsM` (CC-1): üks kõrgus suletud rõnga iga positsiooni kohta, samas järjekorras |
| `signedArea2`, `isCounterClockwise`, `ensureCounterClockwise`, `openRing` | rõnga abifunktsioonid |
| `polygonAreaM2(points)` | plaanipindala `[x, y]` paaridest (0.2 karkassist) |

### Tahu mõõdud (BE-5.2)

| Funktsioon | Tähendus |
|---|---|
| `measureFacet(facet, flatPitchDeg = 5) → FacetMeasurement` | vähimruutude tasand → `pitchDeg`, `azimuthDeg`, `orientation`, `areaPlanM2`, `areaSlopedM2`, `plane`, `planeRmsM` (roof-measurements.md §3.1) |
| `toContractFacet(facet, measurement) → Facet` | lepingu `Facet` (WGS84 polügoon + `vertexHeightsM`), väärtusi ei ümardata |
| `fitPlane(vertices) → { a, b, c }` | `z = a·x + b·y + c`. Koordinaadid tsentreeritakse, sest EPSG:3301 väärtused on ~6,5 miljonit |
| `orientationOf(azimuthDeg, pitchDeg)` | 8 ilmakaart, `FLAT`, kui kalle < 5° |
| `GeometryError` | vigane sisend: < 3 tippu, tipud plaanis ühel joonel, null-pindala, mittelõplik väärtus, kalle > 89,5° (sein) |

Kokkulepped:
- `azimuthDeg` on langussuund (vee voolamise suund), 0 = põhi, päripäeva, vahemikus [0, 360). Täiesti horisontaalsel tahul on `azimuthDeg = 0`, sest leping nõuab arvu.
- `planeRmsM` näitab, kui palju tipud tasandist kõrvale kalduvad. Sünteetilistel katustel on see 0. Päris andmetes on see sisendi kvaliteedi näitaja (BE-5.5, `GEOMETRY_REPAIRED`).

### Sünteetilised testkatused

`test/shapes/index.ts` ehitab roof-measurements.md §6 katused päris koordinaatidel Tartus (alguspunkt `659000, 6473000`, räästas 3 m). Oodatavad väärtused on failides `test/expected/<id>.json`. Need arvutab `test/expected/generate.mjs` suletud kujul valemitest, ilma `src/`-i koodi kasutamata:

```bash
node packages/roof-geometry/test/expected/generate.mjs && npx prettier --write packages/roof-geometry/test/expected
```

| ID | Tahke | Plaanis (m²) | Kaldes (m²) |
|---|---|---|---|
| `gable-10x8-30` | 2 (S, N) | 80 | 92,376 |
| `hip-12x8-25` | 4 (S, E, N, W) | 96 | 105,924 |
| `l-shape-valley` | 5 | 128 | 156,259 |
| `flat-15x10` | 1 (`FLAT`) | 150 | 150,091 |
| `gable-chimney` | 2 + korsten `O1` | 80 | 92,376 |

**`l-shape-valley` täpne kuju** (§6 jättis selle BE-5.2 otsustada): põhitiib 10 × 8 m (x 0…10, y 0…8, hari x-teljel y = 4) ja külgtiib 6 × 8 m (x 2…10, y −6…0, idaseinaga ühel joonel, hari y-teljel x = 6). Mõlema kalle on 35° ja harjad on samal kõrgusel. Tekib 2 neelu: sisenurgast (2, 0) ja idanurgast (10, 0) harjapunkti (6, 4). Põhitiiva lõunanõlv jaguneb kaheks samatasandiliseks tahuks: F2 (16 m²) ja F3 (8 m²). Renni sisenurk on (2, 0).

Need failid on mõeldud ka Leadile fixture'ite (0.4) jaoks: tahkude tipud on `test/shapes/index.ts`-is, WGS84 polügooni ja `vertexHeightsM` annab `toContractFacet`.

### Servad (BE-5.3)

| Funktsioon | Tähendus |
|---|---|
| `classifyEdges(facets, rules?, measurements?) → RoofEdge[]` | leiab ja liigitab kõik servad: `ridge`, `hip`, `valley`, `eave`, `rake`, `wall` (roof-measurements.md §3.2). `RoofEdge`: `id`, `type`, `start`, `end`, `lengthM` (3D), `facetIds` |
| `toContractEdge(edge) → Edge` | lepingu `Edge` (WGS84 `LineString`) |
| `DEFAULT_EDGE_RULES` | `vertexToleranceM` 0,05 · `horizontalToleranceM` 0,15 **[vaikimisi]** · `coplanarToleranceDeg` 1 |

Kuidas see töötab:
1. Iga tahu rõnga lõik jagatakse nendes kohtades, kus teise tahu tipp on lõigul (T-ristmik). Näiteks `l-shape-valley` põhiharja 10 m lõik jagatakse 6 + 4 m osaks, sest lõunapoolsel küljel on kaks tahku.
2. Lõigud, mille otspunktid langevad kokku (0,05 m piires), on ühisservad.
3. **Ühisserv:** kumer, kui teise tahu sisemus jääb esimese tahu tasandist allapoole. Kumer + horisontaalne = `ridge`, kumer + kaldu = `hip`, nõgus = `valley`.
4. **Välisserv:** `FLAT` tahul alati `eave`. Muidu: kaldu = `rake`, horisontaalne tahu madalaimal kõrgusel = `eave`, horisontaalne kõrgemal = `wall`.

Kokkulepped (domeenidokument ei kata neid otse):
- **Horisontaalne nõgus ühisserv** (liblikkatus) on `valley`.
- **Ühe kaldega katuse ülemine horisontaalne serv** on `wall`. `RoofModel` ei tea, kas selle taga on kõrgem hooneosa, aga mõlemal juhul pole seal renni.
- **Samatasandilised tahud ühise servaga** annavad `GeometryError`: need tuleb enne liita (adapter, BE-5.6). Sama kehtib serva kohta, mida jagab üle kahe tahu.

Testid: kõigi 5 testkatuse servatüübid ja 3D-pikkused klapivad analüütiliste väärtustega (`test/expected/*.json` väljad `edges` ja `edgeTotalsM`). Omaduspõhine test kontrollib, et iga tahu iga lõik on täpselt ühes servas ja et tahu servade summa võrdub tema 3D-ümbermõõduga.

### Kokkuvõtted ja vihmaveesüsteem (BE-5.4)

| Funktsioon | Tähendus |
|---|---|
| `computeTotals(measurements, edges) → RoofTotals` | tahkude arv, pindalad, servade pikkused tüübi kaupa (lepingu kuju) |
| `computeDrainage(facets, edges, rules?, heightsKnown = true) → DrainageResult` | rennilõigud, sise- ja välisnurgad, otsakorgid, lehtrid, torud, torude pikkus (roof-measurements.md §3.3) |
| `toContractDrainage(result) → Drainage` | lepingu `Drainage` |
| `buildingHeights(facets, edges)` | räästa kõrgus = madalaim räästaserv, harja kõrgus = kõrgeim tipp (maapinnast) |
| `DEFAULT_DRAINAGE_RULES` | `maxGutterPerDownpipeM` 10 · `defaultEaveHeightM` 3,0 **[vaikimisi]** · `joinToleranceM` 0,2 · `cornerAngleDeg` 20 |

Kuidas see töötab:
1. Iga `eave` serv suunatakse nii, et tema tahk jääb vasakule.
2. Räästaservad liidetakse ahelateks: järgmine serv algab sealt, kus eelmine lõpeb (0,2 m plaanis). Kui ahel sulgub, on tegu suletud lõiguga. Hargnemiskohas ahel katkeb.
3. Ahela sees on pööre > 20° nurk: **vasakpööre = välisnurk, parempööre = sisenurk**. Hoone polügooni pole selleks vaja.
4. Torud: `max(1, ceil(lõigu pikkus / 10))` lõigu kohta, lehtrid = torud, otsakorgid = 2 avatud lõigu kohta.

**Erinevus §3.3-st:** torude pikkus = Σ lõikude (torude arv × lõigu madalaim räästa kõrgus). Kui kõik räästad on ühel kõrgusel, on see sama mis §3.3 `downpipes × eaveHeightM`. Kui hoone tiivad on eri kõrgusel, on tulemus täpsem. Kui kõrgusi ei teata (`heightsKnown = false`), kasutatakse `defaultEaveHeightM` ja `eaveHeightEstimated = true` (→ hoiatus `EAVE_HEIGHT_ESTIMATED`, BE-5.5).

| Katus | Renn | Lõigud | Nurgad (sise/välis) | Otsakorgid | Torud |
|---|---|---|---|---|---|
| `gable-10x8-30` | 20 m | 2 avatud | 0 / 0 | 4 | 2 (6 m) |
| `hip-12x8-25` | 40 m | 1 suletud | 0 / 4 | 0 | 4 (12 m) |
| `l-shape-valley` | 24 m | 3 avatud (8, 6, 10 m) | 1 / 0 | 6 | 3 (9 m) |
| `flat-15x10` | 50,01 m | 1 suletud | 0 / 4 | 0 | 6 (18 m) |

### Terve katuse mõõtmine (BE-5.5)

| Funktsioon | Tähendus |
|---|---|
| `measureRoof(model, rules?) → RoofMeasurementResult` | lepingu `RoofMeasurement` ilma `id` ja `measuredAt` väljadeta (need lisab API). Järjekord: sisendi parandamine → `measureFacet` → `classifyEdges` → `computeTotals` + `computeDrainage` → takistused → hoiatused |
| `repairRing(ring, tol = 0,05)` | eemaldab dubleeritud tipud ja teravikud (A → B → A), orienteerib vastupäeva. Iselõikuva või < 3 tipuga rõnga korral `GeometryError` |
| `linkObstacle(footprint, facets)` | takistus seotakse tahuga, millega on plaanis suurim kattuvus (20 × 20 punkti võrk). Kattuvuse puudumisel `null` |
| `selfIntersects(ring)` | kas rõnga mittenaaberservad lõikuvad plaanis |
| `DEFAULT_MEASURE_RULES` | `flatPitchDeg` 5 · `steepFacetDeg` 60 · `smallFacetM2` 2 · `duplicateVertexM` 0,05 · `edges` · `drainage` |

`RoofModel` sai kaks valikulist lippu (vaikimisi `true`):
- `heightsKnown: false` → räästa kõrgus on `defaultEaveHeightM`, `ridgeHeightM = null`, `vertexHeightsM` jäetakse välja (CC-1), hoiatus `EAVE_HEIGHT_ESTIMATED`.
- `obstaclesKnown: false` → hoiatus `OBSTACLES_UNKNOWN`. LOD2 adapter (BE-5.6) paneb selle alati, sest LOD2 takistusi ei anna.

Hoiatused (roof-measurements.md §5):

| Kood | Millal | `facetId` |
|---|---|---|
| `LOW_QUALITY_SOURCE` | `source.quality = low` | — |
| `FLAT_ROOF` | tahu kalle < 5° | jah, iga tahu kohta |
| `STEEP_FACET` | tahu kalle > 60° | jah |
| `SMALL_FACET` | tahu kaldpindala < 2 m² | jah |
| `OBSTACLES_UNKNOWN` | `obstaclesKnown = false` | — |
| `EAVE_HEIGHT_ESTIMATED` | `heightsKnown = false` või räästaservi pole | — |
| `GEOMETRY_REPAIRED` | tahu, jalajälje või takistuse rõngast parandati | — |

`BUILDING_AMBIGUOUS` ja `PARTIAL_COVERAGE` ei ole geomeetria hoiatused. Need lisab BE-API (hoone valik) või adapter.

Lävendite võrdlustes on tolerants `THRESHOLD_EPS = 1e-9`. Täpselt 5° kaldega ehitatud tahk ei muutu ujukoma-müra tõttu `FLAT`-iks.

**Vead:** kui sisendit ei saa parandada, annab `measureRoof` `GeometryError`-i koos tahu ID-ga (nt `facet F3: ring is self-intersecting`). BE-6 kaardistab selle `GEOMETRY_INVALID` → `needs_manual_review`.

### Adapter `lod2-ee` (BE-5.6)

Maa- ja Ruumiameti LOD2 3D-hoonemudel → `RoofModel` ([ADR 0001](../../docs/decisions/0001-roof-data-source.md)). Puhas funktsioon: sisend on ühe `bldg:Building` CityGML-tekst (string), failidega ei tööta.

| Funktsioon | Tähendus |
|---|---|
| `parseLod2CityGml(xml) → Lod2Building` | EHR-kood, ADS-i ID, ETAK-i ID, `als_aasta`, `lod2_muutmisaeg`, `measuredHeight`, pindade välimised rõngad. Nimeruumi prefiksist sõltumatu (`gml:` / `ns1:` jne) |
| `lod2ToRoofModel(xmlOrBuilding, { asOf }) → RoofModel` | pinnad liigitatakse normaali järgi (kalle > 80° = sein, madalaim horisontaalne = põhi, ülejäänud = katus), z teisendatakse kõrguseks maapinnast, samatasandilised naaberpolügoonid (< 3°) liidetakse üheks tahuks |
| `LOD2_PROVIDER` | `"lod2-ee"` |

- **Teljed:** LOD2 `posList` on põhi, ida, kõrgus. Adapter teisendab selle `x` = ida, `y` = põhi.
- **Korduvad tipud:** failides on täpselt korduvad tipud. Need eemaldatakse vaikselt (< 1 mm), see ei ole „parandus“.
- **Allikas:** `capturedAt` = laserskaneerimise aasta kujul `YYYY-01-01`. `quality` arvutatakse roof-measurements.md §4 järgi: üle 5 aasta vana skaneering on `medium`, muidu `high`. Kuna pakett on deterministlik, on `asOf` kohustuslik.
- **Lipud:** `obstaclesKnown: false` (alati `OBSTACLES_UNKNOWN`). `repaired: true`, kui auke või liitmisel tekkinud lisasilmuseid jäeti välja (→ `GEOMETRY_REPAIRED`).
- **Vead:** kasutuskõlbmatu sisend annab `GeometryError`-i (`code: 'GEOMETRY_INVALID'`), mitte crash'i.

**Päris hooned** (`test/fixtures/raw/lod2-ee/`, BE-0.3 toorandmed, `asOf` 2026-11-21):

| Hoone | Tahke | Kalded | Plaanis (m²) | Renn | Märkus |
|---|---|---|---|---|---|
| `voru-70-tartu` (kelp) | 4 | 29,0–29,5° | 267,1 | 65,8 m, 1 suletud lõik, 4 välisnurka, 7 toru | LiDAR 2024: 257 m² (−4%) |
| `peetri-urvaste` (L) | 7 | põhitahud 37,3–38,7°, tiib 17° | 290,3 | 28,3 m, 6 lõiku | räästas on katkendlik (sisselõige), vt piirangud |
| `sagadi-moisa` (mansard) | 9 | 14–17° ja 37–42° | 1048,8 | 127,8 m | mansardi kaks kaldevööndit |
| ülejäänud 11 | | | | | 10 mõõdetakse; `mustakivi-tee-13` (kaubanduskeskus, 101 polügooni) annab `GeometryError`-i → käsitsi tee |

Kõik 15 testhoonet kas mõõdetakse või annavad `GeometryError`-i. Muud viga ei teki.

**Muudatused servade ja rennide reeglites (päris andmete tõttu):**
- Serv on horisontaalne, kui otste kõrguste vahe on < 0,15 m (§3.2) **või** kalle on < 2° (`horizontalSlopeDeg`). LOD2 pikad räästad on sageli 0,2–0,5° viltu: 18,9 m räästa otste vahe võib olla 0,17 m. 2° jääb allapoole 5° katuse nurgaharja kallet (3,5°), seega nurgaharja ei loeta harjaks.
- `eave` loetakse tahu madalaimal tasemel olevaks, kui tema **madalam** ots on madalaima punkti lähedal.
- `measureRoof`: **lame** tahu välisserv, mille keskpunkt on hoone jalajälje sees ja selle servast kaugemal kui 1 m (`eaveFootprintToleranceM`), kuulub katusel olevale pealisehitisele (liftiruum, trepikoda) ja muutub `wall`-iks. Näiteks `sopruse-pst-200` renn langes 851 m-lt 381 m-le. Kaldkatuse räästas jääb räästaks ka madalama katuse kohal, sest seal on tavaliselt renn. Jalajäljest väljapoole jääv räästas (üleulatus, varikatus) jääb samuti räästaks (BE-5.8 täpsustus).

**Teadaolevad piirangud:**
- Väga keerulised katused (kaubanduskeskus) võivad liitmisel anda iseennast puudutava rõnga → käsitsi tee.
- Kui LOD2 räästajoon on katkendlik (sisselõiked, juurdeehitused), jaguneb renn mitmeks lühikeseks lõiguks. Täpsust tuleb kontrollida käsimõõtmisega (INT-4).
- Katusekuplid on LOD2-s tahkudena (kui üldse). Nende räästaid arvestatakse rennina.

### Paneelide paigutus (BE-5.7)

| Funktsioon | Tähendus |
|---|---|
| `layoutPanels(model, product, input?, options?) → PanelLayoutResult` | lepingu `PanelLayout` ilma `id` ja `createdAt` väljadeta (roof-measurements.md §3.4) |
| `simpleSpecificYield(azimuthDeg, pitchDeg)` | §3.5 `simple`: kWh/kWp |
| `DEFAULT_SETBACKS` | kõik 0,3 m (§3.4) |
| `analyzeRoof(model, rules?)` | `measureRoof`-i ja `layoutPanels`-i ühine kohalik analüüs: parandatud tahud, mõõdud, servad (jalajälje sees olevad räästad on juba `wall`), takistused koos `facetId`-ga |

`input`: `setbacks` (osaliselt), `mounting` (`along_slope` vaikimisi), `includeFacetIds`, `minFacetAreaM2` (vaikimisi 4). `options`: `offsetSteps` (vaikimisi 10), `specificYield`, `measureRules`.

**Algoritm:**
1. Iga tahk paigutatakse oma tasandil. `u` on horisontaalne piki tahku, `v` on üles mööda kallet tegelikus pikkuses. Lame tahk joondatakse oma pikima serva järgi.
2. Moodul on ristkülik: `along_slope` korral on toote `lengthM` piki kallet ja `widthM` piki räästast. `across_slope` vahetab need.
3. Moodul sobib, kui ta on tahu sees ja hoiab iga tahu serva tüübile vastava kauguse (`eave` → `eaveM`, `ridge` → `ridgeM`, `hip`/`valley` → `hipValleyM`, `rake` ja `wall` → `rakeM`) ning iga takistuse kauguse (`obstacleM`). Polügoni sissepoole nihutamist pole vaja, seega töötab see ka mittekumerate tahkudega.
4. Ruudustik ilma vahedeta. Proovitakse `offsetSteps × offsetSteps` nihet ja valitakse suurima paneelide arvuga variant. Väga suurtel tahkudel (> 5000 ruudustiku lahtrit) proovitakse ainult 3 × 3 nihet.
5. Väljajätmine (§3.4): `NORTH_FACING` (N, NE, NW), `TOO_STEEP` (> 60°), `TOO_SMALL` (kasutatav pind pärast servakaugusi < `minFacetAreaM2`, mõõdetud 0,2 m võrguga). `includeFacetIds` korral kasutatakse ainult loetletud tahke, reegleid ei rakendata ja ülejäänud on `EXCLUDED_BY_USER`.
6. `kwp = paneelid × powerWp / 1000`, `usableAreaM2` = paneelidega kaetud pind (§1), `annualKwh = kwp × specificYield(asimuut, kalle)`.

**Toodang (`simple`, §3.5) [vaikimisi, ligikaudne]:** 950 kWh/kWp × suunategur (kõrvalekalle lõunast: 0° 1,00 · 45° 0,95 · 90° 0,80 · 135° 0,62 · 180° 0,55) × kaldetegur (0° 0,87 · 15° 0,95 · 30–40° 1,00 · 50° 0,97 · 60° 0,91 · 90° 0,70). Väärtuste vahel interpoleeritakse lineaarselt. Lamedal tahul (< 5°) suunda ei arvestata. Tegurid on ligikaudsed ja tuleb PVGIS-iga üle kontrollida. BE-6 kasutab vaikimisi PVGIS-i ja annab selle `specificYield`-ina või arvutab `annualKwh` ümber.

**Testid:** `gable-10x8-30` testmooduliga 1,1 × 1,8 m, 400 Wp: lõunatahk ⌊9,4 / 1,1⌋ × ⌊(4 / cos 30° − 0,6) / 1,8⌋ = 8 × 2 = **16 paneeli, 6,4 kWp**. Põhjatahk on `NORTH_FACING`. `flat-15x10`: 13 × 5 = 65. `across_slope`: 15. 1 m servakaugustega: 7. `gable-chimney`: ükski paneel ei ole korstnale lähemal kui 0,3 m.

**Kiirus:** 20 tahuga katus 27 ms, päris eramud 3–60 ms. Suured ärihooned on aeglasemad (ERM 0,9 s, 31 lame tahuga kortermaja 2,7 s), taustatöös on see vastuvõetav.

**MVP piirangud:** moodulite vahel pole vahet (Roofiti valtskatuse moodulid on kõrvuti) **[kinnitada tooteandmetega]**. Kõigil ridadel on sama nihe. Lamekatusele tõstetud (kaldraamiga) paigaldust ei arvestata.

### Fixture'ite kooskõla (BE-5.8)

```bash
pnpm --filter @roofit/roof-geometry fixtures:check            # lahknevuse korral exit 1
pnpm --filter @roofit/roof-geometry fixtures:check --report   # ainult aruanne
```

`scripts/fixtures-check.ts` taastab iga `packages/contracts/fixtures/measurements/*.json` fixture'i põhjal `RoofModel`-i (`measurementToRoofModel`, BE-5.9). Seejärel arvutab ta `measureRoof`-i ja `layoutPanels`-i (sama toote ja parameetritega, mis on `layouts/*.json`-is) ja võrdleb tulemust välja haaval: tahud, servad, kokkuvõtted, vihmaveesüsteem, takistused, hoiatused, paigutus ja toodang. Tolerantsid: pikkus 0,02 m, pindala 0,05 m² või 0,1%, nurk 0,05°, toodang 2%. Skript ei kuulu `pnpm test`-i, sest fixture'id on Leadi omad ja lahknevused lähevad ettepanekuna [contract-changes.md](../../docs/agents/contract-changes.md)-sse (CC-2).

Seis 2026-11-21: `flat-15x10`, `gable-10x8-30` ja `gable-chimney` klapivad täielikult. `hip-12x8-25` ja `l-shape-valley` erinevad ainult toodangu tegurite poolest. `pilliroo-11` erineb räästa kõrguse määratluse, ühe lame serva, torude pikkuse ja ühe paneeli poolest. Täpsemalt vt CC-2.

### Mudeli parandused (BE-5.9)

[ADR 0003](../../docs/decisions/0003-roof-completion.md), lepingu `CorrectionOp` (CC-4). Kasutus BE-9.1-s: `measurementToRoofModel` → `applyCorrections` → `measureRoof`.

| Funktsioon | Tähendus |
|---|---|
| `measurementToRoofModel(m, { groundZ? }) → RoofModel` | lepingu `RoofMeasurement` → mudel: tahud `polygon` + `vertexHeightsM` järgi (rõnga järjekord = lepingu polügooni järjekord, sulgev tipp välja), jalajälg, takistused, `source`; `heightsKnown`, `obstaclesKnown` ja `repaired` hoiatustest. `groundZ` vaikimisi 0 |
| `applyCorrections(model, ops) → { model, applied }` | rakendab operatsioonid järjekorras ja kontrollib tulemust. `applied[i] = { index, type, changed }`; `changed: false` = ei olnud rakendatav (nt sisselõiget pole), mitte viga. Sisendmudelit ei muudeta |
| `CorrectionInputError` | vigane sisend (`code: 'VALIDATION_FAILED'`, `field`, nt `ops[1].facetId`): tundmatu tahk, vale indeks, väärtus vahemikust väljas |
| `CorrectionGeometryError` | `GeometryError` (`GEOMETRY_INVALID`) + `opIndex`, `facetId`, `field` (`ops[<i>]`): ise lõikuv või kokkukukkunud tahk, uus kattumine teise tahuga, kõik tahud eemaldatud, mittemanifoldne serv |
| `CORRECTION_RULES` | tolerantsid (vt allpool) |

Operatsioonid:
- **`fillNotches`**: kaldtahu iga nõgusa nurga B (naabrid A ja C) jaoks proovitakse D = A + C − B. Täidetakse ainult siis, kui üks servadest A–B, B–C on harjaga paralleelne ja teine risti (±2°), D jääb tahu ümbritsevasse ristkülikusse (tahu telgedes), täidetav rööpkülik on alla 25% ristkülikust, tulemus ei lõiku iseendaga ja ükski teine tahk ei kata D-d ega üle 0,05 m² täidetavast alast. D kõrgus on tahu tasandilt. Täitmine käib ükshaaval kuni enam pole sobivaid nurki. Lõpuks eemaldatakse dubleeritud tipud, teravikud ja tipud, mis on naabrite vahelisest sirgest alla 1 cm (3D). Lamedaid tahke ei muudeta.
- **`overhang`**: rõnga lõik nihkub ainult siis, kui see on **tervenisti** kaetud sama tüüpi välisservaga (`eave` → `eaveM`, `rake` → `rakeM`, servad `analyzeRoof`-ist). Kui lõigust on osa ühisserv, seinaliide või muu tüüp, lõik ei liigu (ei jaotata osadeks). Nurk on naaberjoonte lõikepunkt; liikumatu naaberjoon (hari, nurgahari, neel, seinaliide) pikeneb. Paralleelsete erineva nihkega naabrite vahele tuleb aste, väga terava nurga korral faas. Ühist tippu (nt harja ots), mis liigub mitmes tahus, keskmistatakse plaanis; kõrgus tuleb iga tahu enda tasandilt. Kalle ja asimuut ei muutu.
- **`moveVertex`**: `vertexIndex` on indeks tahu **praeguses** rõngas. Muutmata tahu puhul on see sama mis lepingu `polygon.coordinates[0]` indeks (sest `measurementToRoofModel` hoiab järjekorda ja `measureRoof` väljastab vastupäeva rõnga samas järjekorras). Pärast `fillNotches`/`overhang`-i samal tahul võib järjekord muutuda. Uus z tuleb tahu tasandilt. Teiste tahkude tipud, mis on vanast asukohast ≤ 0,05 m plaanis ja ±0,1 m kõrguses, liiguvad kaasa (z nende enda tasandilt).
- **`removeFacet`**, **`replaceFacet`** (olemasolev id asendab, uus lisab; `vertexHeightsM` pikkus = suletud rõnga pikkus; auke ei lubata; rõngas pööratakse vastupäeva).

Kontroll pärast operatsioone (ainult muudetud tahud ja nende paarid): `repairRing` + `measureFacet` (≥ 3 tippu, ei lõiku, pindala > 0, mitte sein), plaanis kattumine teise tahuga > 0,05 m², kus tahud pole üksteisest vähemalt 0,1 m kõrgusel (räästas madalama katuse kohal on lubatud; varem olnud kattumist ei loeta), ja `analyzeRoof` servade topoloogia.

Pilliroo (`test/corrections.test.ts`): `fillNotches` F1 → F1 107,828 m², kokku 245,197 m², kaldkatus 195,5 m², seinaliide 1,334 m kaob, räästas +1,334 m; klapib `pilliroo-11-corrected` fixture'iga. `overhang 0,5 / 0,3` F1 + F2 → +23,8 m², kalle ja asimuut muutumatud.

## Käsud

```bash
pnpm --filter @roofit/roof-geometry test
pnpm --filter @roofit/roof-geometry lint
pnpm --filter @roofit/roof-geometry typecheck
pnpm --filter @roofit/roof-geometry build
```
