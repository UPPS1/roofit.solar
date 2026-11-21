# Toorandmed (BE-0.3)

Andmeallikate toorandmed testaadresside kohta. Failinimi on `<provider>/<addressId>.*`, kus `addressId` on `../addresses.json` kirje `id`. Neid kasutavad andmeallika adapter (BE-5.6) ja selle testid.

| Kaust | Sisu | Kirjeid |
|---|---|---|
| `maaamet-lod2/` | Maa- ja Ruumiameti LOD2 3D-hoonemudel: üks `bldg:Building` CityGML 2.0 element hoone kohta, välja võetud omavalitsuse failist (`spikes/roof-data/lod2_coverage.py --extract`) | 15 (kõik testaadressid) |
| `maaamet-lidar/` | Maa- ja Ruumiameti ALS-i punktipilv (LAZ 1.4), välja lõigatud hoone ümbert (LOD2 katuse ulatus + 2 m; Pilliroo: põhjajoon + 3 m) | 4: `voru-70-tartu` (2024 madallend), `peetri-urvaste` (2024), `sagadi-moisa` (2022), `pilliroo-11` (2024 madallend, BE-0.5) |

### `maaamet-lidar/pilliroo-11.laz` (BE-0.5)

| Väli | Väärtus |
|---|---|
| Hoone | Pilliroo tn 11, Tammiste küla, Tori vald. Seda pole failis `addresses.json`; nimi vastab mõõtmise fixture'ile `packages/contracts/fixtures/measurements/pilliroo-11.json` |
| Allikas | kaardileht 469533, fail `469533_2024_madal.laz` (181,1 MB), skaneeritud 12.06.2024 madallennul |
| Väljalõige | põhjajoone ümbritsev ristkülik + 3 m: E 533472,82–533501,92, N 6469565,43–6469590,79 (EPSG:3301, EH2000) |
| Punkte | 10 477 (klass 1: 766, 2: 4058, 5: 2469, 6: 3184); 116 KB |
| Vorming | LAS 1.4, punktivorming 8 (RGB + NIR), 8 lisabaiti (Amplitude, Pulse width, Reflectance, Deviation), kirje 46 baiti |
| Tehtud | `laspy` + `lazrs` (Python), päis ja VLR-id muutmata. Analüüs: `spikes/roof-data/lidar_evidence.py` |

Katusel on ~10,5 punkti/m². Maja puudub 2017., 2021. ja 2022. aasta punktipilvedes ning 2023. aastal on näha ainult vundament, seega on 2024 ainus sobiv aasta.

## Andmete eripärad

- LOD2: pinnad on tüüpimata `lod2MultiSurface`. `posList`-i järjekord on **põhi, ida, kõrgus** (EPSG:3301). Kõrgus on EH2000 süsteemis (absoluutne, mitte maapinnast).
- LAZ: koordinaadid on tavalises järjekorras **ida, põhi, kõrgus** (EPSG:3301, EH2000). Klassid: 2 maapind, 5 taimestik, 6 hoone, 7 ja 18 müra (ruudul ka 9 vesi). Punktidel on RGB. Klass 6 ei ole alati piiratud mudeli põhjajoonega: Pillirool on ka põhjajoonest väljas olevad katusepunktid klassis 6, BE-0.3 hoonetel on räästa punktid suures osas klassis 1 (vt `spikes/roof-data/README.md`, BE-0.5).
- XML-i nimeruumide prefiksid on `ns0`…`ns4` (Pythoni ElementTree väljund), sisu on muutmata.

## Litsents ja viide

Andmed: **Ehitiste 3D-mudelid ja kõrgusandmed: Maa- ja Ruumiamet, laaditud 21.11.2026.**
LOD2 failid on kuupäevaga 14.11.2026, punktipilvede skaneerimisaastad on failinimedes ja ülal. `pilliroo-11.laz`: **Ehitiste 3D-mudelid ja kõrgusandmed: Maa- ja Ruumiamet, laaditud 21.11.2026** (ALS 2024 madallend, skaneeritud 12.06.2024, kaardileht 469533).

Maa- ja Ruumiameti avaandmete litsents: https://geoportaal.maaruum.ee/opendata-licence
Litsents lubab ärilist kasutust, tuletisi ja edasilevitamist tingimusel, et allikale ja andmete kuupäevale viidatakse ning see viide on andmetega kaasas.
