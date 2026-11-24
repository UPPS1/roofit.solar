# Edasine plaan: House X (roofit.solar)

> Juhend tiimile: mis on tehtud, mis on pooleli, mida teha edasi ja miks.
> Seis: 22.11.2026, `main` @ 097d7f4 (leping v0.8.0).
> Vaheetappide täpne olek on [agents/STATUS.md](agents/STATUS.md). See fail annab suuna, mitte lukke.
> Uued tööpaketid saavad STATUS.md-sse read alles siis, kui Lead on nende ulatuse kinnitanud.

## 1. Siht

**Hoone digitaalne kaksik, mille põhjal saab teha täpse hinnapakkumise mitte ainult päikesepaneelidele, vaid kogu katusele ja fassaadile.**

Kolm kihti, igaüks eelmise peal:

| Kiht | Mida mudel teab | Milleks |
|---|---|---|
| **1. Väliskuju** | katusetahud, servad, rennid, takistused, seinad, aknad, uksed, räästad, varikatused | päikesepaneelid, katusekate, vihmaveesüsteem, fassaadi pindala |
| **2. Konstruktsioon** | sarikad (samm, ristlõige), roovitus (samm), aluskate, soojustus (tüüp, paksus), aurutõke | mis on katuse all ja kui palju materjali vahetada |
| **3. Seisukord** | iga elemendi olukord (hea, rahuldav, vahetada) ja kindlus | materjalide mahud, tööde maht, hind |

Iga number mudelis peab teadma, **kust ta tuli** (LOD2, lidar, ortofoto, kaldaerofoto, kliendi foto, ehitaja sisestus, AI hinnang) ja **kui kindel see on**. Admin otsustab, mida pakkumises kasutada.

## 2. Mis on tehtud

| Valdkond | Mis töötab | Kus |
|---|---|---|
| Kliendi voog | aadressiotsing (In-ADS), hoone valik kaardil, kontaktivorm, olekuleht, katus 3D-s paneelidega, kWp ja aastatoodang | `apps/web/src/app/(public)`, `features/customer` |
| Admin | sisselogimine, päringu detail: kaart, 3D, mõõdud, paigutus, AI vahekaart | `apps/web/src/app/admin`, `features/admin` |
| Katuse mõõtmine | LOD2 → tahud (pindala, kalle, asimuut), servade liigid, vihmaveesüsteem, takistused, hoiatused | `packages/roof-geometry` |
| Paneelide paigutus | vahekaugused, toote valik, paigutus tahkudele, PVGIS toodang (varuvariant: tabel) | `roof-geometry/layout.ts`, `apps/api/src/providers/production` |
| Backend | Fastify REST, Postgres, pg-boss taustatöö, olekumasin, rämpspostikaitse, lepingu valideerimine | `apps/api` |
| Päris andmed | In-ADS geokodeerija, LOD2 import, katusealuste alade import, lidari ruutude allalaadimine | `apps/api/src/cli`, `providers` |
| Katuse täiendamine | LOD2-st seina kohalt ära lõigatud räästad ja varikatused lidari ja katusealuste alade põhjal (`ROOF_COMPLETION=1`) | `roof-geometry/complete-roof.ts`, `apps/api/src/completion` |
| AI-1 täpsustaja | Claude agent vaatab ortofotot, kõrgusmudelit (nDSM) ja kliendi fotosid, pakub takistusi ja nihkeid. Varjurežiim: ainult ettepanekud adminile | `apps/api/src/ai/refiner`, ADR 0003 (AI) |
| Fassaadi katsetus | kliendi fotodelt seinte ja katuse värv, aknad, uksed, räästa üleulatus, varikatus; seina nurgad sirgestatakse LOD2 seinale | `apps/api/src/facade` (väljaspool lepingut) |
| Näidismajad | `/demo/katus`, Teksi tn 27 salvestatud fassaadi ja fotodega | `apps/api/src/showcase` |
| Juurutus | Azure'i töövoog, Docker, CI | `deploy/`, `.github/workflows` |

