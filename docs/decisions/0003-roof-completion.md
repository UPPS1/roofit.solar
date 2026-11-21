# ADR 0003 — Katuse täiendamine: lidari tõendid ja käsitsi parandus

- **Staatus:** accepted (kasutaja kinnitas 21.11.2026)
- **Kuupäev:** 2026-11-21
- **Seotud vaheetapid:** CC-4, CC-5, BE-0.5, BE-5.9, BE-5.10, BE-9.1–9.3, FE-10.1–10.3, INT-7.1–7.2 (kõik uued, vt allpool)
- **Muudab:** [mvp-plan.md](../mvp-plan.md) §2 „Väljas“ (katuse käsitsi parandamine) ja [ADR 0001](0001-roof-data-source.md) „Varuallikas: LiDAR pärast MVP-d“

## Kontekst

LOD2 mudel (ka EHR-i 3D-kaksik) lõikab katuse **hoone põhjajoone** järgi. Põhjajoon on seinte joon maapinnal. Seetõttu puudub mudelist iga katuseosa, mis ulatub üle seina:

1. **Räästad ja otsaservad.** Pilliroo tn 11 katuse plaanipindala (223,44 m²) võrdub põhja pindalaga (223,49 m²). Fotodel ulatub räästas ~0,5 m üle seina.
2. **Katus põhjajoone sisselõike kohal**, nt kaetud sissepääs või katusealune nurk. Pilliroo tn 11 loodekaldest (edaspidi **NW-tahk**: päris API-s F3, mock-fixture'is F1) puudub 1,33 × 4,78 m tükk (6,9 m²). Selle asemel on mudelis püstsein maapinnast 7,33 m kõrguseni. EHR-i registreeritud põhjajoonel on samas kohas sisselõige (punktid 533488,89 / 6469584,5 jne).
3. **Autovarjualused ja varikatused**, mida põhjajoonel pole.

Meie arvutus on kadudeta: Pilliroo NW-tahk on 100,908 m², allika kolmnurgad kokku 100,905 m²; 15 testhoonel on vahe alla 0,1%. Viga on andmeallika ülesehituses, mitte koodis. Selle parandamiseks on kaks teed:

- **C. Lidari tõendid:** Maa- ja Ruumiameti ALS-punktipilvest kontrollitakse, kas katusetasandil on punkte ka mudeli servast väljaspool. Neist tehakse parandusettepanekud ja tugevate tõendite korral rakendatakse need automaatselt.
- **D. Käsitsi parandus:** Roofiti töötaja parandab katust admin-vaates (täida sisselõige, lisa räästad, liiguta tippu, kustuta tahk). Server arvutab kõik mõõdud uuesti.

## Põhimõtted

1. **Üks tuum, kaks kasutajat.** Mõlemad teed kasutavad samu puhtaid geomeetriafunktsioone paketis `@roofit/roof-geometry` (BE-5.9). C pakub välja operatsioone, D rakendab neid töötaja otsusel.
2. **Server arvutab, klient kirjeldab.** Frontend saadab **operatsioonid** („täida NW-tahu sisselõige“, „räästas 0,5 m“), mitte valmis pindalasid. Pindalad, servad, rennid ja paigutus arvutatakse serveris `measureRoof` ja `layoutPanels` abil. Nii jääb üks tõde.
3. **Iga parandus on uus mõõtmise versioon.** `roof_measurements` hoiab juba päringu kohta mitut rida; kehtiv on viimane. Vana versioon jääb alles, seega saab parandused tagasi võtta ja auditeerida. Paigutus arvutatakse uue versiooni peale.
4. **Põhjajoon jääb seinajooneks.** `building.footprint` ei muutu. Muutuvad ainult tahud, mis võivad põhjajoonest välja ulatuda; `measureRoof` toetab seda juba (põhjajoonest väljas olevad servad jäävad räästaks).
5. **Lisandus on alati näha.** Käsitsi parandatud versioonil on väli `measurement.correction` (kes, millal, millised operatsioonid, märkus). Lidari automaatne lisandus tekitab hoiatuse `ROOF_EXTENDED` (CC-5).

## Valikud, mida kaaluti

| Valik | Plussid | Miinused | Otsus |
|---|---|---|---|
| Frontend saadab valmis geomeetria (polügoonid ja kõrgused) | lihtne leping | kliendis dubleeritud geomeetria; parandust ei saa uuel mõõtmisel uuesti rakendada | ei |
| **Frontend saadab operatsioonid, server rakendab** | üks arvutus; audit („räästas 0,5 m“); C ettepanekud on samad operatsioonid; uuesti rakendatav | leping on pikem (operatsioonide liigid) | **jah** |
| Lidarist täiesti uus katus (tasandid + kontuurid) | ei sõltu LOD2-st | BE-0.3: hõredas pilves on pindala 10–20% vale; suur algoritm | ei (ainult uusehitistele hiljem) |
| **Lidar ainult LOD2 kontrolliks ja laiendamiseks** | väike algoritm; LOD2 kontuurid jäävad alles | vajab lidari ruute (25–330 MB) | **jah** |
| nDSM 1 m GeoTIFF punktipilve asemel | väike fail | 1 m piksel on 0,5 m räästa jaoks liiga jäme | varuvariant sisselõigete jaoks |

## Otsus

### Kasutaja otsused 21.11.2026

1. **Käsitsi parandus ja lidari tõendid tulevad MVP-sse.** `mvp-plan.md` §2 on uuendatud.
2. **Räästal pole vaikimisi eeldust.** Räästad ja otsaservad tulevad ainult andmetest (lidar) või töötaja parandusest. Kui andmeid pole, jääb üleulatus 0 m ja mõõtmine ütleb seda ausalt. **Hiljem:** fotode üleslaadimine, millest arvutatakse räästad. See on eraldi töö ega kuulu sellesse ADR-i.
3. **Automaatne lidari parandus muudab kliendile näidatavat pindala.** Lidari tulemus on kehtiv mõõtmise versioon, nii et kliendi kokkuvõte, admin-vaade ja aruanne näitavad sama numbrit.
4. **Võrdlusväärtus:** Pilliroo tn 11 katus on päris AutoCAD-i joonistel **193 m² koos räästastega**. Seda kasutatakse INT-7.2-s (vt „Valideerimine“, sh lahknevus allpool).

### Mida teeme

1. Teeme **kõigepealt ühise tuuma (BE-5.9) ja D**, sest see annab kohe võimaluse Pilliroo-laadsed vead parandada ja selle tulemus on deterministlik.
2. **C** tuleb pärast seda ning kasutab D operatsioone ja versioonimist. `LIDAR=auto` korral rakendatakse automaatselt sisselõike täitmised `confidence: high` korral ning räästad ja otsaservad `confidence: high` või `medium` korral **[vaikimisi, INT-7.2 täpsustab]**. Madala usaldusega tulemused jäävad töötajale ettepanekuteks. Kliendile näidatakse alati kehtivat versiooni.
3. Leping laieneb **ainult lisavalt** (CC-4 → v0.3.0, CC-5 → v0.4.0). Olemasolev kood ei murdu.

---

## Ühine tuum

### BE-5.9 Mudeli parandusoperatsioonid — M · BE-geomeetria · sõltub: BE-5.8

- **Tee:** `packages/roof-geometry/src/corrections.ts`:
  - `measurementToRoofModel(m: RoofMeasurement): RoofModel`: tahud `polygon` + `vertexHeightsM` järgi, põhjajoon, takistused. Loogika on olemas skriptis `scripts/fixtures-check.ts`; tõsta see paketti ja ekspordi.
  - `applyCorrections(model, ops): { model, applied: AppliedOp[] }` järgmiste operatsioonidega:
    - `fillNotches { facetId }`: täidab kaldtahu ristkülikukujulised sisselõiked tahu enda telgedes (hari ja langus) tahu ümbritseva ristkülikuni. Täidab ainult siis, kui (a) sisselõike servad on harjaga paralleelsed või risti, (b) ükski teine tahk seda plaanis ei kata, (c) sisselõige on alla 25% ristkülikust. Uued tipud saavad z tahu tasandilt.
    - `overhang { eaveM, rakeM, facetIds? }`: nihutab tahu välimised räästa- ja otsaservad (mitte harja, neelu ega seinaliidet) tasapinnas väljapoole: räästas `eaveM` plaanis, otsaserv `rakeM`. Tipu kõrgus tuleb tasandilt, nurgad lõikuvad korrektselt. Kalle ja asimuut ei muutu.
    - `moveVertex { facetId, vertexIndex, to: Position }`: tipp liigub plaanis, z arvutatakse tahu tasandilt. Kui tippu jagab mitu tahku, liigub see kõigis.
    - `removeFacet { facetId }`.
    - `replaceFacet { facetId, polygon, vertexHeightsM }`: viimane abinõu, nt täiesti uue tahu jaoks.
  - Pärast operatsioone kontrollitakse geomeetriat: ise lõikuvad tahud või kattuvad tahud annavad `GeometryError` koos `facetId`-ga.
- **Valmis kui:**
  - Pilliroo NW-tahule rakendatud `fillNotches` annab tahu pindalaks 107,8 m² ±0,1, kaldkatus 195,5 m², kogu katus 245,2 m²; 1,33 m seinaliide kaob ja räästas pikeneb 1,33 m.
  - `overhang 0,5 / 0,3` Pilliroo kaldkatusel lisab ~24 m² ±1; kalle ja asimuut ei muutu.
  - L-katuse neelu ja kelpkatuse kolmnurktahke `fillNotches` ei muuda (negatiivsed testid).
  - `measurementToRoofModel(measureRoof(x))` ring-test kõigil fixture'itel annab samad mõõdud.

---

## D. Käsitsi parandus admin-vaates

### CC-4 Lepingu muudatus: mõõtmise parandus — S · Lead · sõltub: ADR 0003 kinnitus

- **Tee:** lisav muudatus, versioon **v0.3.0**:
  - `POST /v1/admin/roof-requests/{requestId}/measurement/corrections`. Keha `MeasurementCorrection`:
    - `baseMeasurementId` (uuid);
    - `ops: CorrectionOp[]` (1–50), `oneOf` diskriminaatoriga `type`: `fillNotches`, `overhang`, `moveVertex`, `removeFacet`, `replaceFacet`, kujud nagu BE-5.9-s;
    - `note` (≤ 1000 märki, valikuline);
    - `dryRun` (vaikimisi false).
  - Vastus 200 `CorrectionResult`: `{ measurement: RoofMeasurement, layout: PanelLayout | null }`. `dryRun` korral ei salvestata midagi ja `measurement.id` on ajutine.
  - Muud vastused: 401; 404; 409, kui `baseMeasurementId` pole enam kehtiv (keegi teine parandas või mõõdeti uuesti) või mõõtmine käib; 422 `ValidationProblem`, kus `errors[].path` osutab operatsioonile ja tahule (`GEOMETRY_INVALID`).
  - `RoofMeasurement.correction` (valikuline, ainult väljund): `{ baseMeasurementId, ops, note, correctedAt, correctedBy: string | null }`.
  - Hoiatust `MANUALLY_CORRECTED` **ei lisata**: uus `WarningCode` murraks `roof-geometry` `Record<WarningCode, string>` tüübikontrolli. Signaal on `measurement.correction` (rakendatud v0.3.0).
  - Valikuline: `GET /v1/admin/roof-requests/{requestId}/measurements` versioonide nimekirjaks (`id`, `measuredAt`, `source.provider`, `correction.note`, `totals.areaSlopedM2`). Tagasivõtmine = uus parandus vanema versiooni operatsioonidega või `remeasure`.
  - Mockid (`src/mocks/corrections.ts`) rakendavad parandusi **ligikaudselt**: tahu kuju, kalle ja pindala arvutatakse uuesti; servad ja rennid jäävad baasversioonist. Pilliroo `fillNotches` NW-tahule annab täpse eelgenereeritud fixture'i `measurements/pilliroo-11-corrected.json` (`tools/fixtures`, ajutine `fillNotches` kuni BE-5.9). 409: vana `baseMeasurementId`. 422: tundmatu tahk, vigane väli või stsenaarium `?mock=errors` (`GEOMETRY_INVALID`).
  - Ettepanek kirjutatakse faili [contract-changes.md](../agents/contract-changes.md) kui CC-4.
- **Valmis kui:** `contract:lint`, `contract:gen` ja `contract:test` on rohelised; mock vastab kõigile vastustele; fixture `pilliroo-11-corrected` läbib `fixtures:check`.

### BE-9.1 Paranduse endpoint — M · BE-API · sõltub: CC-4, BE-5.9, BE-6.3

- **Tee:** `src/modules/measurements/corrections.ts`:
  1. kontrolli, et `baseMeasurementId` on kehtiv (muidu 409);
  2. `measurementToRoofModel` → `applyCorrections` → `measureRoof`;
  3. paigutus kehtiva paigutuse parameetritega (`layoutPanels` + `withProduction`), muidu vaikeparameetritega;
  4. ühes transaktsioonis: uus `roof_measurements` rida (`source` sama, `correction` täidetud, `raw` = päringu keha) ja uus paigutus (`isCurrent` vahetus);
  5. `dryRun` arvutab samamoodi, aga ei salvesta.
  `GeometryError` → 422 koos operatsiooni indeksi ja `facetId`-ga. `remeasure` jääb samaks: see loob uue automaatse versiooni ja parandused jäävad ajalukku.
- **Valmis kui:** lepingutestid 200 (ka `dryRun`) / 401 / 404 / 409 / 422; integratsioonitest „Pilliroo `fillNotches` → uus versioon, paigutus seotud uue versiooniga, vana versioon alles“; kliendi kokkuvõte (`roofAreaSlopedM2`) näitab parandatud pindala.

### FE-10.1 Parandusrežiim: tööriistad — L · FE-admin · sõltub: CC-4 (mockid)

- **Tee:** detailvaate vahelehel „Mõõdud“ nupp **„Paranda katust“** avab parandusrežiimi:
  - **2D-pealtvaade (SVG, plaanis)** täpseks muutmiseks: tahud, põhjajoon katkendjoonega, tipud haaratavad, naabertippude ja servade külge haakumine. Valikuline ortofoto taust.
  - **3D-vaade** (olemasolev `Roof3D`) eelvaateks: lisatud osad värvitakse eraldi (kontuur või poolläbipaistev).
  - Tööriistad: „Täida sisselõige“ (vali tahk), „Räästad ja otsaservad“ (numbrilised väljad: räästas m, otsaserv m, kehtib kõigile või valitud tahkudele), „Liiguta tippu“ (lohistamine või numbriline nihe), „Kustuta tahk“.
  - Operatsioonid kogutakse kohalikku nimekirja, kus on tagasivõtmine ja uuesti tegemine (Ctrl+Z / Ctrl+Y).
  - Iga muudatuse järel küsitakse serverilt `dryRun` (debounce 300 ms) ja kuvatakse serveri arvutatud tulemus. Kliendis pindalasid ei arvutata.
  - Klaviatuur: tahu valik tabelist, tööriistad nuppudega, tipu nihe numbriliselt; lohistamine pole kohustuslik.
  - Tekstid failis `messages/et/admin.json` (`admin.correction.*`). Mõisted [roof-measurements.md](../domain/roof-measurements.md) §1 järgi: räästas, otsaserv, seinaliide.
- **Valmis kui:** Pilliroo mockis saab „Täida sisselõige“ abil NW-tahu täita ning eelvaade näitab 107,8 m² ja kogusummat 245,2 m²; räästa väljad töötavad; Vitest-testid tööriistadele; axe ilma rikkumisteta.

### FE-10.2 Salvestamine, võrdlus ja ajalugu — M · FE-admin · sõltub: FE-10.1

- **Tee:** enne salvestamist **võrdlustabel** „enne / pärast“ (tahu kaupa pindala, kogupindala, räästa ja rennide pikkus, paneelide arv, kWp), märkuse väli, nupp „Salvesta parandus“ → POST ilma `dryRun`-ita.
  - 409 korral teade „Mõõtmine muutus vahepeal“ ja nupp „Laadi uuesti“, kusjuures operatsioonid jäävad alles ja neid saab uuele versioonile uuesti rakendada.
  - 422 korral tõstetakse vigane tahk esile.
  - Päises märk „Käsitsi parandatud“ koos kuupäeva ja märkusega.
  - Kui `GET …/measurements` on lepingus, siis versioonide nimekiri koos „Taasta“ nupuga.
  - „Mõõda uuesti“ (FE-8.4) küsib kinnitust, kui kehtiv versioon on parandatud: „Parandused jäävad ajalukku, uus mõõtmine neid ei sisalda“.
- **Valmis kui:** Playwright mockide vastu: ava Pilliroo → paranda → salvesta → kokkuvõte ja aruanne näitavad 245,2 m²; 409 ja 422 voog.

---

## C. Lidari tõendid

### BE-0.5 Lidari juurdepääs ja tööriist — S · BE-uurija · võib alata kohe

- **Tee:**
  1. **Ruudu leidmine:** kaardileht = `f"{N_km − 6000}{E_km}"` (Pilliroo: N 6469, E 533 → **469533**). Kontrolli geoportaali nimekirja päringut (`plugin_act=otsing&kaardiruut=…&andmetyyp=lidar_laz_tava`; `madal` linnades): millised aastad ja lennutüübid on olemas, kas HTML-i parsimine on stabiilne, kas allalaadimisele kehtivad piirangud.
  2. **LAZ Node'is:** proovi npm-paketti `laz-perf` (WASM) Maa-ameti LAZ 1.4 failidega (`apps/api/test-data/raw/maaamet-lidar/*.laz`, punktivorming 6/7). Kui see ei tööta, on varuvariant PDAL-i või Pythoni (`laspy` + `lazrs`) eeltöötlus, mis kirjutab väljalõiked andmebaasi.
  3. **Klassid:** kontrolli, kas räästa punktid on klassis 6. Test-data README järgi on klass 6 ainult ETAK-i hoone sees, seega räästa punktid võivad olla klassis 1 (klassifitseerimata). Mõõda Pilliroo ruudul.
  4. Lae alla ruut 469533 ja lõika välja Pilliroo ümbrus (hoone + 3 m). Salvesta `apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz` koos litsentsiviitega.
- **Valmis kui:** README-s on otsus „Node `laz-perf` või eeltöötlus“, ruudu leidmise kirjeldus, klasside tähelepanek ja Pilliroo punktitihedus; Pilliroo väljalõige on testandmetes.

#### BE-0.5 tulemused (21.11.2026)

Üksikasjad on failis [spikes/roof-data/README.md](../../spikes/roof-data/README.md#be-05-lidari-juurdepääs), väljalõige failis `apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz`.

- **Otsus: BE-9.2 kasutab Node'i `laz-perf`-i** (0.0.7, WASM). See loeb Maa-ameti LAZ 1.4 faile (punktivorming 8, lisabaidid) bitihaaval samamoodi kui `laspy`. Kiirus on ~0,7 mln punkti/s ühes lõimes: madallennu ruut (16–30 mln punkti) võtab 24–44 s ja 240–400 MB mälu. Python (`lazrs`, paralleelne) on ~10× kiirem, aga lisaks API-le teise runtime'i. Lahtipakkimine käib `worker_threads`-is pg-bossi töös, iga ruut pakitakse lahti üks kord ja andmebaasi salvestatakse hoone väljalõige (~10 000 punkti). Pythoni või PDAL-i eeltöötlus jääb varuvariandiks.
- **Ruudu leidmine:** kaardileht `f"{N_km − 6000}{E_km}"`. Nimekirja HTML-fragment (`andmetyyp` ei filtreeri, tulevad kõik lennud) parsitakse regexiga `f=(\d{6})_(\d{4})_(madal|tava|mets)\.laz`. Allalaadimise lingis on `dl=1&f=<fail>`, server toetab `Range`-i ja `ETag`-i. Piiranguid ega robotikontrolli ei märganud. Valitakse uusim aasta, sama aasta korral `madal` enne `tava`-t, ja kontrollitakse, et hoone on pilves olemas. Pilliroo maja on olemas alles 2024. aasta pilves.
- **Pilliroo** (2024 madallend, 12.06.2024):
  - katusel 10,5 p/m²;
  - mudeli ja lidari nihe on (−0,1; −0,1) m ehk tühine. Nihkes on EHR-i põhjajoon (~1 m põhja poole);
  - kalded 22,8° / 22,9°, hari 8,20 m, räästad 5,37 m (NW) ja 5,93 m (SE) ühtivad LOD2-ga 0,15° ja 0,05 m piires. **Ebasümmeetria on päris**, kahtlus „LOD2 NW-kalle liiga suur“ ei kinnitu;
  - **sisselõikes on katus:** 61 tasandi punkti 5,0 m² kohta, 1,15 × tahu tihedus, `confidence: high`;
  - **räästaid üle LOD2 kontuuri pole** (≤ 0,15 m): kontuur on juba katuse serv. LOD2 koos täidetud sisselõikega annab 195,5 ± 4 m², mis sobib AutoCAD-i 193 m²-ga;
  - põhjajoonest väljas on lisaks ~60 m² lamekatust (klass 6, 3,8–4,1 m), mida ükski praegune operatsioon ei kata.
- **Klassid:** Pillirool on katusepunktid ka põhjajoonest väljas klassis 6. BE-0.3 hoonetel on kontuurist väljas olevad räästa punktid 40–89% klassis 1. Seega jääb BE-5.10 filtriks klassid 1 ja 6 ning klass 5 ainult tasandi lähedal.
- **Lead peab üle vaatama:**
  - BE-5.10 „Valmis kui“ nõuab Pillirool räästa hinnangut 0,3–0,7 m, aga lidar näitab ~0 m;
  - INT-7.1 räästas 0,5 / 0,3 m annaks Pillirool ~219 m², mis on rohkem kui joonise 193 m²;
  - kuidas käsitleda lidari leitud puuduvat lamekatust.

### BE-5.10 Lidari tõendid ja ettepanekud — L · BE-geomeetria · sõltub: BE-5.9, BE-0.5

- **Tee:** `packages/roof-geometry/src/lidar.ts`, puhas TS ilma I/O-ta. Sisend: `RoofModel` + punktid (`Float32Array` x, y, z EPSG:3301/EH2000, klass, lennuaasta). Väljund: `LidarEvidence` ja `CorrectionSuggestion[]`.
  1. **Filtreerimine:** jäta välja klass 2 (maapind), 7 ja 18 (müra). Kasuta klasse 1 ja 6 ning klassi 5 ainult tahu tasandi lähedal. Kõrgused teisenda maapinnast (`groundZ`).
  2. **Joondus:** otsi xy-nihe ±1,5 m piires sammuga 0,1 m, mis maksimeerib tasandil olevate punktide arvu. Kui nihe on üle 0,3 m, lisa tõenditesse ja kasuta seda. (EHR-i 3D-kaksik on Pillirool ~1 m nihkes EHR-i põhjajoonest; lidar näitab, kumb on õige.)
  3. **Tasandi kontroll:** tahu polügooni sees olevatele punktidele sobita tasand uuesti. Kui kalle või asimuut erineb üle 3°, tekib hoiatus `LIDAR_MISMATCH`: hoone võib olla muutunud, nagu Peetri talu BE-0.3-s.
  4. **Sisselõiked:** tahu ümbritseva ristküliku ja polügooni vahe. Kui seal on tasandil olevate punktide tihedus ≥ 50% tahu tihedusest ja vähemalt 8 punkti, tehakse ettepanek `fillNotches`.
  5. **Räästad:** iga välimise räästa- ja otsaserva kohta võetakse tasandil olevad punktid serva taga kuni 1,5 m kaugusel. Üleulatus = pideva punktirea (vahe < 2 × punktivahe) 90. protsentiil, piiratud vahemikku 0–1,2 m. Täpsus sõltub tihedusest: ~±0,3 m tavalennul (2,5 p/m²), ~±0,1 m madallennul (19 p/m²). Tulemus on ettepanek `overhang` koos `confidence`-ga.
  6. Igal ettepanekul on tõendid: punktide arv, tihedus, `confidence` (`high` / `medium` / `low`), lennuaasta.
- **Valmis kui:**
  - Pilliroo väljalõikel tehakse ettepanek `fillNotches` NW-tahule ja räästa hinnang jääb fotode põhjal 0,3–0,7 m vahele.
  - 3 testhoonel lidariga (`voru-70-tartu`, `sagadi-moisa`, `peetri-urvaste`) pole valesid täitmisi; Peetri talul tekib `LIDAR_MISMATCH`.
  - Tühi või hõre pilv (< 1 p/m²) ei anna ettepanekuid, vaid tõendi „andmed ebapiisavad“.
  - Jõudlus: < 1 s hoone kohta.

### CC-5 Lepingu muudatus: lidari ettepanekud — S · Lead · sõltub: BE-5.10 kuju

- **Tee:** lisav muudatus, versioon **v0.4.0**:
  - `RoofMeasurement.suggestions` (valikuline): `CorrectionSuggestion[]` = `{ id, op: CorrectionOp, reason, evidence: { pointCount, densityPerM2, confidence, capturedYear } }`;
  - `DataSource.lidar` (valikuline): `{ capturedAt, flight: madal | tava, densityPerM2, offsetM: [dx, dy] | null }`;
  - `WarningCode` saab väärtused `ROOF_EXTENDED` (automaatselt rakendatud lidari ettepanek) ja `LIDAR_MISMATCH`.
  - Valikuline: `GET /v1/admin/roof-requests/{requestId}/lidar-points` (kuni 20 000 punkti, plaanis WGS84 + kõrgus + klass + kas tasandil) 3D-kihi jaoks.
  - Mockid ja Pilliroo fixture koos ettepanekutega.
- **Valmis kui:** lepingu kontrollid rohelised; mockis on Pilliroo ettepanekud näha.

### BE-9.2 Lidari ruutude laadimine ja vahemälu — M · BE-API · sõltub: BE-0.5

- **Tee:**
  - `src/providers/lidar/`: ruudu leidmine (kaardileht), uusima aasta valik (`madal` eelistatud, siis `tava`), allalaadimine pg-bossi töös, kettal vahemälu `LIDAR_CACHE_DIR` (üks fail ruudu kohta, LRU, piirang `LIDAR_CACHE_MAX_GB`);
  - hoone väljalõige (hoone + 3 m) tabelisse `lidar_crops` (`buildingId`, ruut, aasta, lend, punktid `bytea` Float32 + klass, tihedus, `createdAt`). Ühe hoone väljalõige on ~10 000 punkti ehk ~130 KB;
  - muutujad `.env.example`-sse (`LIDAR=off|suggest|auto`, `LIDAR_CACHE_DIR`, `LIDAR_CACHE_MAX_GB`);
  - viisakus: üks allalaadimine korraga, korduskatse koos ootega, User-Agent ilma isikuandmeteta;
  - litsentsiviide toorandmetes.
- **Valmis kui:** integratsioonitest salvestatud ruuduga (võrguta); sama ruutu ei laadita kaks korda; `LIDAR=off` korral ei tehta ühtegi päringut.

### BE-9.3 Lidari täpsustustöö — M · BE-API · sõltub: BE-5.10, BE-9.1, BE-9.2, CC-5

- **Tee:** `LIDAR=auto` korral on lidar osa mõõtmisest, sest kasutaja otsuse järgi on lidari tulemus kliendi number. Klient ei tohiks näha kõigepealt üht ja siis teist pindala.
  - Kui hoone väljalõige on juba olemas või ruudu saab alla laadida ajapiiri `LIDAR_WAIT_S` sees (vaikimisi 90 s **[vaikimisi]**), jääb päring olekusse `measuring`, kuni täpsustus on tehtud. Siis läheb see olekusse `measured` juba lidari versiooniga.
  - Kui ajapiir ületatakse või lidari andmeid pole, läheb päring olekusse `measured` LOD2 tulemusega. Töö `refine-roof-lidar` jätkab taustal ja uus versioon muutub kehtivaks hiljem. Kliendi oleku leht näitab siis uut numbrit, seega FE-4.2 peab kokkuvõtte uuesti laadima.
  - `LIDAR=suggest` korral ei oota mõõtmine kunagi ja tulemused on ainult ettepanekud.
  - väljalõige → `lidarEvidence` → `suggestions` salvestatakse kehtivale mõõtmisele;
  - režiimis `auto` rakendatakse `confidence: high` ettepanekud BE-9.1 teenusega uue versioonina (`source.provider` = `lod2-ee+als`, hoiatus `ROOF_EXTENDED`); paigutus arvutatakse uuesti;
  - kui töötaja on vahepeal parandanud (kehtiv versioon on `correction`-iga), siis automaatselt ei rakendata midagi, salvestatakse ainult ettepanekud;
  - viga või andmete puudumine ei muuda mõõtmise olekut.
- **Valmis kui:** integratsioonitestid režiimidele `off` / `suggest` / `auto`; Pilliroo `auto` režiimis annab uue versiooni, kus NW-tahk on täidetud; ajapiiri ületamisel tuleb LOD2 tulemus ja hiljem uus versioon; kliendi kokkuvõte näitab kehtivat versiooni.

### FE-10.3 Lidari kiht ja ettepanekud — M · FE-admin · sõltub: CC-5, FE-10.1

- **Tee:**
  - parandusrežiimis paneel **„Lidari ettepanekud“**: iga ettepanek koos põhjuse, tõendite (punktid, tihedus, aasta) ja usaldusmärgiga ning nuppudega „Rakenda“ (lisab operatsiooni FE-10.1 nimekirja) ja „Eira“;
  - 3D-vaates kiht „Lidari punktid“, kui endpoint on olemas: tasandil olevad punktid aktsentvärviga, ülejäänud hallid;
  - `LIDAR_MISMATCH` hoiatus päises koos lennuaastaga.
- **Valmis kui:** Pilliroo mockis on ettepanek „Täida NW-tahu sisselõige“ ja „Rakenda“ annab sama tulemuse kui käsitsi tööriist; Vitest ja axe.

---

## Valideerimine

### INT-7.1 E2E parandusvoog — S · Integraator · sõltub: BE-9.1, FE-10.2
- **Tee:** Playwright päris API vastu: Pilliroo → paranda (`fillNotches` NW-tahule + räästas 0,5 / 0,3) → salvesta → kliendi oleku leht ja aruanne näitavad uut pindala → mõõda uuesti → parandus on ajaloos.
- **Valmis kui:** test on CI-s roheline.

### INT-7.2 Täpsuse võrdlus — M · Integraator + inimene · sõltub: BE-9.3, INT-4.1
- **Tee:** võrdlusandmed (INT-4.1 käsimõõtmised, Pilliroo projektjoonis või katusematerjali tellimus) vs kolm varianti: LOD2, LOD2 + lidari ettepanekud, LOD2 + töötaja parandus. Kokkuvõte faili `docs/validation/`.
- **Valmis kui:** tabel iga hoone kohta (pindala viga %, räästa viga m); otsus, kas `LIDAR=auto` on vaikimisi lubatud ja millised `confidence` lävendid jäävad.

### Pilliroo tn 11 lahknevus (kontrollida joonistelt)

AutoCAD-i joonistel on katus **193 m² koos räästastega**. LOD2 annab kaldkatusele **ilma räästata** 188,6 m², täidetud sisselõikega 195,5 m². Seega on LOD2 kaldkatus juba ilma räästata suurem kui joonise katus koos räästaga, ehk mõni LOD2 mõõt on liiga suur. Kahtlased kohad:

1. **Ebasümmeetrilised räästad:** LOD2-s on NW räästas 5,32–5,40 m ja SE räästas 5,91 m kõrgusel, kalded on mõlemal 22,8–23,0°. Seetõttu on NW-kalle plaanis ~1,3 m pikem (6,95 m vs 5,50 m harjast). Kui päris katus on sümmeetriline, on LOD2 NW-kalle ~20 m² liiga suur. Võimalik põhjus: LOD2 pikendas põhikatust üle madalama juurdeehituse.
2. **Kalle:** joonise kalle vs LOD2 22,9°.
3. **Harja pikkus:** joonise mõõt vs LOD2 14,57 m.
4. **Kas 193 m² on kaldpind või plaanipind:** plaanis oleks kaldpind ~209 m².

Joonistelt on vaja: kalle, harja pikkus, mõlema räästa kõrgus ja üleulatus, otsaserva üleulatus ning kas 193 m² on kaldpindala ja millised katuseosad sinna kuuluvad. Need on INT-7.2 esimene võrdluspunkt ja testivad ka BE-5.10 tasandi kontrolli.

---

## Järjekord ja sõltuvused

```
kohe:       BE-0.5 (uurija) ─────────────────────────────┐
            CC-4 (Lead) ──┬─> FE-10.1 ─> FE-10.2 ──┐     │
            BE-5.9 (geo) ─┴─> BE-9.1 (API) ────────┴─> INT-7.1
                                   │                     │
pärast D:   BE-5.10 (geo) <────────┴─────────────────────┘
            BE-9.2 (API, pärast BE-0.5) ─┐
            CC-5 (Lead) ─────────────────┼─> BE-9.3 ─> INT-7.2
                                         └─> FE-10.3
```

- **Paralleelselt kohe:** CC-4 (Lead), BE-5.9 (BE-geomeetria), BE-0.5 (BE-uurija). FE-10.1 algab kohe pärast CC-4 mocke ega oota backendi.
- **D on demoks valmis**, kui CC-4, BE-5.9, BE-9.1, FE-10.1 ja FE-10.2 on tehtud.
- **C** algab pärast BE-5.9 ja BE-0.5. Esimene kasulik tulemus on BE-5.10 + CC-5 + FE-10.3: ettepanekud töötajale, ilma automaatse rakendamiseta.

## Riskid

| Risk | Mõju | Leevendus |
|---|---|---|
| `fillNotches` täidab päris sisselõike (katuseterrass, rõdu katuses) | pindala liiga suur | D: töötaja otsustab. C: ainult lidari tõenditega ja ainult kui teist tahku seal pole. Hoiatus on alati näha. |
| Puud katuse kohal annavad valepunkte | vale räästas või täitmine | tasandi tolerants ±0,12 m, pidevuse nõue, klass 5 ainult tasandi lähedal, `confidence` |
| Hõre pilv maal (2,5 p/m²) | räästa täpsus ~±0,3 m | maal ainult ettepanekud, räästa lõpliku väärtuse kinnitab töötaja |
| Lidar on LOD2-st uuem ja hoone on muutunud | vastuolu | `LIDAR_MISMATCH`, töötaja otsustab |
| Geoportaali nimekirja HTML muutub või allalaadimine on piiratud | C ei tööta | BE-0.5 kontrollib; `LIDAR=off` vaikimisi kuni BE-9.3 on valmis |
| Lidari täpsustus ei jõua ajapiiri sisse | klient näeb kõigepealt LOD2 numbrit, hiljem lidari numbrit | ruutude vahemälu, `LIDAR_WAIT_S`, FE-4.2 laeb kokkuvõtte uuesti |
| LOD2 ise on mõnes mõõdus liiga suur (Pilliroo NW-kalle) | lidar lisab räästa liiga suurele katusele | BE-5.10 tasandi kontroll ja `LIDAR_MISMATCH`; kontroll joonistega INT-7.2-s |
| Suured failid (madallend ~300 MB/km²) | ketas, aeg | vahemälu piirang, ühe hoone väljalõige andmebaasi, ruut kustutatakse LRU järgi |
| Mock arvutab parandusi ligikaudselt | demo numbrid erinevad päris API-st | Pilliroo parandus on täpne eelgenereeritud fixture; mock märgib ligikaudsuse |

## Avatud küsimused (inimene)

1. ~~Kas käsitsi parandus tuleb MVP-sse?~~ Jah (21.11.2026).
2. ~~Räästa vaikimisi eeldus?~~ Pole, räästad tulevad andmetest; fotodelt arvutamine hiljem (21.11.2026).
3. ~~Kas lidar võib muuta kliendile näidatavat pindala?~~ Jah (21.11.2026).
4. ~~Kust pärineb 193 m²?~~ AutoCAD-i joonised, koos räästastega (21.11.2026).
5. **Pilliroo joonise mõõdud** (kalle, harja pikkus, räästaste kõrgus ja üleulatus, kas 193 m² on kaldpind), vt „Pilliroo tn 11 lahknevus“.
