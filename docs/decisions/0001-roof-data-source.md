# ADR 0001 — Katuse 3D-andmete allikas

- **Staatus:** accepted (kinnitas kasutaja 21.11.2026)
- **Osaliselt muudetud:** [ADR 0003](0003-roof-completion.md) (21.11.2026): lidarit kasutatakse MVP-s LOD2 kontrolliks ja laiendamiseks (räästad, sisselõiked), mitte uue katuse allikana.
- **Kuupäev:** 2026-11-21
- **Autor:** BE-uurija

## Kontekst

Süsteem peab aadressi järgi mõõtma katuse: tahud (pindala, kalle, asimuut), servad (hari, nurgahari, neel, räästas, otsaserv, seinaliide), vihmaveesüsteem ja takistused ([roof-measurements.md](../domain/roof-measurements.md)). Vaja on allikat, mis annab Eesti hoonetele katuse **3D-geomeetria**: tahkude polügoonid koos kõrgustega, millest `packages/roof-geometry` arvutab servad ja rennid.

Täpsuseesmärgid ([mvp-plan.md](../mvp-plan.md) §2): kogupindala ±5%, räästa/renni pikkus ±5%, tahkude arv õige, kalle ±3°. Vähemalt 80% testaadressidest mõõdetakse automaatselt.

Kõik väited allpool on kontrollitud 2026-11-21 allikate ja testaadresside ([addresses.json](../../apps/api/test-data/addresses.json), 15 hoonet) peal. Kui midagi ei saanud kontrollida, on see kirjas.

## Kriteeriumid

1. **Katvus Eestis**, kontrollitud testaadressidel
2. **Geomeetria:** kas annab tahud 3D-s (polügoonid), kalde, kõrgused, servad
3. **Täpsus**
4. **Andmete vanus** ja uuendamine
5. **Litsents:** kas äriline kasutus ja salvestamine on lubatud
6. **Hind** 1000 päringu kohta
7. **Latentsus**
8. **Takistused** (korstnad, katuseaknad jne)

## Valikud

### A. Maa- ja Ruumiameti 3D-hoonemudelid (LOD2)

Riiklik andmestik: kõik Eesti hooned (856 360 objekti), tehtud automaatselt aerolaserskaneerimise (ALS) punktipilvest ja ETAK-i hoonete jalajälgedest. Alla laaditav omavalitsuste kaupa (CityGML, OBJ, Esri GDB). Tallinn on CityGML-ina 31,5 MB (zip), kogu Eesti 321 MB.

**Kontrollitud testaadressidel** (skript [`spikes/roof-data/lod2_coverage.py`](../../spikes/roof-data/lod2_coverage.py), andmed laaditud 2026-11-21, failide kuupäev 2026-11-14):

| Testaadress | Leitud | Tahke | Kalded (°) | Katus plaanis (m²) | ALS-i aasta | Märkus |
|---|---|---|---|---|---|---|
| sagadi-moisa (mansard) | ✅ | 7 | 14–17, 37–42 | 1049 | 2018 | mansardi kaks kallet on näha |
| kakumae-tee-50 (mitmeosaline) | ✅ | 11 | 17–32 | 236 | 2020 | |
| kakumae-tee-37 („viil“) | ✅ | 4 | 22, 51–52 | 241 | 2020 | tegelikult murdviilkatus, BE-0.1 liigitus oli vale |
| sihi-127 (kelp) | ✅ | 4 | 17–18 | 103 | 2020 | 4 tahku 4 suunas, õige |
| peetri-urvaste (L) | ✅ | 5 | 17, 38–39 | 290 | 2019 | |
| puisniidu-tee-4 (ridaelamu) | ✅ | 1 | 5 | 602 | 2020 | madala kaldega, mitte päris lame |
| voru-70-tartu (kelp) | ✅ | 4 | 29–30 | 267 | 2020 | klassikaline kelp, õige |
| sopruse-pst-200 (lame) | ✅ | 2 | 0–3 | 1914 | 2020 | 33 polügooni (pealisehitised) |
| mustakivi-tee-13 (lame, suur) | ✅ | 15 | 2–62 | 25 254 | 2020 | järsud kalded on müra/pealisehitised |
| kreutzwaldi-31-voru (kelp) | ✅ | 4 | 38–42 | 228 | 2020 | |
| koidula-12a (viil) | ✅ | 4 | 22–24 | 437 | 2020 | 19 polügooni |
| muuseumi-tee-2 (pult, ERM) | ✅ | 2 | 2, 13 | 25 290 | 2020 | põhitahk 2°, ühe kaldega, õige |
| weizenbergi-37 (Kadrioru loss) | ✅ | 10 | 2–31 | 944 | 2020 | |
| raekoja-plats-1 (raekoda) | ✅ | 6 | 6–59 | 586 | 2020 | järsk gooti katus, õige |
| palmse-mois (kelp) | ✅ | 6 | 21–41 | 468 | 2018 | |

