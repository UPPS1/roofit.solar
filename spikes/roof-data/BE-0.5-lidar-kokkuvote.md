# BE-0.5 lidari uuring: kokkuvõte lihtsas keeles

Kuupäev: 2026-11-21 · Roll: BE-uurija · Tehnilised üksikasjad: `apps/api/test-data/raw/README.md` jaotis „Lidar (BE-0.5)“, tulemused [ADR 0003](../../docs/decisions/0003-roof-completion.md) jaotises „Pilliroo tn 11 lahknevus“.

## Mis BE-0.5 on

**Uuring**, mitte funktsioon: kas ja kuidas saame katuse kontrollimiseks kasutada Maa- ja Ruumiameti lidarit (lennukilt laseriga skaneeritud punktipilv). Katust see ei muuda ega paranda, selleks on BE-5.10, BE-9.2 ja BE-9.3.

## Miks seda vaja oli

LOD2 mudel lõikab katuse hoone põhjajoone (seinte joone) järgi. Seetõttu puudub räästas ja Pilliroo tn 11 majal ka 6,9 m² katust sisselõike kohal. Lidar näitab, mis on päriselt olemas, ja sellega saab mudelit kontrollida.

## Mida tegime

1. **Andmed kätte:** Pilliroo ruut on 469533, geoportaali nimekirjas 19 faili (2008–2024). Allalaadimine on avalik.
2. **Lugemine:** Node'i teek `laz-perf` loeb Maa-ameti LAZ-failid, eeltöötlust pole vaja (terve ruut 3–15 s).
3. **Väljalõige:** Pilliroo maja ümbrus (~10 000 punkti, 116 KB) on testandmetes: `maaamet-lidar/pilliroo-11.laz` (2024 madal) ja `pilliroo-11-2021-tava.laz`.
4. **Analüüs:** skriptid `lidar_crop_pilliroo.py`, `lidar_pilliroo_analysis.py`, `laz-perf/decode-check.mjs` selles kaustas.

## Mis välja tuli (Pilliroo)

- **Puuduv katuseosa sisselõike kohal on lidari järgi päriselt olemas:** punkte on seal sama tihedalt kui ülejäänud tahul (10,9 vs 10,7 p/m²). Lidarist saab sisselõiget automaatselt tuvastada.
- **LOD2 kõrgused klapivad lidariga** (±0,01 m, kõik 20 tippu). Loodepoolne räästas on päriselt 0,55 m madalam, LOD2 ei eksi seal.
- **Räästa üleulatust lidar ei kinnitanud:** fotodelt ~0,5 m, lidar 0–0,6 m. Üks hoone on üldistuseks liiga vähe.
- **Klassid:** katuse punktid ei ole alati klassis 6 (hoone). 2021 tavalennul on need klassis 1 (klassifitseerimata). Hilisem kood ei tohi ainult klassile 6 toetuda.

## Mis jäi tegemata

- Ainult Pilliroo analüüsitud (Võru, Sagadi, Peetri mitte); xy-nihet ei mõõdetud.
- Mudeli parandamist ega lidari ühendamist programmi ei tehtud.

## Kuidas sellist viga edaspidi vältida (soovitatud sammud)

1. Merge'i tee: main → `frontend` ja lepingu ümbernummerdamine (CC-6), seejärel BE-5.9 (`applyCorrections`) ja FE-10.1 (parandusrežiim). Pärast seda saab töötaja sisselõike käsitsi täita.
2. **BE-5.10** lidari tõendid ja ettepanekud; kasuta klasse 1 ja 6 koos tasandi kõrguse kontrolliga.
3. **BE-9.2, BE-9.3, CC-7:** lidar mõõtmisse; `LIDAR=auto` korral rakendatakse `confidence: high` ettepanekud, kliendile ei näidata kahte erinevat pindala.
4. Hoiatus või `needs_manual_review`, kui LOD2 tahk lõpeb põhjajoonel ja seina kõrgus katuse all on suur (vajab lepingu ettepanekut Leadile).
5. **INT-7.2:** Pilliroo võrdlus AutoCAD-i 193 m²-ga; vaja joonise mõõte (kalle, harja pikkus, räästad, kas 193 on kaldpind).
6. Regressioonitest Pilliroo sisselõike leidmiseks (parandatud pindala 195,5 m²).
7. Enne `LIDAR=auto` sisselülitamist testi räästa hinnangut mitme hoone peal.
8. Lepingu muutuse PR-is uuenda samas PR-is `apps/api` testide operatsioonide arvud või loe need `openapi.yaml`-ist; ära pushi `frontend`-i punase CI-ga.
