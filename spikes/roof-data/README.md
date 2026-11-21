# spikes/roof-data

BE-0 andmeallika spike'i skriptid. **Ei lähe toodangusse.**

## `inspect-address.mjs`

Geokodeerib aadressi (In-ADS) ja salvestab hoone ümbrusest ortofoto ja nDSM-i (LiDAR-i kõrgusmudel) pildi kausta `out/` (gitis ei ole).

```bash
NODE_USE_ENV_PROXY=1 node spikes/roof-data/inspect-address.mjs "Võru tn 70, Tartu"
node spikes/roof-data/inspect-address.mjs --xy 659242,6473202 --size 120   # EPSG:3301 punkt
```

`NODE_USE_ENV_PROXY=1` on vajalik ainult siis, kui võrk käib HTTPS-proksi kaudu (nt pilvesessioon).

## Tähelepanekud BE-0.2 jaoks

- In-ADS gazetteer annab hoone aadressile ehitisregistri koodi (`tunnus` → `ehrCode`). Selle järgi saab hoonet otsida ka 3D-hoonemudelitest ja ehitisregistrist.
- In-ADS toetab ka pöördgeokodeerimist (`?x=..&y=..`, EPSG:3301).
- Ortofoto WMS (`EESTIFOTO`) ei ole tõeline ortofoto: kõrged hooned on kaldu (fassaad paistab). Seetõttu ei saa katuse kontuuri võtta otse pildilt.
- WMS-i `nDSM` kiht on värvidega joonistatud pilt (1 m piksel), mitte kõrguste väärtused. Mõõtmiseks on vaja toorandmeid (LiDAR-i punktipilv või kõrgusmudeli allalaadimine).

## `lod2_coverage.py`

Kontrollib Maa- ja Ruumiameti LOD2 3D-hoonemudelite katvust testaadressidel (EHR-koodi järgi) ja võtab kokku katuse geomeetria (polügoonid, tahud, kalded, pindalad).

```bash
# 1. lae alla omavalitsuste CityGML-failid (hooned_lod2-<omavalitsus>-citygml.zip) lehelt
#    https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html ja paki lahti kausta DIR
# 2.
python3 spikes/roof-data/lod2_coverage.py apps/api/test-data/addresses.json DIR [--extract OUT_DIR] > coverage.json
```

`--extract` salvestab iga leitud hoone CityGML-elemendi eraldi faili.

Andmete eripärad:
- Pinnad on tüüpimata `lod2MultiSurface` (pole `RoofSurface`/`WallSurface`). Katus eraldatakse seintest normaali järgi (kalle > 80° = sein).
- `posList`-i telgede järjekord on **põhi, ida, kõrgus** (EPSG:3301 N, E), mitte x, y.
- Atribuudid: EHR-kood, ADS-i ID, ETAK-i ID, `measuredHeight`, `als_aasta` (nt `2020 madal`), `lod2_muutmisaeg`.
- Kuus omavalitsust (Tallinn, Tartu, Harku, Rae, Haljala, Võru) on lahtipakituna ~1,1 GB, skaneerimine võtab ~20 s.

## `lidar_roof.py`

BE-0.3 prototüüp: leiab ALS-i punktipilvest ühe hoone katusetasandid ja võrdleb neid LOD2 mudeliga.

```bash
pip install laspy lazrs numpy scipy
python3 spikes/roof-data/lidar_roof.py voru-70-tartu \
  apps/api/test-data/raw/maaamet-lod2/voru-70-tartu.gml \
  473659_2024_madal.laz [--save-crop out.laz]
```

LAZ-failid on 1 km² ruudud. Ruudu number (1:2000 kaardileht) on `f"{põhi_km - 6000}{ida_km}"`, nt punkt N 6473202, E 659242 → `473659`. Failide nimekiri (kõik aastad ja lennutüübid):

```
https://geoportaal.maaruum.ee/index.php?lang_id=2&plugin_act=otsing&page_id=664&kaardiruut=473659&andmetyyp=lidar_laz_tava
```