Tulemus: **15/15 leitud** ehitisregistri koodi järgi, In-ADS-i aadressi ID klapib 15/15. Kalded ja tahkude arv on silma järgi usutavad (võrreldud ortofotoga). „Tahke“ on samasuunaliste polügoonide rühmad (kalle ±3°, asimuut ±15°), mitte veel lõplik tahkude arv. Käsimõõtmisega pole veel võrreldud (INT-4.1).

| Kriteerium | Hinnang |
|---|---|
| Katvus | ✅ kogu Eesti, testaadressidel 15/15 |
| Geomeetria | ✅ katusepolügoonid 3D-s (tipud x, y, z), sobivad otse `RoofModel.facets` sisendiks. ⚠️ Pinnad on tüüpimata `lod2MultiSurface` (pole `RoofSurface`/`WallSurface`): katus tuleb seintest eraldada normaali järgi. Servi ega tahkude naabrust ei anta, need arvutab `roof-geometry`. Atribuudid: EHR-kood, ADS-i ID, ETAK-i ID, `measuredHeight`, `als_aasta`, `lod2_muutmisaeg`, hoone tüüp. |
| Täpsus | ❓ dokumenteerimata. Mudelid on tehtud „täisautomaatselt, käsitsi parandamata“, andmestik on märgitud „arenduses“. Testaadressidel usutav, aga mõõtmata. Teadaolev müra: suurtel lamekatustel väikesed järsud polügoonid. |
| Vanus | ⚠️ enamus mudelitest 2021 (ALS 2019–2020). Muutunud hooned uuendatakse igal aastal (Tallinnas 2023: 2663, 2024: 690, 2025: 851 hoonet). Pärast viimast skaneerimist ehitatud majad puuduvad. |
| Litsents | ✅ Maa- ja Ruumiameti avaandmete litsents (01.01.2025): tasuta, tähtajatu, **äriline kasutus, tuletised ja edasilevitamine lubatud**. Kohustus: viidata allikale ja andmete kuupäevale („Ehitiste 3D-mudelid: Maa- ja Ruumiamet 2026“). |
| Hind | ✅ 0 € |
| Latentsus | ✅ päringu-API-t pole, ainult failid. Laadime andmestiku oma andmebaasi (PostGIS), päring EHR-koodi järgi on millisekundites. Vaja on perioodilist uuendamist (nt kord kvartalis). |
| Takistused | ❌ eraldi objekte pole (ainult üks pindade hulk hoone kohta). Katusekuplid võivad olla väikeste tahkudena. Korstnaid ja katuseaknaid ei ole. |

### B. Maa- ja Ruumiameti ALS-i punktipilv ja kõrgusmudelid (LiDAR)

Toorandmed, millest LOD2 on tehtud: LAZ 1.4, 1 km² ruudud, automaatne klassifikatsioon (sh klass 6 = hooned). Kõrgusmudelid: DSM ja nDSM 1 m ja 5 m (GeoTIFF), uusimad 2021–2024 andmetest. Linnades lisaks madalalennu skaneerimine. Punktitihedust lehel ei ole (kontrollida BE-0.3-s).

