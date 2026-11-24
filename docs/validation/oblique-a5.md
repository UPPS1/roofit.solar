# A5 — kaldaerofotode kontroll võrdlusmajadel (roadmap A)

> Seis 24.11.2026, haru `int/A5-oblique-validation`. Käsk: `pnpm --filter @roofit/api oblique:validate` (vt allpool).
> Ahel: A1 fotod seinte kaupa → A2 kaamera asend → A3 seinte nurgad väljalõikel ja fassaadilugeja → A4 admini parandus.

## Majad

Pilliroo tn 11 ei sobi: uusimad Fotoladu fotod (2024-05) on tehtud enne maja ehitamist, krundil on ehitusplats. Teksi tn 27 jaoks pole repos LOD2 faili. Seepärast kasutati testaadresside komplekti (BE-0.1) viit hoonet, millel on LOD2 CityGML (`apps/api/test-data/raw/maaamet-lod2/`):

| Maja | Miks |
|---|---|
| Kakumäe tee 37, Tallinn | lihtne viilkatus, avatud fassaadid, päikesepaneelid |
| Kakumäe tee 50, Tallinn | keeruline mitmeosaline katus, palju puid |
| Sihi 127, Tallinn | kelpkatus, männid ümber |
| Võru 70, Tartu | linnamaja, kelpkatus |
| Peetri, Urvaste | taluhoone, L-kujuline |

## Tulemus ilma AI-ta

| Maja | Fotosid Fotoladus | Seinu fotoga | Seina nurgad väljalõikel | Neist täpse asendiga | Väljalõiked (kaamera vaatab: asend) |
|---|---|---|---|---|---|
| kakumae-tee-37 | 160 | 4/4 | 4/4 | 2/4 | 90°: corners, 270°: edges, 360°: edges, 180°: corners |
| kakumae-tee-50 | 161 | 11/11 | 9/11 | 0/11 | 71°: corners, 140°: corners, 270°: corners, 360°: corners |
| sihi-127 | 248 | 4/4 | 4/4 | 0/4 | 180°: corners, 360°: corners, 270°: corners, 90°: corners |
| voru-70-tartu | 217 | 6/6 | 6/6 | 0/6 | 261°: corners, 181°: corners, 87°: corners, 341°: corners |
| peetri-urvaste | 150 | 11/11 | 2/11 | 0/11 | 271°: corners, 90°: edges, 182°: corners, 356°: corners |
| **Kokku** | | **36/36** | **25/36** | **2/36** | |

`corners` = asend Fotoladu nurkade järgi (3–8 m nihkes), `edges` = täpsustatud katuse servade järgi, `admin` = parandatud klõpsudega.

### Mida see näitab

- **Igal seinal on vähemalt üks kaldaerofoto (36/36).** See „Valmis kui“ punkt on täidetud.
- **Nurgad väljalõikel ei tähenda õigeid nurki.** Kontrollpiltidel langeb `corners` asendiga katus (ja seega seinad) sageli kõrvale: Võrus 3 väljalõikel 4-st tühjale hoovile, Kakumäe tee 50 puhul puude peale. Täpne on ainult `edges` (Kakumäe tee 37 kaks vaadet).
- Väikesed seinad (alla ~2 m) ja 2 500 m kõrguselt tehtud fotod (Peetri, ~8 cm/px) jäävad sageli alla 1 500 px² ega tule lugemisse.
- Seepärast tuleb **enne fassaadi lugemist asend admini vaates parandada** (vahekaart „Kaldaerofotod“ → „Paranda asendit“, 4–6 nurka). Siis on asend `admin` ja nurgad usaldatavad.

## AI loendus kui võrdlus (24.11.2026)

Kasutaja soov: käsitsi loenduse asemel loendab AI ise aknad ja uksed kliendi fotode ja kaldaerofotode pealt.