Vastus on HTML, kus on allalaadimislingid (`...&dl=1&f=473659_2024_madal.laz...`). Lennutüübid: `madal` = madallend linnade kohal (tihe, ~300 MB/km²), `tava` = tavaline kevadlend (~25–40 MB/km²), `mets` = suvine metsalend, `keypoint` = maapinna põhipunktid.

Meetod: punktid LOD2 katuse ulatuses (maapind ja müra välja) → korduv RANSAC (tasandist kaugus < 0,10 m) → tasandi osad 0,5–0,9 m ruudustikul sidusateks osadeks → kalle, asimuut, pindala (hõivatud ruudud). Koordinaadid tuleb enne tasandite sobitamist tsentreerida, muidu on 3 punktiga lahendus numbriliselt ebastabiilne.

Tulemused on kaustas `results/`.

## BE-0.5 lidari juurdepääs

Kuupäev 21.11.2026. Testhoone on Pilliroo tn 11 (kaardileht 469533). Tööriistad: `lidar-node/read-laz.mjs` loeb LAZ-i Node'is, `lidar_evidence.py` võrdleb mõõtmist punktipilvega. Tulemus on failis [`results/pilliroo-11-lidar-evidence.json`](results/pilliroo-11-lidar-evidence.json), väljalõige `apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz`.

### Ruudu leidmine ja allalaadimine

1. **Kaardileht** (1:2000, 1 km²) on `f"{floor(N/1000) − 6000}{floor(E/1000)}"`, EPSG:3301. Pilliroo: E 533489, N 6469581 → **469533**. Lubatud vahemik on 377650–634632, väljaspool seda tuleb veateade.
2. **Nimekiri:** `GET https://geoportaal.maaruum.ee/index.php?lang_id=2&plugin_act=otsing&page_id=664&kaardiruut=469533&andmetyyp=lidar_laz_tava`
   - Vastus on ~6 KB HTML-fragment, mitte terve leht. Selles on `<h3>` ja `<ul>`, iga fail on kujul `<li><a href="…&f=469533_2024_madal.laz…">469533_2024_madal.laz</a> … ( 181.1 MB )</li>`.
   - **`andmetyyp` ei filtreeri.** `lidar_laz_tava` ja `lidar_laz_madal` annavad sama nimekirja, kus on kõik LAZ-lennud (`madal`, `tava`, `mets`). Ilma `andmetyyp`-ita tuleb „Error: unspecified dataset“. Vale lehe numbri korral tuleb `<div class="alert alert-danger">`, mille keel sõltub `lang_id`-st.
   - Parsimine: failinimi regexiga `f=(\d{6})_(\d{4})_(madal|tava|mets)\.laz`, suurus regexiga `\( ([\d.]+) (KB|MB) \)`. Struktuur on lihtne ja sama mis BE-0.3-s. Kaitse vormingu muutuse vastu: kui vastuses pole ühtegi faili ega `alert-danger`-it, jäetakse lidar vahele ja logitakse viga.
3. **Allalaadimine:** `GET https://geoportaal.maaruum.ee/index.php?lang_id=2&plugin_act=otsing&kaardiruut=469533&andmetyyp=lidar_laz_madal&dl=1&f=469533_2024_madal.laz&page_id=664`. Nimekirjas olevat parameetrit `no_cache` pole vaja.
   - Vastus on `application/octet-stream`, päistes on `Content-Length`, `ETag` ja `Last-Modified`. **`Range` päringud töötavad (206).** Seega saab katkenud allalaadimist jätkata ja vahemälu ETag-iga kontrollida. 2024. aasta faili `Last-Modified` on 09.04.2026: vanu faile töödeldakse vahel uuesti.
   - Server on Cloudflare'i taga. Robotikontrolli (challenge) ei tulnud ja `robots.txt` on tühi. Piiranguid ei märganud: tegin 8 nimekirja päringut ja laadisin alla 5 ruutu (kokku ~920 MB, 13–17 MB/s, 1,4–22 s faili kohta), üksteise järel ja üldise User-Agentiga.
   - Tingimused: Maa- ja Ruumiameti avaandmete litsents. Viide ja kuupäev peavad olema andmetega kaasas, vt `apps/api/test-data/raw/README.md`.
