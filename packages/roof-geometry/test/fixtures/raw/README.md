# Toorandmed (BE-0.3)

Andmeallikate toorandmed testaadresside kohta. Failinimi on `<provider>/<addressId>.*`, kus `addressId` on `../addresses.json` kirje `id`. Neid kasutavad andmeallika adapter (BE-5.6) ja selle testid.

| Kaust            | Sisu                                                                                                                                                                          | Kirjeid                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `maaamet-lod2/`  | Maa- ja Ruumiameti LOD2 3D-hoonemudel: üks `bldg:Building` CityGML 2.0 element hoone kohta, välja võetud omavalitsuse failist (`spikes/roof-data/lod2_coverage.py --extract`) | 15 (kõik testaadressid)                                                             |
| `maaamet-lidar/` | Maa- ja Ruumiameti ALS-i punktipilv (LAZ 1.4), välja lõigatud hoone ümbert (LOD2 katuse ulatus + 2 m)                                                                         | 3: `voru-70-tartu` (2024 madallend), `peetri-urvaste` (2024), `sagadi-moisa` (2022) |

## Andmete eripärad

- LOD2: pinnad on tüüpimata `lod2MultiSurface`. `posList`-i järjekord on **põhi, ida, kõrgus** (EPSG:3301). Kõrgus on EH2000 süsteemis (absoluutne, mitte maapinnast).
- LAZ: koordinaadid on tavalises järjekorras **ida, põhi, kõrgus** (EPSG:3301, EH2000). Klassid: 2 maapind, 5 taimestik, 6 hoone (ETAK-i hoone sees), 7 ja 18 müra. Punktidel on RGB.
- XML-i nimeruumide prefiksid on `ns0`…`ns4` (Pythoni ElementTree väljund), sisu on muutmata.

## Litsents ja viide

Andmed: **Ehitiste 3D-mudelid ja kõrgusandmed: Maa- ja Ruumiamet, laaditud 21.11.2026.**
LOD2 failid on kuupäevaga 14.11.2026, punktipilvede skaneerimisaastad on failinimedes ja ülal.

Maa- ja Ruumiameti avaandmete litsents: https://geoportaal.maaruum.ee/opendata-licence
Litsents lubab ärilist kasutust, tuletisi ja edasilevitamist tingimusel, et allikale ja andmete kuupäevale viidatakse ning see viide on andmetega kaasas.