- `--count` teeb maja kohta eraldi Claude'i kutse (`apps/api/src/facade/count.ts`): seinte nimekiri ja kõik fotod, ilma geomeetriata — „mitu akent ja ust sa sellel seinal näed“. Seda võrreldakse fassaadilugeja tulemusega (`--read`), mis paigutab avad sirgestatud seinale.
- Kliendi fotod: `--photos <maja>=<kaust>`. Teksi tn 27 (näidismaja `ehr-120667867`) on ainus maja, millel on nii kliendi fotod (7) kui ka kaldaerofotod; seinad tulevad näidismaja failist (`src/showcase/ehr-120667867.json`), katuse tahke pole, nii et asend jääb Fotoladu nurkade järgi.
- See on **AI kontrollib AI-d**, mitte sõltumatu mõõtmine: sama mudel, samad fotod, teine ülesanne. Käsitsi loendus (`--truth`) jääb lõplikuks mõõdupuuks.
- **Esimene katse ebaõnnestus:** `.env`-i `ANTHROPIC_API_KEY` on Anthropicu järgi kehtetu (`401 invalid x-api-key`) — vorm on õige, võti ise on tühistatud või aegunud. Fotode katvus mõõdeti ära (Teksi tn 27: 6/6 seina), AI osa jäi tegemata.

Käsk uue võtmega:

```bash
OBLIQUE_PHOTOS=1 pnpm --filter @roofit/api oblique:validate --out ./a5 --read --count   --photos ehr-120667867=src/showcase/photos src/showcase/ehr-120667867.json   test-data/raw/maaamet-lod2/kakumae-tee-37.gml test-data/raw/maaamet-lod2/kakumae-tee-50.gml   test-data/raw/maaamet-lod2/sihi-127.gml test-data/raw/maaamet-lod2/voru-70-tartu.gml   test-data/raw/maaamet-lod2/peetri-urvaste.gml
```

Kuni 12 Claude'i kutset (kaks maja kohta, kuni 4 väljalõiget + kliendi fotod).

## Claude'i lugemine ilma API võtmeta (24.11.2026)

Test kogu A3 ahelale, kus Claude'i API asemel luges pilte selle sessiooni Claude: Kakumäe tee 37 neli väljalõiget täisresolutsioonis, aknad ja uksed märgiti pikslikastidena samas JSON-kujus, mida fassaadilugeja tagastab (`oblique/claude-reading/kakumae-tee-37-guess.json`), ja loendati seinte kaupa (`…-count.json`). Ülejäänu tegi meie kood (`oblique:validate --read --count --offline docs/validation/oblique/claude-reading`).

| Sein | Asend | Loendus: aknad / uksed | Ahel paigutas: aknad / uksed |
|---|---|---|---|
| NE-1 (esifassaad) | edges | 3 / 1 | 3 / 1 |
| SW-2 | corners (nurgad märgiti ise) | 1 / 1 | 1 / 1 |
| SE-3 (otsasein) | edges | 3 / 0 | 3 / 0 |
| NW-4 (otsasein) | corners (nurgad märgiti ise) | 2 / 1 | 2 / 1 (üks viiluaknana) |

**Leitud ja parandatud viga:** enne parandust paigutas ahel 9 aknast ainult 4 ja 3 uksest 1. Pildiga joondatud kast viltuse seina peal on seinal rööpkülik, mille nurgad ulatuvad seinast välja, ja `boxFractions` lükkas sellised kastid tagasi. Nüüd võetakse koht kasti keskpunktist ja mõõt keskjoontest (`apps/api/src/facade/rectify.ts`); otsevaate puhul on tulemus sama, testid rohelised.

**Mida see ei näita:** AI täpsust. Loenduse ja kastid tegi sama lugeja, nii et 9/9 tähendab ainult, et ahel ei kaota midagi. NE-1 paremas otsas võib puu taga olla veel aken; SE-3 alumine korrus on materjalivirna ja aia taga — kumbagi ei loendatud.

## Mis on veel mõõtmata

| „Valmis kui“ | Seis | Vaja |
|---|---|---|
| Igal seinal ≥ 1 kaldaerofoto | **täidetud** (36/36) | — |
| Aknad klapivad käsitsi loendusega ≥ 90 % | mõõtmata | asendi parandus (A4), fassaadi lugemine (`--read`, AI), käsitsi loendus |
| Seina pind (miinus avad) ±5 % joonisest | mõõtmata | sama + joonised või mõõdetud seinapinnad |

## Kuidas lõpetada

