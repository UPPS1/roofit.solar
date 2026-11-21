# Lepingumuudatuste ettepanekud

Protsess: [AGENTS.md → Lepingu muutmise protsess](../../AGENTS.md#lepingu-muutmise-protsess). Ettepaneku võib kirjutada iga agent, rakendab ainult Lead.

**Olekud:** `ettepanek` · `nõusolek ootel` (murdev muudatus, ootab teist rada) · `rakendatud vX.Y.Z` · `tagasi lükatud` (põhjusega)

## Mall

```
### CC-<n>: <lühike pealkiri>
- Esitaja: <roll> · <kuupäev> · seotud vaheetapp: <ID>
- Tüüp: lisav | murdev
- Muudatus: <skeem/endpoint, mis täpselt muutub>
- Põhjus: <miks praegusest ei piisa>
- Mõju: FE … / BE … / fixture'id …
- Nõusolek (ainult murdev): FE ☐  BE ☐
- Olek: ettepanek
```

## Ettepanekud

### CC-1: tahu tippude kõrgused 3D-vaate jaoks
- Esitaja: Lead (FE-meeskond) · 2026-11-21 · seotud vaheetapp: 0.3, FE-6 (3D-vahekaart)
- Tüüp: lisav
- Muudatus: `Facet.vertexHeightsM` (valikuline `number[]`): iga `polygon.coordinates[0]` tipu kõrgus maapinnast meetrites, sama järjekord ja pikkus kui välimisel rõngal.
- Põhjus: `Position` on ainult `[lon, lat]`, seega lepingust ei saa katust 3D-s joonistada. Häkatoni demo vajab admin-detailis 3D-vaadet (inimese otsus 2026-11-21). EHR-i LOD2 (Maa- ja Ruumiamet, 3D-kaksiku API) annab tahkude tippude kõrgused otse, näide: `docs/prototypes/pilliroo-3d/`.
- Mõju: FE: 3D-vahekaart kasutab välja, kui see on olemas, muidu tuletab kuju `pitchDeg` + `building.eaveHeightM` põhjal. BE: täidab välja, kui andmeallikas annab kõrgused (LOD2 annab); väli on valikuline, seega olemasolev kood ei murdu. Fixture'id (0.4): sünteetilistel katustel ja Pilliroo tn 11 näidisel on väli täidetud.
- Olek: rakendatud v0.2.0

## Versiooniajalugu

| Versioon | Kuupäev | Muudatused |
|---|---|---|
| 0.1.0 | 2026-11-21 | Esimene mustand (MVP plaan) |
| 0.2.0 | 2026-11-21 | CC-1: `Facet.vertexHeightsM` (valikuline) 3D-vaate jaoks |