**Täpsus (Pilliroo tn 11, AutoCAD-i joonis 193 m²):** LOD2 koos täidetud sisselõikega annab 195,5 m² (−1,3%). Lidar kinnitas, et LOD2 kontuur on seal juba katuse serv. Puudu on ~60 m² lamekatust väljaspool põhjajoont.

## 3. Mis on pooleli

| Töö | Olek | Mida teha |
|---|---|---|
| Katuse käsitsi parandamine (ADR „katuse täiendamine“: BE-5.9, FE-10.1, leping CC-4 → CC-6) | harudes `geo/BE-5.9-corrections`, `fe/FE-10.1-correction-mode`, `frontend` | merge `main`-i, lepingu number uuendada, vt `apps/web/HANDOFF.md` harus `frontend`. **ADR-i number:** `main`-is on 0003 juba AI täpsustaja, seega katuse täiendamise ADR saab uue numbri |
| Admin päringute nimekiri (FE-5.2, BE-7.2) | vaba | töötaja peab päringud üles leidma |
| Aruanne, CSV, staatus ja märkmed (FE-8, BE-7.4) | vaba | pakkumise tegemiseks vajalik |
| Kogu lahendus päris API vastu, E2E (INT-1–3) | vaba | demo päris andmetega |
| Juurutus staging'usse (INT-5.1, INT-5.2) | töös | |
| Täpsuse võrdlus (INT-4) | vaba | võrdlusmajade nimekiri ja mõõdud. Vaja selle plaani kõigi osade jaoks |

**Soovitus:** enne uusi suuri osi lõpetage 3. jaotise esimesed kolm rida. Need on alus, millele punktid A–F toetuvad (mudeli versioonid, admin töövoog, aruanne).

## 4. Uued tööpaketid

Iga paketi juures: **eesmärk** (miks), **tee** (mida), **valmis kui** (kuidas teame, et töötab) ja **sõltub**. Lepingu muudatused lähevad Leadile ettepanekuna ([contract-changes.md](agents/contract-changes.md)). Uued mõisted (sarikas, roovitus jne) lisab Lead enne koodi sõnastikku [domain/roof-measurements.md](domain/roof-measurements.md) §1.

### A. Maa-ameti kaldaerofotod fassaadi jaoks

**Eesmärk:** näha iga hoone seinu ilma, et klient peaks pilte tegema. Ortofoto näeb ainult katust. Kaldaerofoto näeb fassaade, aknaid, uksi, räästaid, korstnaid ja varikatuseid. See annab fassaadi mudeli igale majale ning klient saab hiljem oma fotodega ainult täpsustada.