4. **Ruudu 469533 failid:** `madal` igal aastal 2015–2024 (lisaks 2008 ja 2013), `tava` 2010, 2012, 2014, 2017 ja 2021, `mets` 2015, 2019 ja 2023. Uusim on `469533_2024_madal.laz` (181,1 MB, 16,1 mln punkti). 2022. ja 2023. aasta madallennu failid on 333–353 MB ja 28–30 mln punkti, seega pole uusim fail alati kõige tihedam.
5. **Aasta valik:** võta uusim aasta. Sama aasta korral eelista `madal`-it `tava`-le. `mets` (suvine lend, puud lehtedes) sobib ainult siis, kui muud pole. **Kontrolli, et hoone on pilves olemas.** Pilliroo maja puudub 2017., 2021. ja 2022. aasta pilvest, 2023. aasta augustis on näha ainult vundament (~1,2 m kõrgune) ja maja on olemas alles 2024. aasta pilves. Kui LOD2 katuse kohal katusepunkte pole, on tulemus „andmed ebapiisavad“, mitte hoiatus `LIDAR_MISMATCH`.

### LAZ Node'is: `laz-perf` töötab

`lidar-node/` on eraldi kaust, mis ei kuulu pnpm-i tööruumi. Käivitamine: `cd spikes/roof-data/lidar-node && npm i && node read-laz.mjs FILE.laz [--bbox minE,minN,maxE,maxN] [--out crop.las]`.

- Maa-ameti failide vorming: LAS 1.4, **punktivorming 8** (RGB + NIR) ja 8 lisabaiti (Amplitude, Pulse width, Reflectance, Deviation), kirje pikkus 46 baiti. Pakkimine on LASzip „layered“ (kompressor 3), tüki suurus 50 000 punkti, skaala 0,01, nihe 0. Koordinaatsüsteem (EPSG:3301 + EH2000) on WKT-na VLR-is.
- `laz-perf@0.0.7` (WASM, klass `LASZip`) loeb neid faile Node 24-s õigesti. Kontrollisin `laspy`-ga: kogu ruudu klasside arvud ning 54 633 punktiga väljalõike x, y, z ja GPS-aeg on identsed. Skripti kirjutatud LAS-fail on `laspy`-ga loetav.
- Kiirus (`laz-perf` ühes lõimes, masinas 16 tuuma):

| Fail | Punkte | Node `laz-perf` | Python `laspy` + `lazrs` (paralleelne) | `lazrs` ühes lõimes |
|---|---|---|---|---|
| 469533_2024_madal (181 MB) | 16,1 mln | 23,5 s, RSS 240 MB | 1,9 s | 16,2 s |
| 469533_2023_madal (353 MB) | 30,5 mln | 43,8 s, RSS 396 MB | 3,5 s | – |
| hoone väljalõige (~10 000 p) | – | 20–40 ms | – | – |

- Piirangud:
  - `LASZip` vajab kogu faili WASM-i mälus. Skript loeb faili otse WASM-i mällu, et seda ei hoitaks mälus kaks korda.
  - JS API-s pole kodeerijat, seega ei saa LAZ-i kirjutada.
  - JS API ei paku tükitabeli dekoodrit, seega ei saa tükke paralleelselt lahti pakkida.
  - Esimene versioon (`async` generaator, iga punkti jaoks uus objekt) oli 30–45% aeglasem. Kiiruse jaoks on olulised sünkroonne tsükkel ja üks `DataView` kogu WASM-i mälu kohta.

**Otsus: BE-9.2 kasutab Node'i `laz-perf`-i.** Nii ei pea API konteinerisse lisama Pythoni ega PDAL-i runtime'i.