| Kriteerium | Hinnang |
|---|---|
| Katvus | ✅ kogu Eesti (testaadressidel kontrollimata; LOD2 `als_aasta` näitab, et kõigil on ALS-andmed 2018–2020) |
| Geomeetria | ⚠️ ainult punktid või 1 m ruudustik. Tahkude eraldamine (tasandite sobitamine, kontuurid) on oma algoritm, mis on suur töö. |
| Täpsus | ❓ sõltub punktitihedusest ja meie algoritmist. 1 m DSM on väikeste tahkude jaoks liiga jäme. |
| Vanus | ✅ uuem kui LOD2 (kuni 2024) |
| Litsents | ✅ sama avaandmete litsents |
| Hind | ✅ 0 € (aga arvutuskulu) |
| Latentsus | ⚠️ failid tuleb alla laadida ja töödelda. Sobib eeltöötluseks, mitte päringu ajal. |
| Takistused | ⚠️ põhimõtteliselt tuvastatavad (korstnad on punktipilves näha), aga see on veel üks oma algoritm |

Kasulik **varuallikana ja täpsustuseks**: LOD2 kontroll, uued hooned, takistused. Mitte MVP põhiallikana.

### C. Google Maps Platform Solar API (Building Insights)

REST-API: `buildingInsights:findClosest(lat, lng)`. Tagastab hoone ja katusesegmendid (`roofSegmentStats`): kalle, asimuut, pindala, segmendi ristkülikukujuline piirdekast ja tasandi kõrgus keskel, lisaks paneelide paigutuse ja toodangu hinnangu.

| Kriteerium | Hinnang |
|---|---|
| Katvus | ✅ dokumentide järgi: HIGH-kvaliteet (0,1 m/px aerofoto) laienes Eestisse 08.05.2026. ❓ **Testaadressidel kontrollimata**: vaja API võtit (vt „Avatud küsimused“). |
| Geomeetria | ❌ segmentide **polügoone ei anta**, ainult piirdekast. Servi (hari, neel, räästas) ei anta, nii et renni ja räästa pikkust ei saa arvutada. Polügoone annab ainult olemasolevate paneelide tuvastus (`detectedArrays`, alates 28.10.2026). DSM-i saab eraldi `dataLayers`-ist (kallis, vt hind), aga sellest 3D-mudeli ehitamine on tingimustega keelatud (vt litsents). |
| Täpsus | ❓ kontrollimata |
| Vanus | `imageryDate` iga vastusega. Eesti andmed lisandusid 2026. |
| Litsents | ⚠️ kasutus on lubatud just meie eesmärgiks (energiasüsteemi teostatavus, projekteerimine, kliendi küsitud pakkumine; EEA tingimuste §21.1). **Salvestamine:** tulemusi võib hoida kuni 30 päeva, siis tuleb kustutada. Erand: andmed, mis on lisatud pakkumisse või projekti („fixed media“). **Tuletised:** Google'i sisust 3D-mudeli ehitamine on keelatud. Kaardil näitamine ainult Google'i kaardil ja Google'i viitega. EEA arveldusaadressiga projektidel puuduvad aadressiväljad (meile pole olulised). |
| Hind | ⚠️ Building Insights: 10 000 päringut kuus tasuta, siis **10 $ / 1000** (alates 100 001 päringust odavam: 5 $ → 3,50 $). Data Layers (DSM): 1000 tasuta, siis **75 $ / 1000**. Välja jäävad (404) päringud on tasuta. |
| Latentsus | ✅ sünkroonne REST, limiit 600 päringut minutis |
| Takistused | ❌ ei anta (on ainult olemasolevad paneelid) |

Kasulik **võrdluseks ja kontrolliks** (kalle, asimuut, olemasolevad paneelid). Põhiallikaks ei sobi: servi pole ja salvestamine on piiratud.