1. Iga maja päring päris andmetega (LOD2 import, `OBLIQUE_PHOTOS=1`), admin parandab iga väljalõike asendi.
2. Käsitsi loendus: täida [`oblique/ground-truth.example.json`](oblique/ground-truth.example.json) koopia — iga seina aknad, uksed ja (kui joonis on) seina pind miinus avad m². Seinte id-d on samad, mida käsk ja admin-vaade näitavad.
3. Käivita:

   ```bash
   OBLIQUE_PHOTOS=1 pnpm --filter @roofit/api oblique:validate --out ./a5 --truth ground-truth.json --read \
     test-data/raw/maaamet-lod2/kakumae-tee-37.gml test-data/raw/maaamet-lod2/kakumae-tee-50.gml \
     test-data/raw/maaamet-lod2/sihi-127.gml test-data/raw/maaamet-lod2/voru-70-tartu.gml \
     test-data/raw/maaamet-lod2/peetri-urvaste.gml
   ```

   `--read` teeb maja kohta ühe Claude'i kutse (kuni 4 väljalõiget) ja vajab `ANTHROPIC_API_KEY`-t. Ilma `--read`-ita mõõdab käsk ainult fotode katvust, asendit ja nurki. Väljalõiked jäävad `--out` kausta ja korduskäivitus kasutab neid uuesti.
4. `report.md` lõpus on „Valmis kui“ kokkuvõte. Kanna tulemus siia faili.

Märkus: käsk kasutab praegu kaldaerofoto asendit nii, nagu automaatika selle leidis (`corners`/`edges`). Admini parandatud asendid on andmebaasis (`oblique_photos.pose`); nende kasutamiseks tuleb lugeda fassaad admin-vaatest („Loe fassaad“) ja võrrelda tulemust käsitsi loendusega.

## Maja otsing laiemalt väljalõikelt (CC-14, 24.11.2026)

Probleem: Loode tn 3 (Karksi-Nuia) puhul olid 2024-05-18 lennu Fotoladu nurgad 20 m ja rohkem nihkes. Kolm väljalõiget neljast näitasid muru, põõsaid või naabri kuuri. Kasutaja soov: uusimat fotot ei vahetata, vaid maja otsitakse sama foto pealt üles.

Kuidas (`apps/api/src/oblique/locate.ts`, `packages/roof-geometry/src/oblique-search.ts`):
1. Tavaline väljalõige (6 m varu) ja katus nurkade asendiga. Kui üle 55% katusest langeb taimestikule (2G − R − B > 15; tunneb ära ka kuiva rohu ja varjus põõsad), siis maja sellel väljalõikel pole.
2. Samalt fotolt tehakse lai väljalõige (45 m varu). Katust libistatakse üle selle: jämedal kaardil hinnatakse iga nihet, 12 parimat kohta hinnatakse uuesti peenel kaardil. Katuse kontuur, hari ja servad peavad klappima foto sama suunaga servadega ning katuse sees ei tohi olla rohelust.
3. Koht võetakse vastu ainult siis, kui servad klapivad hästi (≤ 2,6 px), rohelust on alla 12% ja koht on järgmisest parimast vähemalt 0,3 px parem. Tee ega naabri katus ei tohi viiki jääda. Siis tehakse leitud koha ümber uus väljalõige ja asend täpsustatakse servadel nagu tavaliselt (`edges`, muidu `search`).
4. Kui maja ei leita, jääb esimene väljalõige nurkade asendiga alles, nagu varem.

| Maja | Väljalõige | Enne | Pärast |
|---|---|---|---|
| Loode tn 3, Karksi-Nuia | 7499015 (2023) | muru | leitud 123 px eemalt |
| | 8553021 (2024-05-18) | heinamaa | leitud 442 px eemalt, asend `edges` |
| | 8552969 (2024-05-18) | põõsad | leitud 430 px eemalt, asend `edges` |
| | 8553069 (2024-05-18) | maja | sama (otsingut ei olnud vaja) |
| Kakumäe tee 37 | 4 väljalõiget | maja | sama (otsingut ei olnud vaja) |
| Sihi 127 (männid) | 3 väljalõiget | puud ja tee | „ei leitud“, valeleidu pole |
| Kakumäe tee 50 | 1 väljalõige | puud | „ei leitud“ |
| Võru 70 | 4 väljalõiget | — | otsingut ei käivitunud: hoov pole roheline |

Lävendid põhinevad kahel majal (3 õiget ja 3 valet kohta). Teadaolevad piirangud:
- roheline katus näeks välja nagu taimestik;
- kui hoov on sillutatud või lage, otsing ei käivitu (Võru);
- leitud asendit (`search`) ei loeta fassaadi lugemisel usaldatavaks, vaid sama tasemeliseks nagu `corners`.
