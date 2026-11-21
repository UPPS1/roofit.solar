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
