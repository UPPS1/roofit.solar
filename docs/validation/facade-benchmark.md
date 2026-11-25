# Fassaadi võrdlusalus: kui täpne on 3D mudel fotodelt

> Seis 24.11.2026. Käsk: `pnpm --filter @roofit/api facade:score <tõde.json> <lugemine.json> [--regularize] [--ground-from <fassaad.json>]`.

Klient ei saa lehel jooniseid lisada. Seepärast tehakse mudel fotodest, LOD2-st, laserandmetest ja kaldaerofotodest. Sellel lehel on majad, mille kohta on olemas fassaadijoonised: need on **tõde**, millega fotolugemist võrreldakse. Iga lugeja muudatus (AI viip, sirgestus, reeglid) mõõdetakse nende vastu.

## Majad

| Maja | Tõde | Lugemine | Allikas |
|---|---|---|---|
| Loode tn 3, Karksi-Nuia (`ehr-117007137`) | `tools/fixtures/data/loode-3-karksi-drawings.json` | `tools/fixtures/data/loode-3-karksi-photos.json` | 4 fassaadijoonist (±0,000 = 95,750); 9 kliendi fotot pildistamisjuhendi järgi, kaldaerofotod |

Seinad on mõlemas failis samad LOD2 seinad (id-d `exteriorWalls`-ist), avad seina murdosadena; mõõdik arvutab need meetriteks.

## Mõõdik

- **recall:** mitu joonise ava leiti, **precision:** mitu loetud ava on päris.
- **Vead meetrites** sobitatud avade kohta: keskpunkt seina pikkuses, laius, alaserv ja ülaserv mudeli nullist.
- Avad sobitatakse seinal keskpunkti järgi (kuni 1,5 m). Vale liik (aken ↔ uks) läheb arvesse, aga lugeja eksib.

## Tulemus: Loode tn 3

| Lugemine | recall | precision | keskpunkt | laius | alaserv | ülaserv |
|---|---|---|---|---|---|---|
| fotod, nagu loetud | 0,84 | 0,96 | 0,39 m | 0,21 m | 1,60 m | 1,58 m |
| + korrastamine (`--regularize`) | 0,84 | 0,96 | 0,39 m | 0,21 m | 1,59 m | 1,61 m |
| + maapind seinte kaupa (`--ground-from`) | 0,84 | 0,96 | 0,39 m | 0,21 m | 0,65 m | 0,92 m |
| + maapind + korrastamine | 0,84 | 0,96 | 0,39 m | 0,21 m | **0,57 m** | **0,96 m** |
| **täisautomaatne:** fotod + laseri maapind + korrastamine | 0,84 | 0,96 | 0,39 m | 0,21 m | **0,65 m** | **1,02 m** |

Maapinna ridades on kaks allikat: joonistelt (`--ground-from` tõe-fail) ja laserandmetelt (`withGround`, ALS 2020 madal, kaart `440591_2020_madal.laz`, 7948 maapinna punkti hoone ümber, ilma jooniseta).

Laseri maapind seinte kaupa võrreldes joonistega (m mudeli nullist):

| Sein | Joonised | Laser |
|---|---|---|
| N-1 (põhi) | 2,2 | 2,04 |
| N-6 (lame osa, põhi) | 2,4 | 2,25 |
| E-3 (lame osa, ida) | 2,0 | 1,75 |
| S-2 (lõuna) | 1,4 | 0,99 |
| S-9 (garaaž) | 0,0 | 0,22 |
| S-13 (sisenurk) | 1,4 | 1,16 |
| W-7 / W-5 (lääs) | 2,1 / 1,5 | 1,47 / 1,05 |

Välisseintel on keskmine erinevus ~0,3 m. Joonistelt hindasin kalle seina keskmiseks, laser mõõdab seina eest 0,6–4,5 m kauguselt.

Mida see näitab:

