# Testandmed (BE-0)

## `addresses.json` — testaadresside komplekt (BE-0.1)

15 Eesti hoonet eri katusetüüpidega. Komplekti kasutavad andmeallikate hindamine (BE-0.2), prototüüp (BE-0.3), `FixtureGeocoder` (BE-3.1) ja täpsuse võrdlus (INT-4.1).

### Kuidas kirjed valiti ja kontrolliti

1. Aadress geokodeeriti Maa- ja Ruumiameti In-ADS gazetteer'iga (`inaadress.maaamet.ee`). `lat`/`lng` on aadressi viitepunkt (WGS84). Kõik kirjed on hoone aadressid (`EHITISHOONE`).
2. Katusetüüp ja takistused määrati Maa- ja Ruumiameti ortofoto ja nDSM-i (LiDAR-i kõrgusmudel, 2020–2023) järgi WMS-teenusest `kaart.maaamet.ee/wms/fotokaart`.
3. Pilte saab uuesti vaadata skriptiga [`spikes/roof-data/inspect-address.mjs`](../../../spikes/roof-data/inspect-address.mjs).

**Inimene pole veel kirjeid üle vaadanud** (`verified.human = false`). Ehitusaasta (`era`) põhineb mõnel juhul pildi järgi tehtud hinnangul (märgitud `notes`-is).

### Väljad

| Väli | Kohustuslik | Tähendus |
|---|---|---|
| `id` | jah | stabiilne slug, kasutatakse failinimedes (`raw/<provider>/<id>.*`) |
| `label` | jah | inimloetav nimi |
| `lat`, `lng` | jah | WGS84, aadressi viitepunkt |
| `roofType` | jah | katuse põhikuju: `gable` (viil), `hip` (kelp), `l_shape` (L-kujuline), `mansard`, `flat` (lame), `mono_pitch` (pult), `complex` (mitmeosaline) |
| `roofTypeConfidence` | | `high` või `medium`: kui kindel on pildi järgi tehtud hinnang |
| `notes` | jah | miks see kirje komplektis on ja mida see testib |
| `setting` | | `urban` · `suburban` · `rural` |
| `era` | | `old` (enne 1991) · `new` (2000+) |
| `buildingUse` | | `detached` · `row_house` · `apartment` · `farm` · `commercial` · `public` |
| `obstacles` | | takistused sõnastiku järgi (`chimney`, `skylight`, `vent`, `dormer`) |
| `tags` | | muud tunnused: `existing_pv`, `tree_shading`, `heritage`, `very_large`, `rooftop_structures`, `outbuildings`, `tower`, `dense_neighbours` |
| `ads` | | In-ADS vaste: täisaadress, `adsOid`, `ehrCode` (ehitisregistri kood), `matchQuality` |
| `epsg3301` | | viitepunkt L-EST97 koordinaatides |
| `verified` | | kes ja millal kontrollis; `human: true`, kui inimene on kinnitanud |
| `manual` | | käsimõõtmise tulemus (INT-4.1), esialgu `null` |

`roofType`, `setting`, `era`, `buildingUse` ja `tags` on testandmete sisene liigitus, mitte API mõisted.

### Katvus

| Nõue (BE-0.1) | Kirjed |
|---|---|
| viil | `koidula-12a`, `raekoja-plats-1` |
| kelp | `voru-70-tartu`, `sihi-127`, `kreutzwaldi-31-voru`, `palmse-mois` |
| L-kujuline | `peetri-urvaste` |
| mansard | `sagadi-moisa`, `kakumae-tee-37` (murdviil) |
| lame | `sopruse-pst-200`, `mustakivi-tee-13`, `puisniidu-tee-4` |
| korstnaga | `voru-70-tartu`, `sagadi-moisa` |
| katuseakende / katusekuplitega | `kakumae-tee-50`, `peetri-urvaste`, `sagadi-moisa`, `palmse-mois` |
| ridaelamu | `puisniidu-tee-4` |
| uusehitis / vanaehitis | 5 / 10 |
| linn / maa | 12 (sh 1 eeslinn) / 3 |
| lisaks | olemasolevad paneelid, puude vari, väga suured katused, muinsuskaitse |

### Mida inimene peab tegema

- Vaata kirjed üle ja asenda need, mis ei sobi. Kõige väärtuslikumad on Roofiti varasemad objektid, mille katus on käsitsi mõõdetud: need saavad kohe `manual` välja.
- Paljud kirjed on avalikud hooned (muuseumid, mõisad), sest neid on lihtne tuvastada. Tüüpilisi eramuid võiks olla rohkem.
- Uue kirje jaoks: `node spikes/roof-data/inspect-address.mjs "<aadress>"`, vaata pilte, lisa kirje.
