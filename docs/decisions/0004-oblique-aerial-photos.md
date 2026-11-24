# ADR 0004 — Kaldaerofotod fassaadi jaoks (Maa- ja Ruumiameti Fotoladu)

- **Staatus:** proposed
- **Kuupäev:** 2026-11-23
- **Seotud vaheetapp:** A0 (roadmap A), mõjutab A1–A5 ja CC-11
- **Autor:** Lead (Lead + FE sessioon)

## Kontekst

Roadmap A eesmärk on näha iga hoone seinu ilma, et klient peaks pilte tegema. Ortofoto (ADR 0003) näeb ainult katust. Kaldaerofoto näeb fassaade, aknaid, uksi, räästaid ja varikatuseid.

Fassaadi katsetus (`apps/api/src/facade`) loeb praegu kliendi fotosid. `rectify.ts` vajab iga seina nelja nurka pildil (`WallQuad`) ja teisendab seina LOD2 ristkülikuks. Kui kaldaerofoto kaamera asend on teada, saab need neli nurka arvutada LOD2 seinast ilma inimeseta.

**Mida uurisime (23.11.2026, üks päring avaliku punkti kohta Tallinna kesklinnas):**

- **Fotode nimekiri:** `https://fotoladu.maaruum.ee/etak.php?B=<lat>&L=<lon>` tagastab HTML-i (~200 KB) kõigi fotodega, mis punkti katavad. Proovipunktis oli neid 330, aastatest 2008–2024. Iga foto on `<img>` element, mille `onclick="pilt(…)"` argumentides on:
  - foto ID ja failinimi;
  - kaamera ja kaust (`img/<kaamera>/<aaaa-kk>[/pp]`);
  - pildi laius ja kõrgus pikslites (nt 7952×5304, 14192×10640);
  - pildi neli nurka maapinnal (`x1,y1 … x4,y4`, lon/lat);
  - lennukõrgus (`title`-is „Pildistuskõrgus: 1.3 km“) ja aeg.