- **Kohad ja laiused on fotodelt head** (alla 0,4 m). Puudu jäid avad, mida fotol polnud või mis olid väikesed: idaviilu katuseterrassi uks ja pööninguaken, sisenurga aken ja üks põhjakülje uks.
- **Kõrguse viga on süsteemne, mitte juhuslik.** Fotol mõõdetakse seina nähtavast maapinnast, mudel aga hoone madalaimast punktist (siin keldrigaraaž, 2,4 m allpool põhjakülje maapinda). Kaldus krundil tuleb seega teada maapinda iga seina juures. Kui see on teada, väheneb alaserva viga 1,6 m-lt 0,6 m-le.
- Korrastamine (ühe korruse ülaservad ühel joonel) muudab üksikute avade kõrgust vähe, aga teeb fassaadi korrapäraseks, nagu see päriselt on.
- See on üks maja. Lävendid (`LINE_TOLERANCE_M` 0,35 m, maapinna riba 0,6–4,5 m) on valitud üldiste ehitusreeglite järgi, mitte selle maja peale sobitatud.

## Süsteemid, mis mudeli täpsemaks teevad (ilma jooniseteta)

1. **Maapind laserandmetest (CC-15).** `spikes/roof-data/lidar_roof.py --ground` võtab hoone ümbert maapinna punktid (ALS klass 2). `apps/api/src/facade/ground.ts` arvutab iga seina välisküljelt 0,6–4,5 m kauguselt nende mediaani, see annab `groundM` väärtuse. Seejärel surutakse fotolt loetud avad seina nähtavale osale (`liftWall`). 3D-vaade joonistab maapinna nende kõrguste järgi kaldu. Töötab, kui hoone laserkaart on kettal (`pnpm --filter @roofit/api data:fetch-laz <buildingId>`).
2. **Fassaadi korrastamine.** `apps/api/src/facade/regularize.ts` paneb kogu maja avade ülaservad ja akende alaservad joontele (sama korrus = sama kõrgus). Joonistel on Loode tn 3 kõik esimese korruse ülaservad +2,100 ja pööningu omad +4,900.
3. **Seina oma värv (CC-13)** ja **mitu katusealust seinal** joonistavad välja ka mitmest mahust majad.
4. **Kaldaerofoto maja otsing (CC-14).** Kui Fotoladu nurgad on kaugel, otsitakse maja sama foto laiemalt väljalõikelt üles.
5. **See võrdlusalus.** Uus maja, mille kohta on joonised (nt arendaja või ehitaja käest), lisatakse siia ühe tõe-failiga. Iga lugeja muudatuse järel käivita `facade:score`.

6. **Räästad (CC-16, roof-measurements.md §3.7).** LOD2 katuse kontuur on katuse välisserv, seinad on räästa võrra sees. Iga `eave`/`rake` serv saab `overhangM`: fotodelt (katuse otsad seina nurkade taga, `roofLeft`/`roofRight`), ehitisregistri ehitisaluse pinna ja kontuuri vahest (`BUILDING_REGISTER=ehr`) või tüüpilise väärtuse (0,5 / 0,3 m). 3D-vaated nihutavad seinad sisse, katus jääb paigale.

### Räästad: allikad Loode tn 3 joonise vastu

Joonisel on viilu poolt vaadates katus 11,43 m ja sein 8,94 m (LOD2 kontuur 11,14 m), seega pikiküljel räästas ~1,1 m. Pikiküljel on sein 11,40 m (LOD2 kontuur 12,63 m), seega otsaräästas 0,615 m.

| Allikas | Räästas pikiküljel | Otsaserv | Viilusein (11,14 m kontuur) |
|---|---|---|---|
| Joonis (tõde) | 1,1 m | 0,615 m | 8,94 m |
| Ehitisregister (186 m² vs 197,6 m²) | 0,29 m | 0,17 m | 10,56 m |
| Tüüpiline [vaikimisi] | 0,5 m | 0,3 m | 10,14 m |
| Fotode üldhinnang (`eaveOverhangM`) | 0,6 m | 0,36 m | 9,94 m |
| Fotod, katuse otsad nurkade taga (märgitud käsitsi, sama arvutus) | ≥ 0,7–0,97 (põhi), ≥ 1,0–1,29 (lõuna) | 1,15–1,38 m (lääs) — **viga +0,5 m** | ≤ 9,4 m |