- Ruudu lahtipakkimine on taustatöö (pg-boss). See peab käima `worker_threads`-is, muidu blokeerib see 25–45 s sündmuste tsüklit.
- Iga ruut pakitakse lahti üks kord ja samas läbimises lõigatakse välja kõigi ootel hoonete väljalõiked.
- Väljalõiked salvestatakse andmebaasi (Float32 + klass, ~10 500 punkti ehk ~140 KB hoone kohta). Ruudufail jääb LRU-vahemällu.
- Aeg mahub `LIDAR_WAIT_S` (90 s) piiresse. Madallennul kulub allalaadimisele 15–22 s ja lahtipakkimisele 24–44 s, kokku 40–66 s. Tavalennul kulub kokku 5–10 s.
- Kui läbilaskevõime jääb hiljem väikeseks (nt paljude ruutude ette laadimisel), on varuvariant eeltöötlus Pythoni (`laspy` + `lazrs`) või PDAL-iga. See on ~10× kiirem.

### Pilliroo tn 11: lidar vs LOD2

Võrdlesin mõõtmist `packages/contracts/fixtures/measurements/pilliroo-11.json` (allikas `lod2-ee`) 2024. aasta madallennu punktipilvega (12.06.2024, üks lennurada). Maapinna kõrgus on 3,78 m EH2000: klassi 2 punktid 1–6 m kaugusel põhjajoonest väljaspool.

- **Tihedus:** kaldkatuse tasandil on 10,5–10,6 punkti/m², punktivahe 0,31 m. Kogu ruudu keskmine (kõik klassid) on 16,1 p/m².
- **Nihe:** xy-nihke otsing ±1,5 m piires andis parimaks nihkeks (−0,1; −0,1) m. Tasandil olevate punktide arv kasvas sellega ainult 0,4%. **Mudel ja lidar on joondatud** (nihe ≤ 0,15 m). EHR-i registreeritud põhjajoonel on sisselõike punkt 533488,89 / 6469584,5 (ADR 0003). See on ~1,0 m põhja pool sama nurga punktist mudelis ja lidaris (533489,14 / 6469583,52). Seega on nihkes EHR-i põhjajoon, mitte 3D-mudel.
- **Kalded ja kõrgused:**

| | LOD2 | Lidar |
|---|---|---|
| NW-tahu kalle / asimuut | 22,79° / 310,2° | 22,78–22,86° / 310,2° (RMS 3 cm) |
| SE-tahu kalle / asimuut | 22,96° / 130,3° | 22,83–22,89° / 130,3° (RMS 3 cm) |
| Hari maapinnast | 8,24 m | 8,20–8,21 m, plaanis samas kohas |
| NW räästas | 5,32–5,40 m | 5,37 m |
| SE räästas | 5,91 m | 5,93 m |
| Kalde laius plaanis harjast | NW 6,75–6,95 m, SE 5,50 m | NW 6,74 m, SE 5,41 m (äärmised punktid on ~0,15 m servast sees pool) |
| Harja pikkus | 14,57 m | 14,47–14,55 m (äärmised punktid) |

  **Ebasümmeetria on päriselt olemas.** NW-kalle on plaanis ~1,3 m pikem ja selle räästas on 0,56 m madalamal. ADR 0003 kahtlus, et LOD2 NW-kalle on ~20 m² liiga suur, lidari järgi ei kinnitu.
- **Sisselõige** (NW-tahu NE-otsas, 1,33 × 4,78 m):
  - Ristküliku sisemises osas (5,0 m², servadest vähemalt 0,15 m kaugusel) on **61 tasandil olevat punkti**, kõik klassis 6. Tihedus on 12,2 p/m² ehk 1,15 × tahu enda tihedus.
  - Otsaserva E5 taga jätkuvad tasandi punktid 1,37 m kaugusele (P90). See võrdub sisselõike laiusega.
  - NW-kalde otsaserv on kõigil kõrgustel u = 14,55 m juures, samas kohas kui SE-kaldel.
  - **Sisselõike kohal on katus.** `fillNotches` ettepanek on `confidence: high`.
