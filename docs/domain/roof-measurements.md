# Katusemõõtmise mõisted ja arvutusreeglid

> Ühine sõnastik **kõigile agentidele**. Kui kood, UI-tekst või test kasutab katusemõistet, peab see vastama sellele failile.
> API väärtused (enum'id) on lepingus `packages/contracts/openapi.yaml`. Muudatused käivad lepingu muutmise protsessi kaudu.
> Väärtused, mis on märgitud **[vaikimisi]**, on ajutised, kuni Roofit või paigaldaja need kinnitab. Need on konfigureeritavad, mitte koodi kõvasti sisse kirjutatud.

## 1. Sõnastik

| Eesti (UI) | English (kood) | API väärtus | Definitsioon |
|---|---|---|---|
| Katusetahk | facet | `Facet` | Üks tasane katuseosa, millel on üks kalle ja üks asimuut |
| Kalle | pitch | `pitchDeg` | Tahu nurk horisontaaltasandi suhtes kraadides (0 = lame) |
| Asimuut | azimuth | `azimuthDeg` | Suund, kuhu tahk langeb (veevoolu suund), 0° = põhi, 90° = ida, päripäeva |
| Ilmakaar | orientation | `orientation` | Asimuut ümardatuna 8 ilmakaareks: `N, NE, E, SE, S, SW, W, NW`; `FLAT`, kui kalle < 5° |
| Pindala plaanis | plan area | `areaPlanM2` | Tahu projektsioon horisontaaltasandile |
| Pindala kaldes | sloped area | `areaSlopedM2` | Tahu tegelik pindala = plaanis / cos(kalle) |
| Hari | ridge | `ridge` | Horisontaalne ühisserv kahe tahu vahel, mis on katuse kõrgeim joon (kumer) |
| Nurgahari | hip | `hip` | Kaldu olev kumer ühisserv kahe tahu vahel (kelpkatuse nurgad) |
| Neel | valley | `valley` | Kaldu olev nõgus ühisserv kahe tahu vahel, kuhu vesi koguneb |
| Räästas | eave | `eave` | Horisontaalne välisserv tahu madalaimas osas. **Sinna käib vihmaveerenn.** |
| Otsaserv | rake | `rake` | Kaldu olev välisserv (viilkatuse otsas) |
| Seinaliide | wall | `wall` | Serv, kus tahk liitub kõrgema seinaga (nt juurdeehitus, katusekupli sein) |
| Vihmaveerenn | gutter | `gutterLengthM` | Renn räästaservadel |
| Rennilõik | gutter run | `gutterRuns[]` | Katkematu järjestikuste räästaservade ahel |
| Renni sisenurk | inside corner | `insideCorners` | Rennilõigu pööre, mis on hoone poole nõgus (L-kujulise maja siseküljel) |
| Renni välisnurk | outside corner | `outsideCorners` | Rennilõigu pööre, mis on hoone poole kumer (tavaline maja nurk) |
| Otsakork | end cap | `endCaps` | Rennilõigu vaba otsa sulgur |
| Lehter | outlet | `outlets` | Renni äravooluava torule |
| Vihmaveetoru | downpipe | `downpipes`, `downpipeLengthM` | Vertikaalne toru lehtrist maapinnani |
| Korsten | chimney | `chimney` | Takistus |
| Katuseaken | skylight | `skylight` | Takistus |
| Ventilatsioon | vent | `vent` | Takistus (toru, õhutusava) |
| Katusekupel | dormer | `dormer` | Takistus (MVP-s käsitletakse takistusena, mitte eraldi tahkudena) |
| Servakaugus | setback | `setbacks` | Vaba riba serva või takistuse ümber, kuhu paneele ei panda |
| Räästa kõrgus | eave height | `eaveHeightM` | **Madalaima** räästa kõrgus maapinnast (sealt algab vihmaveetoru). Rennilõigul on oma räästa kõrgus: lõigu madalaim punkt (CC-2) |
| Harja kõrgus | ridge height | `ridgeHeightM` | Harja kõrgus maapinnast |
| Paneelidega kaetud pind | panel coverage area | `usableAreaM2` | Paigutatud paneelide pindalade summa katuse tasandil |
| Tipuvõimsus | peak power | `kwp` | Paneelide nimivõimsuse summa kW-des |
| Ortofoto | orthophoto | `imagery` | Maa- ja Ruumiameti õhufoto, põhi üleval, mõõtkavas (WMS `EESTIFOTO`, EPSG:3301). AI-agent võrdleb mõõtmist sellega (AI-1) |
| Kõrgusmudel | height map (nDSM) | — | Maa- ja Ruumiameti maakatte kõrgus maapinnast, 1 m piksel (WMS `nDSM`). AI-agent eristab sellega katust maapinnast ja leiab kõrged puud (AI-1.1) |
| AI-täpsustus | refinement | `RoofRefinement` | AI-agendi ülevaade ühe mõõtmise kohta: puuduvad takistused, tahkude märkused, kokkuvõte, kindlus. **Varjurežiim:** ei muuda mõõtmist ega paigutust (CC-6) |
| Kliendi foto | customer photo | `RoofPhoto` | Kliendi vabatahtlikult lisatud foto oma katusest. AI-agent kasutab seda lisatõendina ortofoto kõrval. Isikuandmed: vajab nõusolekut, metaandmed eemaldatakse, kustutatakse `RETENTION_MONTHS` järel (CC-7) |
| Takistuse ettepanek | suggested obstacle | `RefinementObstacle` | Takistus, mille agent leidis fotolt ja mida mõõtmises polnud; ID `AI1`, `AI2`, …; `confidence` 0–1, `evidence` = mida agent nägi |
| Tahu märkus | facet finding | `FacetFinding` | Agendi märkus tahu kohta: `not_visible` (fotol pole), `shape_mismatch` (kuju ei klapi), `shaded` (varjus), `existing_panels` (paneelid juba olemas), `other` |
| Paigutuse mõju | layout impact | `layoutImpact` | Kehtiv paigutus vs sama paigutus koos agendi takistustega (paneelid, kWp); ei salvestata |

## 2. Ühikud, koordinaadid, ümardamine

- API-s: GeoJSON, WGS84, `[lon, lat]`. Pikkus meetrites, pindala m², nurgad kraadides.
- Arvutused: **EPSG:3301 (L-EST97)** meetrilises projektsioonis. Teisendus `proj4` abil `packages/roof-geometry` sees.
- API tagastab **ümardamata** arvud (kuni 3 komakohta). **Ümardab ainult UI:**
  - pikkus 0,1 m · pindala 0,1 m² · nurk 1° · kWp 0,01 · kWh täisarvuks
  - Eesti formaat: koma kümnendmärgina, tühik tuhandete eraldajana (`Intl.NumberFormat('et-EE')`).

## 3. Arvutusreeglid

### 3.1 Tahk
- Tahu tasand leitakse tipupunktide (x, y, z) vähimruutude tasandina.
- `pitchDeg = atan(√(a² + b²))` tasandi `z = a·x + b·y + c` korral.
- `azimuthDeg` = langussuuna (−∇z) nurk põhjast päripäeva, normaliseeritud vahemikku [0, 360).
- `areaPlanM2` = polügooni pindala EPSG:3301 projektsioonis.
- `areaSlopedM2 = areaPlanM2 / cos(pitch)`. Kui kalle < 5°, siis `orientation = FLAT`.

### 3.2 Servade klassifitseerimine
Iga tahu serva kohta:
1. **Ühisserv** (kuulub kahele tahule):
   - horisontaalne (kõrguste vahe otstes < 0,15 m **[vaikimisi]**) ja kumer → `ridge`
   - kaldu ja kumer → `hip`
   - kaldu ja nõgus → `valley`
   - kumerus: mõlema tahu langussuund on servast eemale → kumer; servale suunatud → nõgus
2. **Välisserv** (kuulub ühele tahule):
   - horisontaalne ja tahu madalaimal kõrgusel → `eave`
   - kaldu → `rake`
   - horisontaalne, kuid kõrgemal kui tahu madalaim punkt ja külgneb hoone kõrgema osaga → `wall`
3. Lamekatuse (`FLAT`) välisservad on `eave`, kuid saavad hoiatuse `FLAT_ROOF` (äravool võib olla sisemine).

### 3.3 Vihmaveesüsteem
- `gutterLengthM` = kõigi `eave` servade pikkuste summa.
- **Rennilõigud:** `eave` servad, mis jagavad otspunkti (tolerants 0,2 m), liidetakse ahelateks. Kui ahel sulgub, siis `closedLoop = true`.
- **Nurgad:** ahela iga sisemise tipu juures on pöördenurk > 20° nurk. Märk (hoone polügooni suhtes) määrab, kas see on sise- või välisnurk.
- **Otsakorgid:** avatud lõigul 2, suletud lõigul 0.
- **Lehtrid ja torud** **[vaikimisi]**: `downpipesForRun = max(1, ceil(runLengthM / maxGutterPerDownpipeM))`, kus `maxGutterPerDownpipeM = 10`. `outlets = downpipes`.
- Torude arvus on 1 cm tolerants: `downpipesForRun = max(1, ceil((runLengthM − 0,01) / maxGutterPerDownpipeM))`, et koordinaatide ümardus ei lisaks täpselt 10 m lõigule toru.
- `downpipeLengthM = Σ üle rennilõikude (downpipesForRun × lõigu räästa kõrgus)`, kus lõigu räästa kõrgus on lõigu madalaim punkt maapinnast (CC-2). Ühel kõrgusel räästastega maja korral on see `downpipes × eaveHeightM`. Kui kõrgused pole teada, siis on iga lõigu kõrgus `3,0 m` **[vaikimisi]**, `eaveHeightEstimated = true` ja hoiatus `EAVE_HEIGHT_ESTIMATED`.
- Kasutatud reeglid tagastatakse väljal `drainage.rules`, et admin näeks, millega arvutati.

### 3.4 Paneelide paigutus
- Sisend: tahk, takistused, toode (`widthM`, `lengthM`, `powerWp`), servakaugused, paigaldussuund.
- **Servakaugused [vaikimisi]:** räästas 0,3 m · hari 0,3 m · otsaserv 0,3 m · nurgahari ja neel 0,3 m · takistuse ümber 0,3 m.
- Roofiti integreeritud valtskatuse moodulid paigaldatakse **pikisuunas räästast harja poole** (valtsi suunas). Seetõttu on vaikimisi paigaldussuund `along_slope`. **[kinnitada tooteandmetega]**
- Algoritm (MVP): kasutatav ala = tahk − servakaugused − takistuste puhvrid. Ala pööratakse nii, et langussuund on y-teljel, ja täidetakse ruudustikuga. Proovitakse N nihet (vaikimisi 10 × 10) ja valitakse suurima paneelide arvuga variant.
- Tahud jäetakse vaikimisi välja, kui: `orientation ∈ {N, NE, NW}` **või** kasutatav pind < 4 m² **[vaikimisi]** **või** kalle > 60°.
- `kwp = panelCount × powerWp / 1000`.

### 3.5 Toodangu hinnang
- Eelistatult tahu kaupa välise teenuse kaudu (nt PVGIS: kalle, asimuut, asukoht, kWp, kaod 14% **[vaikimisi]**).
- Varuvariant `simple`: `annualKwh = kwp × specificYield(azimuth, pitch)`, kus `specificYield = 950 × suunategur × kaldetegur` **[vaikimisi, ligikaudne]**. Tabelid on ühes kohas: `@roofit/roof-geometry` `simpleSpecificYield` (suunategur lõunast kõrvalekalde järgi: 0° 1,00 · 45° 0,95 · 90° 0,80 · 135° 0,62 · 180° 0,55; kaldetegur: 0° 0,87 · 15° 0,95 · 30–40° 1,00 · 50° 0,97 · 60° 0,91 · 90° 0,70; vahepealsed väärtused lineaarselt; lamedal tahul (< 5°) suunda ei arvestata). Fixture'id kasutavad sama funktsiooni (CC-2). Kinnitada PVGIS-iga.
- Kasutatud meetod ja eeldused tagastatakse väljal `production`.

### 3.6 Võrdsed haarad viilkatusel (eeldus)

Viilkatuse kaks kallet ehitatakse tavaliselt sama pikaks. Kui LOD2 annab ühele kaldele madalama räästa (tasapind ulatub üle renni, laiema räästa või kõrval oleva madalama osa), tuleb üks haar pikem. Seepärast **eeldatakse võrdseid haaru, kui pole selget märki vastupidisest**.

- Viilupaar on kaks kaldtahku (kalle ≥ 10°), millel on ühine hari, kalle vastassuunas ja kaldenurk sama (vahe ≤ 3°).
- Kui haarade pikkus erineb 3–15%, lõigatakse pikem haar lühema räästa kõrguseni. Kalle ja hari jäävad samaks, räästajoon ja selle all olev põhiplaani serv liiguvad mööda kallet üles. Lühem haar on alus, sest mõõdetud tasapind venib räästast sagedamini välja kui jääb lühemaks.
- Erinevus üle 15% (soolakarbi katus, pika kalde all veranda) või erinev kaldenurk on päris asümmeetria ja jääb alles. Kelpkatust ning räästanurki, mida kasutab ka mõni teine tahk, ei muudeta.
- Kui katust muudeti, kirjutatakse hoiatus `GEOMETRY_REPAIRED`.
- Märk, et üks haar ongi pikem (foto, laserandmetes mõõdetud erinev räästa kõrgus), lülitab reegli välja: `lod2ToRoofModel(…, { equalGables: false })`.
- Kood: `packages/roof-geometry/src/gable-symmetry.ts`. Näide: Loode tn 3 Karksi-Nuia, kus LOD2 annab haarad 8,1 ja 8,7 m, joonistel on need võrdsed ja reegel annab 8,1 m.

### 3.7 Räästa üleulatus ja seinajoon

- **LOD2 katuse kontuur on katuse välisserv**, mitte sein. Maa- ja Ruumiameti hoonekontuur (ETAK, ehitisregistri „ruumikuju“) on mõõdetud aerofotolt katuse serva järgi ja LOD2 katus on selle järgi lõigatud. Seinad on **räästa üleulatuse** võrra sees.
- **Katuse pindala, servade pikkused, vihmaveesüsteem ja paigutus ei muutu** — need käivad katuse kohta. Räästas muudab ainult seinte asukohta (3D-vaade, fassaad).
- `Edge.overhangM` on horisontaalne kaugus katuse välisservast seinani `eave` ja `rake` serva all. Allikad tähtsuse järjekorras:
  1. **Fotod** (kliendi fotod, kaldaerofotod): katuse otsad seina nurkade taga (viilu poolt pildistades paistavad räästad, pikikülje poolt otsaräästad) ja räästa alune serv. Tulemus on fassaadis `FacadeAppearance.eaves[]`.
  2. **Ehitisregister:** ehitisalune pind (seinte järgi, projektist) vs katuse kontuuri pind. Vahe jagatakse servadele kaaludega räästas 1 · otsaserv 0,6 · lamekatuse serv 0,3. Kasutatakse ainult siis, kui ehitisalune pind on 60–99,5% kontuuri pinnast ja räästas tuleb 0,15–1,2 m; muidu on registri andmed teise hoone osa või vigased (nt kortermaja, puuduv pind).
  3. **Tüüpiline [vaikimisi]:** räästas 0,5 m · otsaserv 0,3 m · lamekatuse serv 0,15 m.
- Serv, mille all on madalam katus (nt garaaži lamekatus), saab räästa nagu teised — katus ulatub ka seal seinast üle. Ehitisregistri hinnangus seda serva ei arvestata, sest selle all pole maapinda ja ehitisalune pind seda ei näe.
- **Katusealune** (autovarjualune, paadi katusealune, veranda katus): katus, mille laserandmed näitavad hoonekontuurist väljaspool. Kõik seintega osad on hoonekontuuris (ETAK), nii et väljaspool olev katus seisab postidel. Katuse täiendus (`ROOF_COMPLETION`) lisab selle tahuna id-ga `C1`, `C2`, … (lepingus rolli välja pole; paigutus ja 3D tunnevad selle id järgi ära). Kuju tuleb laserpunktide asukohast (0,5 m ruudustik, mitte kumer ümbris), maja kontuuri sisse ei ulatu. Lamekatuse serv, mis jätkub üle 0,6 m väljapoole, on katusealune, mitte räästas. 3D joonistab katusealuse alla postid (vabade servade nurkades ja iga ≤ 3 m järel, mitte maja seina ääres), seinu mitte; fassaadi lugemine ja ehitaja vaade selle servi seinteks ei loe.

## 4. Andmekvaliteet (`source.quality`)

| Väärtus | Tähendus |
|---|---|
| `high` | 3D-katusetahud otse allikast (nt LOD2-mudel või LiDAR), hoone kinnitatud |
| `medium` | Tahud tuletatud (nt jalajälg + kalde hinnang) või andmed vanemad kui 5 aastat |
| `low` | Olulised osad hinnangulised, admin peab kontrollima |

`low` korral on mõõtmise olek ikkagi `measured`, aga hoiatus `LOW_QUALITY_SOURCE` on kohustuslik.

## 5. Hoiatuste koodid (`warnings[].code`)

| Kood | Millal |
|---|---|
| `LOW_QUALITY_SOURCE` | `source.quality = low` |
| `BUILDING_AMBIGUOUS` | aadressipunkti lähedal on mitu sarnast hoonet ja klient ei kinnitanud ühte |
| `FLAT_ROOF` | vähemalt üks tahk on alla 5° |
| `STEEP_FACET` | tahk on üle 60° |
| `SMALL_FACET` | tahk on alla 2 m² (võib olla müra) |
| `OBSTACLES_UNKNOWN` | allikas ei anna takistusi, need võivad puududa |
| `EAVE_HEIGHT_ESTIMATED` | räästa kõrgus on vaikeväärtus |
| `PARTIAL_COVERAGE` | osa hoonest ei ole andmetes kaetud |
| `GEOMETRY_REPAIRED` | sisendgeomeetriat parandati (nt iselõikuv polügoon) |

## 6. Sünteetilised testkatused (kohustuslik testikomplekt)

Neid kasutavad `packages/roof-geometry` testid **ja** `packages/contracts/fixtures`. Nii on FE mockid ja BE arvutused samadel andmetel.

| ID | Kuju | Mõõdud | Oodatav (ligikaudne) |
|---|---|---|---|
| `gable-10x8-30` | viilkatus | 10 × 8 m, kalle 30°, hari pikiteljel, räästa kõrgus 3 m | 2 tahku · plaanis 80 m² · kaldes ≈ 92,4 m² · hari 10 m · räästas 2 × 10 m · otsaserv 4 × 4,62 m · renn 20 m (2 lõiku) · 4 otsakorki · 2 toru |
| `hip-12x8-25` | kelpkatus | 12 × 8 m, kõik tahud 25° | 4 tahku · plaanis 96 m² · kaldes ≈ 105,9 m² · hari 4 m · 4 nurgaharja · räästas 40 m (1 suletud lõik) · 4 välisnurka · 0 otsakorki · 4 toru |
| `l-shape-valley` | L-kujuline viilkatus | tiivad 10 × 8 ja 6 × 8 m, 35° | vähemalt 1 neel · vähemalt 1 renni sisenurk (täpne kuju ja väärtused määratakse BE-5.2-s) |
| `flat-15x10` | lamekatus | 15 × 10 m, 2° | 1 tahk `FLAT` · hoiatus `FLAT_ROOF` |
| `gable-chimney` | `gable-10x8-30` + korsten 0,6 × 0,6 m lõunatahul | | paigutus jätab korstna ümber 0,3 m vaba |

Täpsed oodatavad väärtused arvutab BE-5.2 analüütiliselt ja kirjutab `packages/roof-geometry/test/expected/*.json`. Fixture'id genereerib `tools/fixtures` (`pnpm fixtures:build`) `@roofit/roof-geometry` funktsioonidega `measureRoof` ja `layoutPanels` (CC-2); `pnpm fixtures:check` kontrollib kooskõla.
