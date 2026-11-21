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
