# API — kohalik In-ADS + LOD2

Päris majad (mitte fixture): **GEOCODER=inads** ja **BUILDINGS=lod2** koos imporditud CityGML-iga.

`GEOCODER=inads` + `BUILDINGS=fixture` (või tühi `lod2_buildings`) annab `GET /v1/buildings` tühja nimekirja: fixture-režiimis andmeid pole.

In-ADS on avalik gazetteer (`inaadress.maaamet.ee`), võtit pole. LOD2 on Maa- ja Ruumiameti avaandmed ([ADR 0001](../../docs/decisions/0001-roof-data-source.md)).

## 1. `.env`

Loo juurkausta `.env` (muutujad on kirjeldatud failis `apps/api/src/config.ts`). Kohaliku pärisandmete paari näidis:

```
GEOCODER=inads
BUILDINGS=lod2
WORKER_INLINE=true
```

Frontend: `pnpm dev:web`.

## 2. Import

```bash
pnpm db:migrate
```

### Omavalitsuse fail (kõik majad selles vallas)

1. Laadi CityGML zip: [3D-andmete allalaadimine](https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html) (eesti keeles sama leht, `page_id=837`). Failinimi `hooned_lod2-<Omavalitsus>-citygml.zip`, nt `Tallinn`, `Tartu_linn`.
2. Paki lahti. Ära anna zip-i impordile — see pole CityGML.
3. Impordi `.gml` või kaust (globaalne `*.gml` tuleb käsk ise laiendada, sest Windowsi `cmd.exe` ei tee seda).

```bash
pnpm --filter @roofit/api data:import-lod2 /path/to/hooned_lod2-Tartu_linn.gml
pnpm --filter @roofit/api data:import-lod2 ./lod2
```

## 3. Windows

PowerShell:

```powershell
cd <repo kaust>
# .env: GEOCODER=inads, BUILDINGS=lod2

pnpm db:migrate

# Omavalitsus (ADR 0001), zip Allalaadimiste kaustas.
tar -xf $env:USERPROFILE\Downloads\hooned_lod2-<Omavalitsus>-citygml.zip
pnpm --filter @roofit/api data:import-lod2 .\hooned_lod2-<Omavalitsus>.gml

# Kui gml on kaustas (cmd.exe ei laienda *.gml):
pnpm --filter @roofit/api data:import-lod2 .\lod2
```

`Expand-Archive` zip-i kausta, kui `tar` ei sobi:

```powershell
Expand-Archive -Path $env:USERPROFILE\Downloads\hooned_lod2-Tallinn-citygml.zip -DestinationPath .\lod2
pnpm --filter @roofit/api data:import-lod2 .\lod2
```

## 4. Käivitus ja kontroll

```bash
WORKER_INLINE=true pnpm dev:api
```

```bash
curl "http://localhost:4000/v1/addresses/search?q=<aadress>"
curl "http://localhost:4000/v1/buildings?lat=<lat>&lng=<lng>"
```

Oodatav: aadressiotsing tagastab aadressi; hooned tulevad, kui selle omavalitsuse LOD2 on imporditud. Tühi `items` + logis `lod2_buildings is empty` = import tegemata.

Koodis jääb vaikeväärtus `fixture` (testid ilma env-ita, andmeid pole). Kohalikult kasuta `inads` + `lod2`.

## 5. Kaldaerofotod seinte kaupa (roadmap A1, ADR 0004)

Maa- ja Ruumiameti kaldaerofotod tulevad Fotoladust (`fotoladu.maaruum.ee`, dokumenteerimata leht). Lüliti on vaikimisi väljas.

```bash
# .env: OBLIQUE_PHOTOS=1 ja OBLIQUE_USER_AGENT="roofit.solar (+mailto:<tiimi aadress>)"
pnpm --filter @roofit/api oblique:find <requestId>            # mõõdetud päring: leiab, salvestab oblique_photos, eelvaated
pnpm --filter @roofit/api oblique:find <requestId> --force    # küsi uuesti (muidu kasutatakse 30 päeva vanust tulemust)
pnpm --filter @roofit/api oblique:find --measurement <maja.gml>   # kuivkäik, ei salvesta
```