### D. Kommertslikud katusemõõtmise teenused

Kontrollitud veebiotsinguga (allikad allpool). Ükski ei paku Eestis aadressi järgi katusetahke koos servadega.

| Teenus | Eesti katvus | Mida annab | Hinnang |
|---|---|---|---|
| EagleView (Assess, Pictometry) | ❌ ei leitud (USA, Kanada, UK, India) | 3D-katuse raport servadega | ei sobi |
| Nearmap | ❌ (USA, Kanada, Austraalia, Uus-Meremaa) | AI-katusemõõdud, servad | ei sobi |
| Hover, Roofr, Roof Manager | ❌ ei leitud (USA-keskne) | raportid | ei sobi |
| Vexcel Data Program | ⚠️ jah, Tallinn ja Harjumaa (lennud aastaringselt); ülejäänud Eesti teadmata | 7,5–15 cm orto- ja kaldfotod, DSM, hoone atribuudid (katuse kuju, materjal) | tahke ja servi pole, hind kokkuleppel. Võimalik tulevikus fotode allikana. |
| Maxar/Vantor Precision3D | ❓ „globaalne“, Eesti kinnitamata | satelliidi-DSM, mudel | jäme, minimaaltellimus |
| Bluesky, Cyclomedia, HxGN | ❌ ei leitud | | ei sobi |
| Aurora Solar, OpenSolar | kaudselt (Google'i või Vexceli andmed) | rakendus, mitte andme-API | ei sobi |
| Render-a (Eesti) | ✅, aga vaja oma drooni lendu | 3D-mudel droonifotodelt | käsitsi tee täiendus, mitte automaatne |

Avalikku Eesti päikesepotentsiaali kaarti ei leitud (on ainult Tartu ja TalTechi uurimistööd).

## Kokkuvõte

| Kriteerium | A. LOD2 | B. LiDAR | C. Google Solar | D. Kommerts |
|---|---|---|---|---|
| Katvus (testaadressid) | ✅ 15/15 | ✅ (kaudselt) | ❓ kontrollimata | ❌ / ⚠️ |
| Tahud 3D-polügoonidena | ✅ | ⚠️ oma algoritm | ❌ ainult statistika | ❌ |
| Servad / rennid arvutatavad | ✅ (roof-geometry) | ⚠️ | ❌ | ❌ |
| Takistused | ❌ | ⚠️ | ❌ | — |
| Vanus | ⚠️ 2019–2025 | ✅ kuni 2024 | ✅ 2026 | — |
| Litsents (äriline, salvestamine) | ✅ | ✅ | ⚠️ 30 päeva | — |
| Hind / 1000 | 0 € | 0 € | 0–10 $ | kokkuleppel |
| Latentsus | ✅ (oma andmebaas) | ⚠️ eeltöötlus | ✅ | — |

**Soovitus prototüübiks (BE-0.3):**
1. **A. LOD2** põhikandidaadina: ainus allikas, mis annab kogu Eestis tahud 3D-polügoonidena, tasuta ja ärilise kasutuse õigusega.
2. **C. Google Solar** teise kandidaadina, et võrrelda kaldeid ja asimuute ning tuvastada olemasolevaid paneele. Vajab API võtit.
3. **B. LiDAR** varuks: kui LOD2 täpsus BE-0.3-s ei vasta eesmärkidele või hoone on uuem kui mudel.

Lõplik otsus (esmane allikas, varuallikas, käsitsi tee) ja tagajärjed kirjutatakse BE-0.4-s.

**Kasutaja otsus 21.11.2026:** MVP kasutab ainult tasuta Maa- ja Ruumiameti andmeid. Google Solar API-t (vajab Google Cloudi arveldusega kontot) ei kasutata. Seepärast on BE-0.3 kaks kandidaati **A. LOD2** ja **B. LiDAR**.

## Prototüüp (BE-0.3)

Skript [`spikes/roof-data/lidar_roof.py`](../../spikes/roof-data/lidar_roof.py) lõikab ALS-i punktipilvest välja LOD2 katuse ulatuses olevad punktid, leiab neist katusetasandid (korduv RANSAC, tasandist kaugus < 0,10 m) ja võrdleb neid LOD2 mudeli tahkudega. Toorandmed on kaustas [`apps/api/test-data/raw/`](../../apps/api/test-data/raw/): LOD2 kõigi 15 testaadressi kohta, LiDAR 3 aadressi kohta. Täistulemused on kaustas [`spikes/roof-data/results/`](../../spikes/roof-data/results/).

| Testaadress | LiDAR-i lend | Punkte katusel / m² | Tahke LiDAR / LOD2 | Kalle LiDAR vs LOD2 | Asimuut | Pindala LiDAR vs LOD2 | Tasandi RMS |
|---|---|---|---|---|---|---|---|
| voru-70-tartu (kelp) | 2024 madallend | 19,0 | 4 / 4 | 29,1–29,4° vs 28,8–29,7° (≤ 0,6°) | ≤ 1° | 257 vs 267 m² (−4%) | 2,1–2,5 cm |
| sagadi-moisa (mansard) | 2022 tavalend | 2,6 | 8 / 7 | põhitahud 42,1° vs 41,9–42,2° (≤ 0,2°), väikesed tahud ≤ 2,8° | ≤ 7° | 944 vs 1049 m² (−10%) | 1,8–4,1 cm |
| peetri-urvaste (L) | 2024 tavalend | 2,5 | 4 / 5 | põhitahud 38,0/38,9° vs 38,2/38,7° (≤ 0,5°), väike tahk 2,6° | ≤ 1° | 230 vs 290 m² (−21%) | 2,5–3,9 cm |

**Järeldused:**

1. **Tahud on mõlemast allikast eraldatavad ja kalded on usutavad.** LOD2 ja sõltumatult LiDAR-ist leitud tasandite kalded klapivad suurtel tahkudel 0,6° piires, väikestel (< 30 m²) kuni 2,8°. See mahub eesmärgi ±3° sisse, aga see on kahe sama päritoluga andmestiku võrdlus, mitte käsimõõtmine.
2. **LOD2 annab tahu kontuuri, LiDAR mitte.** LiDAR-i tasandi pindala sõltub punktitihedusest. Tavalennu (~2,5 punkti/m²) korral jääb pindala 10–20% väiksemaks, eesmärk ±5% ei ole nii saavutatav. Servade (hari, räästas, neel) pikkuste jaoks on LOD2 polügoonid vajalikud.
3. **LiDAR on värskem kui LOD2.** Testruutudel on punktipilved 2022–2024, LOD2 mudelid on tehtud 2018–2020 andmetest. Peetri talul on LOD2-s 17° tahk (29 m²), mille kohal on 2024. aasta punktipilves lame pind: kas hoone on muutunud või on mudel vale. LiDAR sobib muutuste tuvastamiseks ja LOD2 kontrolliks.
4. **Linnades on madallennu andmed tihedad** (~19 punkti/m² katusel, ~300 MB/km²). Seal on võimalik leida ka väiksemaid detaile (katusekuplid, korstnad). Maal (~2,5 punkti/m²) see ei ole usaldusväärne.
5. **Töövoog on teostatav:** LOD2 omavalitsuse fail ja LAZ-ruut laaditakse alla sekunditega (1 km² tavalend 3 s, madallend 15 s), töötlus hoone kohta < 2 s.

## Avatud küsimused

1. ~~Google Solari katvus testaadressidel~~ — ei kontrollita, kasutaja otsustas MVP-s kasutada ainult tasuta andmeid (21.11.2026).
2. **LOD2 täpsus** käsimõõtmisega võrreldes: INT-4.1 (vaja Roofiti käsitsi mõõdetud katuseid).
3. ~~LiDAR-i punktitihedus~~ — mõõdetud: tavalend ~2,5–3,4 punkti/m², madallend linnas ~19 punkti/m² katusel.
4. **Peetri talu erinevus** LOD2 ja 2024. aasta LiDAR-i vahel: kontrollida ortofotolt või kohapeal, kumb on õige.
5. Kui mõni klient soovib hiljem Google Solar API-t, siis enne tootmiskasutust juriidiline ülevaade tuletiste ja salvestamise piirangute kohta (vt valik C).

## Otsus

_Kinnitatud 21.11.2026 (kasutaja, BE-0.4)._

### Esmane allikas: Maa- ja Ruumiameti LOD2 3D-hoonemudelid (`provider: "lod2-ee"`)

- Katuse tahud võetakse LOD2 mudeli katusepolügoonidest. Hoone leitakse **ehitisregistri koodi** (EHR) järgi, mille annab aadressiotsing.
- Andmestik **imporditakse meie andmebaasi** (omavalitsuste CityGML-failid). Me ei sõltu päringu ajal Maa- ja Ruumiameti teenusest, sest see ei garanteeri teenuse kättesaadavust (litsents, „Responsibility“). Import korratakse **kord kvartalis** **[vaikimisi]**, et saada aastased uuendused.
- Samast andmestikust tulevad ka **hoonete jalajäljed** hoone valimiseks (`GET /v1/buildings`, BE-3.3). Need on LOD2 mudeli põhjapinnad.
- **Aadressiotsing** (BE-3.1): Maa- ja Ruumiameti In-ADS gazetteer (`inaadress.maaamet.ee`). See on tasuta, tagastab hoone aadressi korral EHR-koodi ja toetab pöördotsingut.
- **Toodangu hinnang** jääb plaani järgi: PVGIS (tasuta), varuks tabel (`simple`).

### Varuallikas: Maa- ja Ruumiameti ALS-i punktipilv (LiDAR), **pärast MVP-d**

> **Muudetud ADR 0003-ga (21.11.2026):** lidar tuleb MVP-sse LOD2 kontrolliks ja laiendamiseks (BE-0.5, BE-5.10, BE-9.2–9.3). Uusehitiste katus ainult lidarist jääb pärast MVP-d.

- MVP-s (M2b) ei kasutata. Hiljem kaks rakendust: (1) LOD2 kontroll värskema punktipilve vastu (muutunud hooned, nagu Peetri talu), (2) katus hoonetele, mida LOD2-s veel pole (uusehitised), kvaliteediga `medium`.
- Põhjus: 1 km² ruut on 25–330 MB, nii et päringu ajal allalaadimine on aeglane. Pindala on hõredas punktipilves 10–20% vale (BE-0.3). Tasandite leidmine on eraldi algoritm, mis vajab testimist.

### Käsitsi tee

Kui automaatne mõõtmine ei õnnestu, läheb päring olekusse `needs_manual_review` (olemasolev olekumasin). Roofiti töötaja mõõdab katuse ortofoto järgi, droonilt või kohapeal ja sisestab tulemuse admin-vaates. Juhtumid:

| Juhtum | Viga / hoiatus |
|---|---|
| hoonet pole LOD2-s (uus hoone, EHR-kood puudub) | `NO_ROOF_DATA` |
| LOD2 geomeetria on vigane ja seda ei saa parandada | `GEOMETRY_INVALID` |
| klient ei valinud hoonet | `CUSTOMER_SKIPPED_BUILDING` |
| mõõdetud, aga kvaliteet `low` | olek `measured` + `LOW_QUALITY_SOURCE`, admin kontrollib |

### Mida ei kasutata

- **Google Solar API**: tasuline, ei anna tahkude kontuure ega servi, salvestamine on piiratud 30 päevaga (valik C). Kasutaja otsus 21.11.2026.
- **Kommertsteenused**: ei kata Eestit või ei anna tahke (valik D).

## Tagajärjed

### BE-5.6 adapter `packages/roof-geometry/src/adapters/lod2-ee.ts`

Sisend on ühe hoone LOD2 geomeetria (CityGML `bldg:Building` või sellest imporditud JSON), väljund `RoofModel`. Testandmed: `apps/api/test-data/raw/maaamet-lod2/*.gml` (15 hoonet, `voru-70-tartu`, `peetri-urvaste` ja `sagadi-moisa` on 3 kohustuslikku).

Adapter peab:
1. **Vahetama teljed:** `posList` on põhi, ida, kõrgus → `Vec3 { x: ida, y: põhi, z }`.
2. **Eraldama pinnad normaali järgi**, sest tüüpe pole: kalle > 80° = sein, madalaim horisontaalne pind = põhi (jalajälg), ülejäänud = katus.
3. **Teisendama kõrgused:** `groundZ` = põhjapinna kõrgus (EH2000). `RoofModel` z = kõrgus maapinnast = z − `groundZ`.
4. **Liitma samatasandilised naaberpolügoonid üheks tahuks.** LOD2 jagab tahu sageli mitmeks polügooniks (`koidula-12a`: 19 polügooni → 4 suunda, `sopruse-pst-200`: 33 → 2). Ilma liitmiseta tekiksid tahu sisse vale-servad.
5. **Orienteerima** tahud ülaltvaates vastupäeva ja eemaldama dubleeritud tipud.
6. Vigase geomeetria parandama (`GEOMETRY_REPAIRED`) või andma vea `GEOMETRY_INVALID`, mitte crash'ima.
7. Täitma `source`: `provider: "lod2-ee"`, `capturedAt` = atribuudi `als_aasta` aasta kujul `YYYY-01-01` **[oletus: allikas annab ainult aasta]**, `quality` §4 järgi (allpool).
8. `obstacles: []`, sest LOD2 takistusi ei anna.

### Oodatavad hoiatused

| Hoiatus | Millal LOD2 puhul | Sagedus |
|---|---|---|
| `OBSTACLES_UNKNOWN` | alati (LOD2-s pole korstnaid ega katuseaknaid) | igal mõõtmisel |
| `FLAT_ROOF` | lame- ja madala kaldega katused | kortermajad, ärihooned, ridaelamud |
| `SMALL_FACET` | väikesed müra-polügoonid keerulistel katustel | sage suurtel katustel (`mustakivi-tee-13`) |
| `STEEP_FACET` | vanalinna ja mansardi alumised osad (> 60°) | harv |
| `GEOMETRY_REPAIRED` | iselõikuvad või dubleeritud tippudega polügoonid | teadmata, mõõta BE-5.6-s |
| `EAVE_HEIGHT_ESTIMATED` | ei teki: räästa kõrgus tuleb geomeetriast | — |

**Kvaliteet (`source.quality`):** roof-measurements.md §4 järgi on andmed, mis on **vanemad kui 5 aastat**, `medium`. Enamik LOD2 mudeleid on tehtud 2019–2020 skaneeringutest, seega on 2026. aastal **enamik mõõtmisi `medium`**. `high` saavad hooned, mis on 2022+ skaneeringu järgi uuendatud. See on õige käitumine. Kui see tundub Roofitile liiga range, muudetakse §4 reeglit (Lead), mitte adapterit.

### BE-3 (aadressid ja hooned)

- BE-3.1 `GEOCODER=inads`: `GET https://inaadress.maaamet.ee/inaadress/gazetteer?address=<q>&results=<n>`, ajalõpp 3 s. Vastusest `viitepunkt_b`/`viitepunkt_l` (WGS84), `pikkaadress`, `ads_oid` ja hoone aadressi korral `tunnus` (EHR-kood).
- BE-3.3 `BuildingProvider`: ruumipäring imporditud LOD2 jalajälgedest (lähimad hooned raadiuses), igal hoonel EHR-kood.
- BE-API vajab importi: käsk (nt `pnpm --filter @roofit/api data:import-lod2`), mis laadib omavalitsuste CityGML-failid lehelt `geoportaal.maaruum.ee`, parsib need voona ja salvestab hoone kaupa (EHR-kood, ADS-i ID, jalajälg, katusepolügoonid, `als_aasta`, `lod2_muutmisaeg`). Maht: kogu Eesti 321 MB zip, lahtipakituna ~6 GB XML (testitud omavalitsustes 17–20 korda zip-ist suurem), andmebaasis hinnanguliselt 2–4 GB **[mõõtmata]**. Kui see on piloodi jaoks liiga palju, impordi esialgu ainult piloodi omavalitsused.

### Litsentsikohustus

Igal pool, kus mõõtmist näidatakse või edasi antakse (admin-vaade, pakkumine, kliendi kokkuvõte), peab olema viide: **„Ehitiste 3D-mudelid: Maa- ja Ruumiamet, <andmete aasta>“** ja viide litsentsile `https://geoportaal.maaruum.ee/opendata-licence`. See on ülesanne FE-le (admin-vaade, `source`) ja pakkumise mallile.

### Kulu

| | Kulu |
|---|---|
| Andmed (LOD2, In-ADS, LiDAR, PVGIS) | 0 € |
| Andmebaas | lisaks hinnanguliselt 2–4 GB |
| Import | kord kvartalis, alla 1 tunni **[hinnang]** |
| Väljuv võrk tootmises | `inaadress.maaamet.ee`, `geoportaal.maaruum.ee`, PVGIS |

### Riskid

- LOD2 täpsus on dokumenteerimata ja mudelid on automaatsed. Mõõta INT-4-s käsimõõtmisega. Kui pindala viga on üle ±5%, kaaluda LiDAR-iga täpsustamist.
- Hooned, mis on ehitatud või ümber ehitatud pärast viimast skaneerimist, puuduvad või on vananenud. Leevendus: `medium` kvaliteet, käsitsi tee, hiljem LiDAR-i kontroll.
- Maa- ja Ruumiamet võib andmestiku vormingut muuta („arenduses“). Leevendus: import on eraldi samm, adapteri testid on salvestatud toorandmetega.

## Allikad

- Maa- ja Ruumiamet, 3D-andmed: https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/3d-data-p836.html
- 3D-andmete allalaadimine: https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html
- Kõrgusandmed (ALS, DSM, nDSM): https://geoportaal.maaruum.ee/eng/spatial-data/elevation-data-p308.html ja https://geoportaal.maaruum.ee/eng/spatial-data/elevation-data/download-elevation-data-p664.html
- Avaandmete litsents: https://geoportaal.maaruum.ee/opendata-licence (PDF: https://geoportaal.maaruum.ee/docs/Avaandmed/ETAK_open_data_licence.pdf)
- Google Solar API katvus: https://developers.google.com/maps/documentation/solar/coverage
- Google Solar API väljalaskemärkmed (Eesti 08.05.2026): https://developers.google.com/maps/documentation/solar/release-notes
- Google Solar API `findClosest`: https://developers.google.com/maps/documentation/solar/reference/rest/v1/buildingInsights/findClosest
- Google Maps Platformi hinnakiri: https://developers.google.com/maps/billing-and-pricing/pricing
- Solar API poliitikad: https://developers.google.com/maps/documentation/solar/policies
- Solar API EEA muudatused: https://developers.google.com/maps/comms/eea/solar
- Google Maps Platformi EEA teenusepõhised tingimused (§21 Solar API): https://cloud.google.com/terms/maps-platform/eea/maps-service-terms
- Nearmap katvus: https://nearmap.com/coverage
- EagleView: https://www.eagleview.com/products/eagleview-assess/
- Vexcel Eestis: https://vexceldata.com/vexcel-data-program-to-add-6-new-countries-to-its-aerial-collection/
- Cyclomedia katvus: https://www.cyclomedia.com/en/global-coverage-map
- Render-a: https://www.producthunt.com/products/render-a
