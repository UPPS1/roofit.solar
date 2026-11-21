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