**Mida teame (uuritud 22.11.2026):**
- Maa- ja Ruumiamet kogub kaldaerofotosid alates 2006. aastast. Need katavad peaaegu kogu Eesti (~5,5 miljonit fotot) ja süstemaatiliselt alates 2014. aastast.
- **Kaldaerofotod on avaandmed.** Viide: „Foto: Maa- ja Ruumiamet“.
- Ligipääs on veebivaatur [Fotoladu](https://fotoladu.maaruum.ee/) ja QGIS plugin „Estonian Oblique Aerial Photographs“. Plugin avab lehe `fotoladu.maaruum.ee/etak.php?B=<lat>&L=<lon>`, mis tagastab HTML-i fotode nimekirjaga (aasta, kuupäev, lennukõrgus 1–3,8 km, suund failinimes: `Forward`, `Backward`, `Left`, `Right` või `K1`/`K2`).
- **Ametlikku API-t pole.** Kaamera orientatsiooni (asukoht, suund, nurk) ei avaldata.

**Täpsustatud 23.11.2026 (ADR 0004):**
- Alates 2017. aastast on igal fotol nimekirjas **pildi neli nurka maapinnal** (lon/lat), pildi suurus pikslites ja lennukõrgus. Nendest saab kaamera esimese asendi arvutada ilma inimeseta; admini klõpsud jäävad ainult paranduseks.
- HD-pilt on `data/<kaust>/hd/<fail>.jpg` (~1 MB), täisresolutsioon plaatidena `read_tiles.php`.
- Litsents (01.01.2025) lubab ärilist kasutust viitega. Kas see katab kaldaerofotod, küsime kirjaga.
- **Uus risk:** õiguskantsler (11/2025) ja ministeerium (4/2026) kaaluvad detailsete aerofotode näitamist ainult tuvastatud kasutajale. Seepärast on kaldaerofotod lüliti taga (`OBLIQUE_PHOTOS`), neid näeb ainult admin ja varuvariant on kliendi fotod (D).

**Tee:**
1. **A0 — otsus (ADR):** [ADR 0004](decisions/0004-oblique-aerial-photos.md) ja [kiri ametile](decisions/0004-oblique-aerial-photos-letter.md). Kuni vastuseni Fotoladu HTML-i põhjal: ainult serverist, ainult päringuga hoonetele, ≤ 1 päring/s, vahemälu, lüliti `OBLIQUE_PHOTOS`.
2. **A1 — fotode leidmine:** hoone koordinaatide järgi leia kõik fotod (2017+, nurkadega), vali iga seina jaoks foto, mis vaatab seina poole ja kus sein on kaadris, eelistades uuemat ja madalamat. Salvesta foto, kuupäev, kõrgus, suund, nurgad (`oblique_photos`).
3. **A2 — kaamera asendi hindamine:** pildi neli nurka maapinnal + lidari maapind → homograafia → kaamera asend; täpsusta LOD2 katuse servade järgi. Kui ei sobi, klõpsab admin 4–6 nurka (PnP).
4. **A3 — seinad fotolt:** kui kaamera asend on teada, projitseeri iga LOD2 sein fotole, lõika ja sirgesta see (sama mis praegune `facade/rectify.ts`). Siis loe aknad, uksed, värvid, räästad olemasoleva fassaadilugejaga.
5. **A4 — admin vaade:** fassaadi vahekaart, kus on iga sein, selle foto(d) ja leitud avad. Admin kinnitab või parandab.

**Valmis kui:**
- 5 võrdlusmaja peal leitakse iga seina jaoks vähemalt üks kaldaerofoto.
- Aknade arv klapib käsitsi loendusega ≥ 90%.
- Seina pindala (miinus avad) klapib joonisega ±5%.

**Sõltub:** fassaadi katsetuse viimisest lepingusse (praegu `apps/api/src/facade` on väljaspool OpenAPI-t).

**Riskid:** dokumenteerimata liides, vanad fotod (maja võib olla muutunud, vt Pilliroo: maja on alles 2024. aasta andmetes), täpsus sõltub kaamera asendi hindamisest.

### B. AI tuvastab, mis on puudu või valesti

**Eesmärk:** süsteem ise ütleb, kui mudel ei klapi tegelikkusega, enne kui admin seda märkab. Praegu leiab admin vead silmaga (nagu Pilliroo sisselõige).

**Tee:**
1. **B1 — kontrollid ilma AI-ta (reeglid):** iga mõõtmise järel võrdle allikaid:
   - LOD2 vs lidar: punktid katuse kohal, kus LOD2-l katust pole (sisselõige, puuduv osa); katus väljaspool põhjajoont (räästas, varikatus, lisaehitis).
   - LOD2 vs katusealused alad: kas kõik ametlikud katusealused on mudelis.
   - LOD2 vs EHR (ehitisregister): ehitisealune pind, kõrgus, korruste arv, ehitusaasta. Suur vahe → hoiatus.
   - Andmete vanus: LOD2 või lidar on vanem kui maja (ehitusaasta EHR-is) → „andmed ebapiisavad“.
2. **B2 — AI kontroll:** AI agent (laiendus AI-1-le) saab kõik allikad ja B1 leiud: ortofoto, nDSM, kaldaerofotod (A), kliendi fotod (D) ja ehitaja info (E). Ta tagastab **probleemide nimekirja**: mis (puuduv katuseosa, vale kalle, puuduv varikatus, vale räästas, takistus), kus (tahk, sein, ala kaardil), tõend (mis pilt, mis punktid) ja kindlus.
3. **B3 — admin näeb probleeme:** päringu detailis „Leitud probleemid“, iga probleem on kaardil ja 3D-s esile tõstetud.

**Valmis kui:**
- Pilliroo sisselõige ja puuduv lamekatus leitakse automaatselt.
- Võrdlusmajadel ei ole üle ühe vale häire maja kohta.

**Sõltub:** A ja D annavad lisa tõendeid, kuid B1 saab alustada kohe olemasolevate andmetega.

### C. Mitu 3D mudelit, admin valib parima

**Eesmärk:** ükski allikas pole alati õige. Selle asemel, et süsteem otsustaks vaikselt, teeb ta mitu varianti ja admin valib selle, mis tundub kõige täpsem. Valitud variandi põhjal tehakse pakkumine.

**Tee:**
1. **C1 — variandid:** iga leitud probleemi (B) jaoks või iga allikate kombinatsiooni jaoks tehakse mudel:
   - **V1 LOD2 nagu on** (alati olemas, võrdluseks);
   - **V2 LOD2 + lidar** (katuse täiendamine: räästad, varikatused, täidetud sisselõiked);
   - **V3 LOD2 + lidar + AI ettepanekud** (takistused, puuduvad osad);
   - **V4 fotopõhine** (kaldaerofotod ja kliendi fotod: fassaad, räästad);
   - **V5 admini käsitsi parandus** (ADR „katuse täiendamine“, operatsioonid `fillNotches`, `overhang`, `moveVertex`, `replaceFacet`).
2. **C2 — iga variandi kohta:** pindala, paneelid, kWp, materjalide mahud (F), erinevus V1-st (mis lisandus, mis muutus), kindlus ja allikad.
3. **C3 — võrdlusvaade adminile:** variandid kõrvuti 3D-s, numbrite tabel, erinevused esile tõstetud. Nupp „Vali see“ → sellest saab kehtiv mõõtmise versioon ja pakkumise alus.
4. **C4 — kliendile:** klient näeb ainult valitud varianti (otsus 3: automaatne lidari parandus muudab kliendile näidatavat pindala).

**Valmis kui:**
- Pilliroo peal on vähemalt 3 varianti ja valitud variant on joonisest ±5% sees.
- Valiku muutmine arvutab paigutuse ja pakkumise uuesti.

**Sõltub:** katuse käsitsi paranduse ja mõõtmise versioonide merge'ist (3. jaotis), sest variandid on mõõtmise versioonid. Lepingu muudatus: `MeasurementVersion` saab välja `variant` (liik, allikad, kindlus) ja uue endpointi variandi valimiseks.

### D. Pildistamisjuhend majaomanikule

**Eesmärk:** klient teab täpselt, kust maja pildistada, ja iga pilt on seotud õige küljega. Siis saab AI aru, millist seina pilt näitab, ja ei pea seda oletama.

**Tee:**
1. **D1 — pildistamiskohad:** maja 3D või plaani pealt arvutatakse soovitatud kohad:
   - iga sein otse eest (seina keskelt, kaugus nii, et sein mahub kaadrisse);
   - iga nurk diagonaalis (kaks seina korraga, annab sügavuse);
   - räästa ja vihmaveesüsteemi lähivõte;
   - soovi korral pööningu sees: sarikad, soojustus (konstruktsiooni jaoks, F).
2. **D2 — juhend telefonis:** kaart või 3D, kus on nummerdatud kohad ja nool, kuhu kaamera suunata. Klient käib kohad läbi ja märgib tehtuks. Telefoni GPS ja kompass näitavad, kas ta on õiges kohas ja suunas.
3. **D3 — pildi sidumine küljega:**
   - automaatselt: pildi GPS-asukoht ja kompassi suund (EXIF või brauseri `DeviceOrientation`) → milline sein on vaateväljas;
   - kinnitus: klient vajutab plaanil seinale, mida ta pildistas;
   - kui need ei klapi, küsitakse uuesti.
4. **D4 — kvaliteedi kontroll kohe:** udune, liiga tume, sein ei mahu kaadrisse, puu ees → palutakse uuesti teha.
5. **D5 — AI saab sildid:** fassaadilugeja ja AI täpsustaja saavad iga pildi juurde seina id, kaamera asukoha ja suuna.

**Valmis kui:**
- Klient saab telefonis juhendi järgi pildistada kõik küljed alla 10 minutiga.
- ≥ 95% piltidest on õige seinaga seotud (kontroll võrdlusmajadel).

**Sõltub:** lepingu muudatus, `RoofPhoto` saab väljad `wallId`, `captureSpotId`, `positionLonLat`, `headingDeg`, `kind` (fassaad, nurk, detail, pööning).

**Privaatsus:** fotodel võivad olla inimesed, autode numbrid ja naabrite majad. Enne AI-le saatmist tuleb need hägustada või kliendilt nõusolek küsida. Asukoha andmed on isikuandmed (GDPR, `RETENTION_MONTHS`).

### E. Ehitaja sisend AI liidesesse (tulevikus)

**Eesmärk:** ehitaja teab katuse kohta asju, mida ükski avalik andmestik ei näe. Tema info teeb konstruktsiooni mudeli (F) täpseks.

**Tee:**
1. **E1 — ehitaja roll ja ligipääs:** uus kasutajaroll (ehitaja), näeb talle määratud päringuid.
2. **E2 — struktureeritud vorm:**
   - sarikad: samm (mm), ristlõige (nt 50 × 150), materjal;
   - roovitus: samm, ristlõige; distantsliist;
   - aluskate, katusekate (liik, vanus);
   - soojustus: tüüp, paksus, kus (sarikate vahel, peal, all), aurutõke, tuulutuspilu;
   - mõõdetud kohapeal: harja pikkus, räästa üleulatus, kalle (kinnitab või parandab mudelit).
3. **E3 — vaba tekst ja vestlus AI-ga:** ehitaja kirjutab või räägib („sarikad on 900 sammuga, pööningul on 150 mm vill, räästa kohal mädanikku“). AI muudab selle struktureeritud väljadeks ja küsib, mis on puudu.
4. **E4 — sõlmejoonised ja fotod:** ehitaja laeb üles konstruktsiooni sõlme (PDF, joonis, foto). AI loeb sealt kihid, mõõdud ja ühendused ning seob need mudeli kohaga (räästas, hari, neel).
5. **E5 — kindluse järjekord:** ehitaja mõõdetud > ehitaja hinnang > foto AI hinnang > vaikeväärtus (ehitusaasta ja tüüpprojekti järgi). Mudel näitab iga välja juures allikat.

**Valmis kui:**
- Ehitaja saab ühe katuse konstruktsiooni sisestada alla 5 minutiga.
- AI loeb sõlmejoonisest kihid õigesti ≥ 80% juhtudest (kontroll 10 joonisel).

**Sõltub:** F (kuhu info salvestatakse), mõistete lisamine sõnastikku.

### F. Katusealune konstruktsioon ja seisukord

**Eesmärk:** planeerida ka seda, mis on katuse all: sarikad, roovitus, soojustus ja nende seisukord. Siis saab pakkumine sisaldada katuse renoveerimist ja soojustamist, mitte ainult paneele.

**Tee:**
1. **F0 — mõisted ja reeglid:** lisa sõnastikku sarikas, roovitus, distantsliist, aluskate, aurutõke, tuulutuspilu, soojustuskiht, seisukorra klassid. Kirjelda arvutusreeglid (vt F3).
2. **F1 — konstruktsiooni mudel:** iga tahu jaoks genereeritakse sarikad (räästast harjani, samm), roovitus (risti, samm), kihid. Vaikeväärtused ehitusaasta ja katuse tüübi järgi, ehitaja sisend (E) kirjutab üle.
3. **F2 — seisukord:** iga elemendi kohta hinnang (hea, rahuldav, vahetada) ja kindlus. Allikad: ehitaja sisend, pööningu fotod (D1), katuse vanus (EHR), kliendi kirjeldus. AI pakub, ehitaja kinnitab.
4. **F3 — materjalide mahud:**
   - soojustus: m³ ja pakkide arv (pindala × paksus, miinus sarikad);
   - sarikad ja roovitus: jooksvad meetrid ja tükid (ainult vahetatavad);
   - aluskate, aurutõke: m² koos ülekattega;
   - katusekate, plekid, vihmaveesüsteem: olemasolevast mõõtmisest;
   - kinnitused ja lisatarvikud;
   - kaokoefitsient igale materjalile.
5. **F4 — 3D vaade:** katusekihid saab lahti võtta (katusekate → roovitus → sarikad → soojustus), seisukord värviga.

**Valmis kui:**
- Ühe võrdlusmaja materjalide nimekiri klapib ehitaja tegeliku tellimusega ±10%.
- Ehitaja saab konstruktsiooni 3D vaates üle vaadata ja parandada.

**Sõltub:** C (valitud variant), E (andmed), F0 (sõnastik).

### G. Hinnapakkumine materjalide põhjal

**Eesmärk:** valitud mudeli põhjal tehakse pakkumine ühe nupuvajutusega.

**Tee:**
1. **G1 — hinnakiri:** materjalid ja tööd ühikuhinnaga (adminis muudetav).
2. **G2 — pakkumine:** valitud variandist (C) ja materjalidest (F3) → read, kogused, hinnad, kokku. Paneelid, katus, soojustus eraldi plokid.
3. **G3 — väljund:** PDF kliendile ja ehitajale (FE-8.2 aruande laiendus), CSV/Excel.

**Valmis kui:** pakkumine Pilliroo kohta tekib alla minutiga ja admin saab ridu käsitsi muuta.

**Sõltub:** FE-8 (aruanne), C, F.

## 5. Järjekord

| Etapp | Mida | Miks just nüüd |
|---|---|---|
| **1. Alus** (kohe) | 3. jaotise read: käsitsi parandus ja versioonid `main`-i, admin nimekiri, aruanne, päris API täislahendus, täpsuse võrdlusmajad (INT-4.1) | kõik edasised osad toetuvad versioonidele ja võrdlusandmetele |
| **2. Fassaad ja fotod** | D1–D3 (pildistamisjuhend), A0–A1 (kaldaerofotode leidmine), fassaadi viimine lepingusse | annab tõendeid kõigele järgnevale, kliendile kohe nähtav |
| **3. Probleemid ja variandid** | B1 → C1–C3 → B2 | admin saab parima mudeli valida |
| **4. Kaldaerofotodelt fassaad** | A2–A4 | iga maja fassaad ilma kliendi fotodeta |
| **5. Konstruktsioon** | F0–F2, E1–E3 | katusealune mudel |
| **6. Mahud ja pakkumine** | F3–F4, E4, G | täispakkumine |

## 6. Avatud küsimused

| Küsimus | Kes otsustab |
|---|---|
| Kas Maa- ja Ruumiamet annab kaldaerofotodele ametliku ligipääsu ja kaamera orientatsiooni? Kas litsents katab kaldaerofotod? | Lead (kiri ametile: [mustand](decisions/0004-oblique-aerial-photos-letter.md)) |
| Kas kliendi fotod võib saata AI-le ilma hägustamiseta (inimesed, naabrid)? | Lead + õigusnõustaja |
| Kes on ehitaja süsteemis: Roofiti töötaja, partner või kliendi oma ehitaja? | toote omanik |
| Kas variante (C) näeb ka klient või ainult admin? | toote omanik (praegu: ainult admin) |
| Milliseid materjale ja hinnakirja kasutame (Roofiti tooted, üldine hinnakiri)? | Roofit |

## 7. AI soovitused: lisafunktsioonid

Allpool on ideed, mis teeksid lehe kliendi ja ehitaja jaoks täielikumaks ja informatiivsemaks. Need ei ole kinnitatud. Valige, mis sobib, ja lisage tööpaketina 4. jaotisse.

### Kliendile

- **Tasuvuse kalkulaator:** elektri hind (Nord Pool börs või pakett), oma tarbimine, aku valik → aastane sääst ja tasuvusaeg. Praegu näeb klient ainult kWh-d, mitte eurosid.
- **Varjude simulatsioon:** päikese liikumine aasta jooksul, puud ja naabermajad lidarist. Näitab, miks mõni katuseosa paneele ei saa.
- **Toetused ja load:** kas piirkonnas on toetusi (nt KredEx/EIS), kas on vaja ehitusteatist või -luba, muinsuskaitse ja planeeringu kitsendused (avalikud kaardikihid).
- **Võrguühendus:** liitumisvõimsus ja kas tootmisseade vajab võrguettevõtjaga lepingut. Infolink õigesse kohta.
- **Katuse vanus ja seisukord:** ehitusaasta EHR-ist, katusekatte eeldatav eluiga. Soovitus vahetada katus ja paigaldada päikesepaneelid korraga (integreeritud päikesekatus).
- **Soojuskadu ja energiamärgis:** EHR energiamärgis, katuse soojustamise mõju küttekuludele ja tasuvus.
- **Visualiseeritud valikud:** katusekatte ja fassaadi värvid ning materjalid fotorealistlikult 3D-s (HouseX ülesande nõue).
- **Jagatav link ja PDF:** klient saab tulemuse pereliikmega jagada.
- **Oleku teavitused e-postiga:** mõõtmine valmis, pakkumine saadetud.
- **Mitmekeelsus:** inglise ja vene keel.

### Ehitajale ja Roofiti töötajale

- **Kohapealse mõõtmise äpp:** ehitaja kinnitab telefonis paar mõõtu (harja pikkus, räästa üleulatus, kalle), mudel kalibreerub. Iga kinnitus läheb täpsuse statistikasse.
- **Drooni andmete üleslaadimine:** droonifotod või punktipilv → täpsem mudel (sama variandisüsteem, C).
- **Eksport CAD- ja BIM-tarkvarasse:** DXF (plaan, lõiked), IFC (3D koos kihtidega). Ehitaja saab jätkata oma tööriistades.
- **Lume- ja tuulekoormus:** piirkonna koormused standardi järgi → kas sarikad peavad (koos paneelidega) vastu.
- **Tööde ajakava ja ostunimekiri:** materjalide nimekirjast tellimus, tarneajad, tööde järjekord.
- **Ohutus:** kõrgus, kalle, ligipääs → vajalikud tellingud ja turvavarustus pakkumisse.
- **Täpsuse tagasiside tsükkel:** iga lõpetatud töö tegelikud kogused vs mudel → süsteem õpib, millised allikad on millistel majadel täpsed.
- **Mitme maja vaade:** korteriühistu, ridaelamu või ärihoone mitu katust ühe pakkumisega.
- **Garantii ja hooldus:** paigaldatud süsteemi andmed, hoolduse meeldetuletused, tootmise jälgimine (inverteri andmed võrdluseks prognoosiga).

### Tehniline kvaliteet

- **Allika ja kindluse märge iga numbri juures** kogu UI-s: klient ja admin näevad, kust number tuli.
- **Andmete vanuse hoiatus:** LOD2, lidar ja kaldaerofoto kuupäev vs maja ehitusaasta.
- **AI kulude ja tulemuste jälgimine:** kui palju maksab üks täpsustus, kui tihti admin AI ettepaneku vastu võtab.
