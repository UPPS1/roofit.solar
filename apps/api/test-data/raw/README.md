# Toorandmed (BE-0.3)

Andmeallikate toorandmed testaadresside kohta. Failinimi on `<provider>/<addressId>.*`, kus `addressId` on `../addresses.json` kirje `id`. Neid kasutavad andmeallika adapter (BE-5.6) ja selle testid.

| Kaust | Sisu | Kirjeid |
|---|---|---|
| `maaamet-lod2/` | Maa- ja Ruumiameti LOD2 3D-hoonemudel: üks `bldg:Building` CityGML 2.0 element hoone kohta, välja võetud omavalitsuse failist (`spikes/roof-data/lod2_coverage.py --extract`) | 15 (kõik testaadressid) |
| `maaamet-lidar/` | Maa- ja Ruumiameti ALS-i punktipilv (LAZ 1.4), välja lõigatud hoone ümbert (LOD2 katuse ulatus + 2 m) | 3: `voru-70-tartu` (2024 madallend), `peetri-urvaste` (2024), `sagadi-moisa` (2022) |

## Andmete eripärad

- LOD2: pinnad on tüüpimata `lod2MultiSurface`. `posList`-i järjekord on **põhi, ida, kõrgus** (EPSG:3301). Kõrgus on EH2000 süsteemis (absoluutne, mitte maapinnast).
- LAZ: koordinaadid on tavalises järjekorras **ida, põhi, kõrgus** (EPSG:3301, EH2000). Klassid: 1 klassifitseerimata, 2 maapind, 5 taimestik, 6 hoone, 7 ja 18 müra (BE-0.5 mõõtis: klass 6 ei piirdu ETAK-i põhjajoonega, vt „Lidar (BE-0.5)“). Punktidel on RGB.
- XML-i nimeruumide prefiksid on `ns0`…`ns4` (Pythoni ElementTree väljund), sisu on muutmata.

## Lidar (BE-0.5)

Mõõdetud 21.11.2026 Pilliroo tn 11 ruudul. Skriptid: `spikes/roof-data/lidar_crop_pilliroo.py` (väljalõige), `lidar_pilliroo_analysis.py` (tõendid), `laz-perf/decode-check.mjs` (Node'i dekodeerimine).

**Otsus: Node `laz-perf` (WASM), eeltöötlust pole vaja.** `laz-perf@0.0.7` dekodeerib Maa-ameti LAZ 1.4 punktivormingut 8 (46 B/punkt) õigesti: klasside arvud ja kõrgused klapivad `laspy`-ga. Terve ruut mällu: 2021 tava 38,8 MB / 3,1 M punkti 3,4 s; 2024 madal 190 MB / 16,1 M punkti 15 s (peab mahtuma mällu, seega BE-9.2 teeb väljalõike pg-bossi töös, mitte päringu ajal). Punktiformaat on 8, mitte 6/7 (RGB + NIR). `getPoint` annab toorbaidid: x, y, z `Int32` nihkega 0, 4, 8 pluss skaala/nihe päisest, klass baidil 16.

**Ruudu leidmine.** Kaardileht = `f"{N_km − 6000}{E_km}"`: Pilliroo N 6469, E 533 → `469533`. Nimekirja annab `https://geoportaal.maaruum.ee/index.php?lang_id=1&plugin_act=otsing&kaardiruut=469533&andmetyyp=lidar_laz_tava&page_id=614` (`geoportaal.maaamet.ee` suunab `.maaruum.ee`-le: kasuta `curl -L` või uut domeeni). Vastus on HTML-i lõik, milles iga fail on `<li><a href="…&dl=1&f=469533_2024_madal.laz&…">nimi</a> … ( 181.1 MB )`; parsimiseks sobib regex `\d{6}_(\d{4})_(madal|tava|mets)\.laz` ja suurus. `andmetyyp=lidar_laz_tava` annab nimekirja **kõigi** lennutüüpide kohta (`madal`, `tava`, `mets`), alla laadimiseks tuleb `andmetyyp` panna faili tüübiga (`lidar_laz_madal` jne). Allalaadimine on avalik, ilma sisselogimiseta ja mingeid piiranguid me ei märganud; HTML-i vorming pole API, seega parser peab ebaõnnestuma valjusti ja ruudu suurusi tuleb mitte eeldada.

Pilliroo ruudul on 19 faili aastatest 2008–2024: `madal` 2024 (181 MB), 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2013, 2008; `tava` 2021 (37 MB), 2017, 2014, 2012, 2010; `mets` 2023, 2019. Uusim `madal` on 2024, uusim `tava` 2021.

**Klassid (olulised BE-5.10 jaoks).**
- **Klass 6 pole ainult ETAK-i põhjajoone sees.** 2024 madallennul on Pilliroo ümbruses 3184 klassi 6 punkti, neist 2423 põhjajoone sees ja **761 väljaspool** (sisselõike kohal ja räästal). Klass 6 on seega kasutatav ka räästa ja sisselõike tõendina.
- **2021 tavalennul klassi 6 pole üldse** (ainult 1, 2, 5, 7, 9, 18). Katus on seal klassis 1 (172 punkti põhjajoone sees, 370 väljas) ja klassis 9 (vesi, ruudu mujal). BE-5.10 ei tohi tugineda klassile 6; kasuta klasse 1 ja 6 koos tasandi kõrgusekontrolliga, nagu ADR 0003 ütleb.
- Klass 5 (taimestik) on Pilliroo ümber, mitte katusel (1 punkt sees).

**Pilliroo punktitihedus (hoone + 3 m, 29,1 × 25,4 m).** 2024 madal: 10 477 punkti; põhjajoone sees 11,0 p/m², katusetasanditel 10,7–12,5 p/m² (tasandi sobitusviga RMS 0,016–0,035 m). 2021 tava: 3686 punkti; põhjajoone sees 4,1 p/m². Üks väljalõige on 10 477 × 46 B ≈ 116 KB LAZ-ina (~130 KB `Float32`-ina, nagu BE-9.2 eeldab).

**Testandmed.** `maaamet-lidar/pilliroo-11.laz` (2024 madal) ja `pilliroo-11-2021-tava.laz` (2021 tava): hoone (tahkude ja põhjajoone ümbris) + 3 m.

## Litsents ja viide

Andmed: **Ehitiste 3D-mudelid ja kõrgusandmed: Maa- ja Ruumiamet, laaditud 21.11.2026.**
LOD2 failid on kuupäevaga 14.11.2026, punktipilvede skaneerimisaastad on failinimedes ja ülal.

Maa- ja Ruumiameti avaandmete litsents: https://geoportaal.maaruum.ee/opendata-licence
Litsents lubab ärilist kasutust, tuletisi ja edasilevitamist tingimusel, et allikale ja andmete kuupäevale viidatakse ning see viide on andmetega kaasas.