`--measurement` võtab mõõtmise JSON-i (`facets`, `edges`), fassaadi JSON-i (`walls`) või LOD2 CityGML-i. Iga rida: sein, suund, parim foto (ID, kuupäev, vaatenurk seina suhtes, seina jalami pikkus täisresolutsiooni pikslites, skoor) ja mitu kandidaati veel on. Hoiatus `OLDER_THAN_MODEL`: foto on LOD2 mudelist vanem, maja ei pruugi fotol olla.

Piirangud: Fotoladu poole üks päring sekundis, kõige rohkem 8 eelvaadet päringu kohta. Kasutatakse ainult 2017+ fotosid (neil on nurgad maapinnal). Seina asukoht pildil on maapinna homograafiast ja võib olla mõne meetri võrra nihkes; täpne kaamera asend tuleb A2-s.

AI-1.2: kuni 4 fotole (üks iga suuna kohta, kuhu kaamera vaatab) tehakse ka maja väljalõige täisresolutsioonis (Fotoladu plaadid, ~4 cm/px, kuni 16 plaati ja ~16 s väljalõike kohta). Kui `OBLIQUE_PHOTOS=1` ja AI-täpsustus on sees, otsib `refine-roof` päringu fotod (või kasutab salvestatuid) ja saadab väljalõiked agendile pärast kliendi fotosid. Kui Fotoladu ei vasta, jätkab agent ilma nendeta.

A1.1: kui `OBLIQUE_PHOTOS=1`, käivitub pärast iga mõõtmist töö `find-oblique` (API-s `WORKER_INLINE=true` korral või `pnpm dev:worker`-is): see otsib fotod, eelvaated ja väljalõiked. `AI_REFINEMENT=auto` korral järjekorrastatakse AI-täpsustus alles pärast seda, ka siis, kui Fotoladu ei vastanud (Fotoladu vea korral proovitakse kuni 3 korda, minutiliste vahedega).

A2: iga väljalõike juurde arvutatakse kaamera asend (`oblique_photos.pose`): esmalt Fotoladu nurkade järgi (homograafia → fookus, pööre, asukoht), siis täpsustatakse seda LOD2 katuse servade järgi väljalõikel (Sobel → kauguskaart → otsing). Täpsustus jääb kehtima ainult siis, kui servad tulevad selgelt lähemale (`source: edges`), muidu jääb nurkade asend (`source: corners`). Kontrolliks:

```bash
pnpm --filter @roofit/api oblique:find --measurement <maja.gml> --overlay ./oblique-check
```

Pildil: kollane = asend nurkade järgi, punane = salvestatud asend.

CC-11 (A4.1), admin-endpointid: `GET /v1/admin/roof-requests/{id}/oblique-photos` (seinad ja fotod, LOD2 katus väljalõike pikslites), `POST …/oblique-photos` (otsi uuesti, `find-oblique` jõuga, 202), `GET …/{obliquePhotoId}/crop` (JPEG), `POST …/{obliquePhotoId}/pose` (4–12 klõpsatud katusenurka → uus asend, `pose.source = admin`). Salvestatud fotosid näidatakse ka siis, kui `OBLIQUE_PHOTOS=0`; uut otsingut siis ei tehta (409 `OBLIQUE_DISABLED`).

A3: fassaadilugeja (`POST /v1/roof-requests/{id}/facade?token=` ja uus `POST /v1/admin/roof-requests/{id}/facade`, mõlemad väljaspool lepingut nagu teised fassaadi teed) saab kliendi fotode järel ka kuni 4 maja väljalõiget. Iga väljalõike juures on seinte nurgad kaamera asendist (jalam z = 0, räästas = seina kõrgus). Parandatud (`admin`) või servade järgi täpsustatud (`edges`) asendi nurki kasutatakse otse, nurkade asendi (`corners`) omi ainult siis, kui mudel ise nurki ei märgi. Sein saab `sources: ['customer' | 'oblique']`. Kliendi fotosid pole vaja, kui väljalõiked on olemas.