16 testmaja peale annab ehitisregister räästaks tavaliselt 0,2–0,5 m × ümbermõõt. Loode tn 3 räästas on erakordselt suur ja register jääb siin alla. Seepärast on fotodelt mõõdetud räästas esimene allikas.

Fotod (2026-11-25, AI asemel märgitud käsitsi, arvutus `rectifyWall` + `roofEndMetres`):

- **Foto viilu poole otse eest:** pikikülgede räästa otsad jäävad kaadrist välja (räästas on suurem kui pildistaja kaugusel kaadrisse mahub). Kaadri servas olev räästas annab alampiiri: põhjas vähemalt 0,7–0,97 m, lõunas vähemalt 1,0–1,29 m. See sobib joonisega.
- **Lõunakülg otse eest:** lääne otsaräästas tuli 1,15–1,38 m, joonisel on 0,615 m — **0,5 m liiga palju**. Tõenäoline põhjus: lõunaseina idanurk on garaaži taga peidus, fotol märgitud nurk (garaaži serv) teeb seina lühemaks ja räästad suuremaks. Õppetund: katuse otsa saab lugeda ainult seinalt, mille mõlemad nurgad on fotol päriselt näha.
- **Nurga alt (loodest):** kaugema nurga taga tuli 0,38 seina laiusest. Vale: räästa ots on seinast eespool ja nurga alt vaadates paistab see kaugemal. Sellised fotod jäetakse nüüd vahele (`isFrontal`: seina nurgad fotol ≤ 1,35 korda erineva kõrgusega).
- **Parand:** räästa ots on kaamerale lähemal kui sein, nii et see paistab pildi keskelt kaugemal. Kood tõmbab otsa tagasi teguriga (d − 0,5 m) / d. Kaamera kaugus d tuleb seina laiusest pikslites ja telefoni tavalisest objektiivist (26 mm). Ilma parandita oleks lääne otsaräästas 1,56 m.

Loode tn 3 fassaadil on pikiküljed 1,1 m ja lääneviil 0,615 m (joonised; fotod kinnitavad pikikülgi).

### Räästad: Pilliroo tn 11, Tammiste (ainult fotod)

Jooniseid pole. Aiapoolne (kagu) külg on fotol otse eest ja mõlemad katuse otsad on kaadris: otsaräästas edelas 0,83 m, kirdes 0,79 m (räästa ots 0,5 m kaamerale lähemal; 0,3–0,7 m korral 0,72–0,92 m). Kaks otsa ühelt fotolt tulevad 4 cm piires võrdsed — see on hea märk. Pikikülje räästa jaoks pole viilu fotot otse eest, see jääb tüüpiliseks 0,5 m. Ehitisregistrist räästast ei saa: ehitisalune pind (224 m²) on sama kui hoone kuju (224 m²), reegel jätab selle kõrvale.

Fassaadi lugemine API-s (`POST …/facade`) teeb nüüd järjest: AI lugemine → korrastamine → maapind laserandmetest (kui kaart on olemas) → salvestamine.

## Uue maja lisamine

1. Joonistelt tõe-fail: igal LOD2 seinal (`exteriorWalls`) avad koos koha, laiuse, alaserva ja ülaservaga. Kõrgus mudeli nullist = joonise kõrgus + (põranda kõrgus LOD2 maapinna kohal). LOD2 seinad on katuse välisservas, päris seinad on räästa võrra sees (Loode tn 3: pikiküljel 1,1 m, viilul 0,6 m); räästad pane tõe-faili `eaves` alla (`wallId`, `overhangM`).
2. Fotolugemine samade seinte kohta (AI: `POST /v1/admin/roof-requests/{id}/facade`).
3. `pnpm --filter @roofit/api facade:score tõde.json lugemine.json --regularize --ground-from tõde.json` ja tulemus siia tabelisse.