- **Räästad ja otsaservad:** SE räästa, NW räästa ja nelja otsaserva taga on 0–2 tasandi punkti, kaugeim 0,14 m kaugusel. **LOD2 kontuurist väljapoole üleulatust ei ole (≤ 0,15 m, täpsus ~1 punktivahe).** Pilliroo LOD2 kontuur sisaldab räästaid juba ise. Fotodel nähtav ~0,5 m räästas on mõõdetud seinast ja sein jääb kontuuri sisse. Põhjajoone ja katuse plaanipindala on võrdsed (223,4 m²), sest siin ongi põhjajoon katuse kontuur.
- **193 m²:** LOD2 kaldkatus koos täidetud sisselõikega on 195,5 m². Lidari servade täpsus on ±0,1 m, mis annab 195,5 ± 4 m². AutoCAD-i 193 m² (−1,3%) mahub sellesse vahemikku. Kui lisada räästad 0,5 / 0,3 m, tuleks ~219 m², mis on liiga palju.
- **Lamekatused on LOD2-s väiksemad.** Põhjajoonest väljas on 3,8–4,1 m kõrgusel **~60 m² lamekatust** (0,5 m ruudustik, klassis 6 652 punkti, klassis 1 6 punkti):
  - NW-riba (F4) ulatub ~1,0–1,2 m kaugemale: harjast 9,6–9,9 m, LOD2-s 8,6–8,8 m.
  - NE-lamekatus (F3) jätkub sisselõikest loodes ~6 × 7–8 m suurusel alal.
  - 2023. aasta vundamendijooned katavad sama ala.
  - BE-5.10 operatsioonid seda ei kata: `fillNotches` täidab ainult tahu ümbritseva ristküliku ja `overhang` ulatub kuni 1,2 m.
- **Klassid:**
  - Pilliroo kaldkatuse tasandi punktid põhjajoone sees on 99,8% klassis 6 (1890 / 1893). Põhjajoonest väljas on NW-tasandil 134 punkti klassis 6, 2 klassis 1 ja 35 klassis 5 (puu lähedal). Pillirool on katusepunktid ka põhjajoonest väljas **klassis 6**, seega ei ole klass 6 selle põhjajoone järgi lõigatud.
  - BE-0.3 hoonetel võrdlesin `maaamet-lod2` kontuuriga punkte katuse kõrgusel (vähemalt madalaim räästas − 0,5 m). Kontuurist väljas on Võrul 184 punkti kuni 0,4 m kaugusel (40% klassis 1), Sagadil 190 punkti kuni 1,0 m kaugusel (≈ 89% klassis 1) ja Peetris 51 punkti kuni 1,0 m kaugusel (≈ 45% klassis 1). Neil hoonetel ulatuvad räästad osaliselt kontuurist välja ja on suuresti klassis 1.
  - **BE-5.10 peab kasutama klasse 1 ja 6 ning klassi 5 ainult tasandi lähedal**, nagu plaanitud.

### Mida BE-5.10 ja BE-9.2 peavad teadma

1. Pilliroo räästa ettepanek peab olema ~0 m või puuduma, mitte 0,3–0,7 m. BE-5.10 „Valmis kui“ punkt „räästa hinnang 0,3–0,7 m“ on lidariga vastuolus ja Lead peaks selle üle vaatama. Üleulatus sõltub hoonest. Osal LOD2 mudelitel on kontuur katuse serv (Pilliroo; Võrul ulatub katus kontuurist ~0,2–0,4 m välja), osal on kontuur sein (Sagadil ulatub katus kuni ~1 m välja).
2. Pillirool on nihe tühine. Nihke otsing on siiski vajalik, sest EHR-i põhjajoon võib olla ~1 m nihkes.
3. Pillirool puudub mudelist ~60 m² lamekatust põhjajoonest väljas. Praegused operatsioonid sellist tõendit ei kata. Lahendus on kas töötaja `replaceFacet` või uus ettepaneku liik (Leadi otsus).
4. Enne tasandi kontrolli peab tööriist veenduma, et hoone on valitud aasta pilves olemas.
5. `lidar_evidence.py` on BE-5.10 algoritmi prototüüp (joondus, tasand, sisselõige, punktid servade taga). Selle väljund on võrdlusväärtus TS-implementatsiooni testidele.

```bash
python -m venv .venv && .venv/Scripts/pip install "laspy[lazrs]" numpy pyproj
.venv/Scripts/python spikes/roof-data/lidar_evidence.py \
  packages/contracts/fixtures/measurements/pilliroo-11.json \
  apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz
```
