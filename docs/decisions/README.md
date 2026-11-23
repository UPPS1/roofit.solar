# Arhitektuuriotsused (ADR)

Siia kaust kirjutatakse otsused, mis muudavad [mvp-plan.md](../mvp-plan.md) põhiotsuseid või mida on hiljem raske tagasi pöörata (andmeallikas, majutus, raamistik, andmemudel).

- Fail: `NNNN-lühike-nimi.md`, järjekorranumber neljakohaline (`0001`, `0002`, …).
- Olekud: `proposed` → `accepted` (inimene kinnitab) · `rejected` · `superseded by NNNN`.
- Otsust ei kustutata. Kui see muutub, kirjuta uus ADR ja märgi vana `superseded by NNNN`.
- Uue ADR-i kirjutab see agent, kelle vaheetapp otsust vajab (vt [AGENTS.md](../../AGENTS.md) failiomand). Kinnitab inimene.

| ADR | Pealkiri | Olek |
|---|---|---|
| [0001](0001-roof-data-source.md) | Katuse 3D-andmete allikas | accepted |
| 0002 | Majutus (INT-5.1) | — |
| [0003](0003-ai-roof-refiner.md) | AI-agent katusemudeli täpsustamiseks (Claude Managed Agents) | proposed |
| [0004](0004-oblique-aerial-photos.md) | Kaldaerofotod fassaadi jaoks (Fotoladu) | proposed |

## Mall

```markdown
# ADR NNNN — <pealkiri>

- **Staatus:** proposed
- **Kuupäev:** YYYY-MM-DD
- **Seotud vaheetapp:** <ID>

## Kontekst

Mis probleem, mis piirangud, miks praegu otsustada.

## Kriteeriumid

Mille järgi valikuid hinnatakse (nt katvus, täpsus, hind, litsents, keerukus).

## Valikud

### A. <valik>
Plussid, miinused, kriteeriumide hinnang.

### B. <valik>
…

## Otsus

Mis valiti ja miks. Varuvariant, kui on.

## Tagajärjed

Mida see tähendab koodile, lepingule, kulule ja riskidele. Millised vaheetapid muutuvad.
```