- **Suund** on failinimes: `Forward`, `Backward`, `Left`, `Right`, vanematel `K1`/`K2`.
- **Nurgad maapinnal** on olemas kõigil fotodel alates 2017. aastast. Aastate 2008–2016 fotodel on need nullid.
- **Pilt:** `data/<kaust>/hd/<fail>.jpg` (~1,1 MB, Cloudflare'i vahemälus, `max-age` 31 päeva). Täisresolutsioon tuleb plaatidena `read_tiles.php?<fail>/<z>/<x>_<y>.jpg`.
- **Ametlikku API-t ega dokumentatsiooni pole.** `robots.txt` puudub (404). Kaamera sisemisi parameetreid (fookus, moonutus) ega täpset asendit ei avaldata.

**Litsents:** [Maa- ja Ruumiameti avaandmete litsents](https://geoportaal.maaruum.ee/avaandmete-litsents) (01.01.2025) lubab andmeid kasutada tasuta, ka ärilisel eesmärgil, teha neist tuletisi ja neid edasi levitada. Kohustus: viidata päritolule (litsentsiandja, andmestik, andmete kuupäev) ja lisada viide litsentsile. Litsents räägib „Eesti topograafia andmekogu“ andmetest. Kas Fotoladu kaldaerofotod on selle osa, pole kirjas: see on kirja esimene küsimus.

**Tallinna fotod (leitud 23.11.2026, AI-1.2):** Tallinnas on 2024. aasta mitme kaameraga lennu fotodel (failinimes `Forward`, `Backward`, `Left`, `Right`, kaamera 14192×10640) vesimärk „Tallinna Strateegiakeskus“. Need võivad olla linna tellitud lennud, millel on teine omanik, litsents ja viide. Kuni vastuseni kasutame neid samamoodi kui teisi (ainult admin ja AI, mitte kliendile), ja viites nimetame Maa- ja Ruumiameti; kiri küsib seda eraldi.

**Privaatsus ja võimalik piirang:**

- Õiguskantsler soovitas ametile (ERR, 28.11.2025), et detailsed orto- ja kaldaerofotod avaldataks ajalise viitega, väiksema resolutsiooniga või ainult tuvastatud kasutajale õigustatud huvi korral. Peadirektor ütles, et amet võtab ettepanekud tõenäoliselt üle.
- Majandus- ja Kommunikatsiooniministeerium kaalub (ERR, 14.04.2026) detailsete aerofotode näitamist ainult tuvastatud kasutajatele. Ruumiandmete seaduse muutmise väljatöötamiskavatsus on huvigruppidel. Otsust ega tähtaega veel pole.
- Andmekaitse Inspektsiooni hinnangul ei ole kaldaerofotod iseenesest isikuandmed, kuid võivad neid sisaldada.

Järeldus: ligipääs võib lähiajal muutuda. Lahendus peab töötama ka siis, kui Fotoladu nõuab sisselogimist või kaob, ja ei tohi kliendi teekonda blokeerida.

## Kriteeriumid

1. **Katvus:** iga Eesti eramu, iga sein.
2. **Täpsus:** kaamera asend peab olema nii täpne, et LOD2 sein langeb pildil seinale (≤ 0,5 m).
3. **Õiguslik kindlus:** litsents, viide, privaatsus.
4. **Töökindlus:** dokumenteerimata liides võib muutuda.
5. **Hind ja keerukus.**

## Valikud

### A. Fotoladu HTML-i ja piltide kaudu, kuni amet vastab (valitud)
- Plussid: töötab kohe; katab kogu Eesti; 2017+ fotodel on maapinna nurgad, mis annavad kaamera esimese asendi automaatselt.
- Miinused: dokumenteerimata; võib muutuda või minna sisselogimise taha; litsentsi ulatus kaldaerofotodele on kirjalikult kinnitamata.

### B. Oodata ametlikku API-t või failide edastust
- Plussid: õiguslikult kõige selgem; võib anda kaamera täpse asendi.
- Miinused: tähtaeg teadmata; roadmap A seisab.

### C. Ainult kliendi fotod (roadmap D, pildistamisjuhend)
- Plussid: juba olemas; foto on värske.
- Miinused: sõltub kliendist; paljud kliendid ei tee fotosid; esimene pakkumine on ilma fassaadita.

### D. Kommertsiaalsed kaldaerofotod (nt rahvusvahelised pakkujad)
- Eestis puudub teadaolevalt piisav katvus. Hind on kõrge. Ei uuritud edasi.

## Otsus

**A koos B-ga:** kasutame Fotoladu kohe, väikese koormusega ja lülitiga, ning saadame ametile kirja ametliku ligipääsu ja kaamera andmete kohta ([kirja mustand](0004-oblique-aerial-photos-letter.md)). Kui amet vastab, kirjutame uue ADR-i, mis selle asendab või täpsustab. C jääb alles: kliendi foto täpsustab ja on varuvariant.

### 1. Ligipääs (A1)

- Kogu suhtlus käib **ainult serverist**, ühe liidese taga `apps/api/src/providers/oblique`. Brauser ei pöördu kunagi Fotoladu poole.
- Lüliti `OBLIQUE_PHOTOS=off | on`, vaikimisi `off`. Kui `off`, töötab kõik muu nagu enne.
- Päringuid tehakse **ainult hoonetele, millel on päring** (`roof_request`). Massilist allalaadimist ja kogu Eesti läbikäimist ei tehta.
- Otsing käivitub automaatselt, kui päring on mõõdetud (töö `find-oblique`, A1.1); AI-täpsustus (`AI_REFINEMENT=auto`) tuleb pärast seda ja kasutab salvestatud fotosid.
- Koormus:
  - kõige rohkem 1 päring sekundis kogu rakenduse peale;
  - ühe hoone kohta üks nimekiri, kõige rohkem 8 eelvaadet (HD-pilt) ja 4 maja väljalõiget täisresolutsioonis, igaüks kuni 16 plaati (AI-1.2), kokku kuni ~73 päringut 30 päeva jooksul;
  - plaate (`read_tiles.php`) loetakse ainult seina väljalõikeks, kui HD-pilt on liiga väike.
- `User-Agent` on `roofit.solar` koos kontaktiaadressiga muutujast `OBLIQUE_USER_AGENT` (`.env.example`). Isiklikku e-posti koodi ei panda.
- Vahemälu:
  - nimekiri hoone kohta 30 päeva;
  - HD-pildid ja kaamera asend tabelis `oblique_photos` ja fotosalvestuses, kuni päring kustutatakse (`RETENTION_MONTHS`).
- HTML-i parser on testitud salvestatud HTML-iga (`apps/api/test-data/oblique/`). Kui lehe kuju muutub, ebaõnnestub parser selge veaga (`OBLIQUE_FORMAT_CHANGED`), mitte vaikselt. Päring jätkab ilma kaldaerofotodeta ja admin näeb hoiatust.

### 2. Milliseid fotosid kasutame

- Automaatselt **ainult fotosid, millel on maapinna nurgad** (praktikas 2017+). Vanemad näitab admin-vaade hiljem ainult viitena.
- Seina jaoks parim foto:
  1. kaamera vaatab seina poole (seina normaali ja vaatesuuna nurk ≤ 60°);
  2. kogu sein on kaadris;
  3. uuem foto on parem, eriti kui hoone ehitusaasta (EHR) või LOD2 on fotost uuem;
  4. madalam lend on parem.
- Iga foto juures salvestatakse kuupäev. Kui foto on vanem kui hoone muudatus, näeb admin hoiatust.

### 3. Kaamera asend (A2)

1. **Esimene hinnang ilma inimeseta:** pildi neli nurka ja nende neli punkti maapinnal annavad homograafia maapinna tasandist pildile. Maapinna kõrgus tuleb lidari kõrgusmudelist. Homograafia lahutamine koos pildi suuruse ja lennukõrgusega annab fookuse, pöörde ja kaamera asukoha.
2. **Täpsustus:** LOD2 katuse servad projitseeritakse pildile ja asendit nihutatakse, kuni servad langevad pildi servadele.
3. **Admini parandus:** kui automaatne asend ei sobi, klõpsab admin 4–6 nurka (PnP). Iga asend salvestab, kust ta tuli (`corners`, `refined`, `admin`) ja vea pikslites.

### 4. Seinad fotolt (A3)

- Iga LOD2 sein projitseeritakse pildile. Neli projitseeritud nurka on `WallQuad`, mida `facade/rectify.ts` juba oskab kasutada.
- Fassaadilugeja (`facade/read.ts`) saab seina väljalõike. Tulemus märgib allika `oblique` ja kindluse.
- Kui seinal on ka kliendi foto (roadmap D), on see eelistatud (uuem ja lähemalt). Kaldaerofoto täidab seinad, millel kliendi fotot pole.

### 5. Viide ja privaatsus

- Igal pildil ja väljalõikel, mida keegi näeb, on viide **„Kaldaerofoto <kuupäev>, Maa- ja Ruumiamet“**, ja vaate juures link litsentsile.
- **Kaldaerofotosid näeb ainult Roofiti töötaja** (admin). Kliendile ei näidata fotot ega väljalõiget, ainult tuletatud tulemust: seina pindala, akende ja uste arv, värv. Nii ei avalda me kliendile naabri hoovi ja kui amet ligipääsu piirab, ei pea kliendivaadet muutma.
- Admin näeb vaikimisi seina väljalõiget. Kogu kaadrit näeb ta ainult kaamera asendi parandamiseks.
- AI-le (Anthropic, ADR 0003) saadetakse ainult maja väljalõige (maja ja ~6 m ümber, kuni 4 suunast, AI-1.2) ja LOD2 geomeetria. Märkuses on kuupäev, kaamera suund ja mõõtkava, mitte aadress ega koordinaadid. Aadressi, nime ega kontakti ei saadeta.

### 6. Kui ligipääs muutub

- **Fotoladu nõuab sisselogimist või kaob:** lülitame `OBLIQUE_PHOTOS=off`. Fassaad tuleb siis kliendi fotodelt (C). Salvestatud fotod ja asendid jäävad alles kuni päringu kustutamiseni, kui litsents seda lubab.
- **Amet annab API või failid:** uus liides sama `providers/oblique` taga. Lepingut (CC-11) see ei muuda, sest leping ei tea, kust foto tuli, ainult allika nime ja kuupäeva.
- **Amet keelab sellise kasutuse:** kustutame salvestatud kaldaerofotod ja nende väljalõiked ning märgime selle ADR-i `rejected`.

## Tagajärjed

- **Kood:**
  - uus `apps/api/src/providers/oblique` (A1);
  - kaamera asendi matemaatika `packages/roof-geometry`-s (A2), sest see on puhas geomeetria ja seda saab testida ilma võrguta;
  - fassaadi moodul saab teise sisendi (A3).
- **Andmebaas:** tabel `oblique_photos` (päring, foto ID, kuupäev, suund, lennukõrgus, nurgad, asend ja selle allikas, salvestuse võti).
- **Leping (CC-11):**
  - fassaadi tulemus viiakse lepingusse (praegu on see väljaspool OpenAPI-t);
  - kaldaerofotod seinte kaupa ainult admin-endpointides;
  - kaamera asendi parandus.
  - Kõik väljad on valikulised, seega lisav muudatus.
- **Konfiguratsioon:** `OBLIQUE_PHOTOS`, `OBLIQUE_USER_AGENT` (`.env.example`-sse A1-s).
- **Kulu:** Fotoladu on tasuta. Salvestus ~1–9 MB hoone kohta. AI-kulu kasvab, sest fassaadilugeja saab rohkem seinu.
- **Riskid:**
  - lehe kuju muutub (parseri testid ja `OBLIQUE_FORMAT_CHANGED`);
  - ligipääsu piiramine seadusega (lüliti, varuvariant C);
  - vana foto (kuupäeva hoiatus);
  - puud varjavad seina (teine suund või kliendi foto);
  - kaamera asend pole piisavalt täpne (admini parandus, A5 mõõdab).
- **Kinnitab:** inimene (Lead). Enne `OBLIQUE_PHOTOS=on` tootmises on vaja ameti vastust või teadlikku otsust ilma selleta.

## Allikad

- [Maa- ja Ruumiameti avaandmete litsents](https://geoportaal.maaruum.ee/avaandmete-litsents), 01.01.2025
- [Fotoladu](https://fotoladu.maaruum.ee/)
- ERR, 28.11.2025: [Maa- ja ruumiamet plaanib geoportaali andmeid üldisemaks muuta](https://www.err.ee/1609870686/maa-ja-ruumiamet-plaanib-geoportaali-andmeid-uldisemaks-muuta)
- ERR, 14.04.2026: [Ministeerium kaalub detailsete aerofotode vaatamiseks isikutuvastust](https://www.err.ee/1609995132/ministeerium-kaalub-detailsete-aerofotode-vaatamiseks-isikutuvastust)
