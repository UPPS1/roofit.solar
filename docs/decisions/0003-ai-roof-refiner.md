# ADR 0003 — AI-agent katusemudeli täpsustamiseks (Claude Managed Agents)

- **Staatus:** proposed
- **Kuupäev:** 2026-11-21
- **Seotud vaheetapp:** AI-1, AI-2 (kliendi fotod, vt allpool)
- **Autor:** Lead / BE-API (FE-meeskonna sessioon)

## Kontekst

Automaatne mõõtmine (ADR 0001) kasutab Maa- ja Ruumiameti LOD2 3D-hooneid. LOD2-s pole takistusi (korstnad, katuseaknad, ventilatsioon: hoiatus `OBSTACLES_UNKNOWN`) ja mudel võib fotost erineda: hoone on ümber ehitatud, juurdeehitus puudub, LOD2 ja foto on eri aastatest. Iga puuduv takistus muudab paneelide arvu ja seega pakkumist.

Kasutaja otsus (2026-11-21): mudelit täpsustab **AI-agent, mitte Roofiti töötaja**. Töötaja näeb tulemust ja otsustab.

Pilliroo tn 11 näide: ortofotol ulatub lame katuseosa ~2 m kaugemale kui LOD2-mudelis ja seal on katuseaken, mida mudelis pole (vt `packages/contracts/fixtures/refinements/pilliroo-11.json`).

## Otsus

1. **Agent töötab Claude Managed Agentsis** (Anthropic haldab tsüklit; meie koodis on ainult sessiooni juhtimine). Agent ja keskkond luuakse üks kord (`pnpm --filter @roofit/api ai:setup`), sessioon iga täpsustuse jaoks. Mudel `claude-opus-5-5`.
2. **Agendil pole liivakasti tööriistu.** Keskkonnal pole võrku, pakette ega MCP-servereid. Agent näeb pilte, mis talle saadetakse, ja vastab kahe kohandatud tööriistaga, mis jooksevad meie API-protsessis:
   - `zoom_image`: teravam väljalõige ortofotost, kuni 8 korda sessioonis;
   - `submit_refinement`: kontrollitud vastus (zod). Vead lähevad agendile tagasi parandamiseks.
3. **Pilt:** Maa- ja Ruumiameti WMS `EESTIFOTO` EPSG:3301-s (avaandmed, viide „Maa- ja Ruumiamet“).
   - Pildi piksel on lineaarne L-EST97 meetritega, nii et agendi kast (pikslites) muutub otse mudeli polügooniks.
   - Agent saab kaks pilti, puhta ja mudeli joontega, mõlemal pikslijoonlaud.
   - Agent hindab ka foto nihet mudeli suhtes (`imageOffsetPx`). Ortofoto kaldub ning LOD2 ja foto on eri aastatest.
3a. **Kõrgusmudel (AI-1.1):** kolmas pilt on Maa- ja Ruumiameti `nDSM` (kõrgus maapinnast, 1 m piksel, alusandmed 2020–2023) samas raamis, koos legendiga. Esimene päris jooks pidas tumedat maapinda ja sinist ristkülikut maapinnal katuseks ja katuseaknaks. Kõrgusmudeliga tunneb agent maapinna ära ja leiab kõrged puud, mis varjutavad tahke. Kui kiht ei vasta, jätkab agent ilma selleta.
4. **Varjurežiim:** ettepanekud salvestatakse tabelisse `roof_refinements`; mõõtmine ja paigutus ei muutu.
   - Admin-vaade näitab ettepanekuid plaanil ja „paigutuse mõju“ (paneelide arv takistustega). See arvutatakse `layoutPanels`-iga ja jäetakse salvestamata.
   - Ettepanekute rakendamine („Rakenda“) tuleb hiljem eraldi otsusena, kui täpsus on kontrollitud (INT-4).
5. **Käivitus:** `AI_REFINEMENT=off | manual | auto`, vaikimisi `off`.
   - `manual`: töötaja vajutab „Käivita AI-ülevaade“.
   - `auto`: pärast iga mõõtmist (`measure-roof` → `refine-roof`).
   - Üks katse, korduskatseid ei tehta (korduskatse maksaks sama palju).
   - Igal sessioonil on hinnalagi `AI_BUDGET_CENTS` (vaikimisi $3) ja ajalimiit `AI_TIMEOUT_SECONDS` (vaikimisi 600 s).

## Andmekaitse

Anthropicule saadetakse ainult avalikud andmed:
- ortofoto;
- katuse geomeetria (LOD2-st);
- päringu ja täpsustuse UUID sessiooni metaandmetes.

Aadressi, nime ega kontaktandmeid ei saadeta (test `refinements.test.ts` kontrollib seda).

Järeldus andmeteabe jaoks: Anthropic on alamtöötleja. Mudel võib töötada väljaspool EL-i, sest Managed Agents pakub ainult `us` / `global` järeldusasukohta. AI-2-s (kliendi fotod) on fotod isikuandmed, ja see vajab enne käivitamist eraldi nõusolekut ja privaatsustingimuste muudatust.

## AI-2: kliendi fotod (2026-11-21)

Kasutaja otsus: kliendi fotod aitavad mudelit täpsustada. Fotode lisamine on kliendile vabatahtlik. Fotosid kasutab AI-agent, mitte töötaja.

1. **Kus:** kliendi staatuse lehel on vabatahtlik samm „Lisa fotod oma katusest“ (kui päring on mõõdetud või läheb käsitsi mõõtmisele). Päringu kohta saab lisada kuni 10 fotot, igaüks kuni 10 MB. Leping CC-7.
2. **Nõusolek:** fotod on isikuandmed. Ilma linnukeseta neid ei saadeta. Nõusoleku tekst nimetab Roofiti, AI-assistendi (Anthropic), eesmärgi ja kustutamise aja. Rida `roof_photos` tekib ainult nõusolekuga üleslaadimisel.
3. **Töötlemine:**
   - Brauser kodeerib foto võimaluse korral ümber JPEG-iks (≤ 2048 px). Nii ei lahku EXIF ega GPS seadmest ja iPhone'i HEIC muutub JPEG-iks.
   - Server tuvastab vormingu baitidest, mitte failinimest (JPEG/PNG/WebP/HEIC; SVG jm keeldutakse enne dekodeerimist). Seejärel eemaldab ta sharpiga kõik metaandmed (EXIF, GPS, XMP, ICC), pöörab foto õigetpidi ja vähendab ≤ 1568 px-ni.
   - Faili nime ei salvestata.
   - Valmis-`sharp` ei oska HEVC-HEIC-i avada. Sellise faili korral vastab server 415 ja klient saab juhise salvestada foto JPEG-ina.
4. **Hoidmine:** fotod on salvestuses liidese taga (`PHOTO_STORAGE_DIR`, arenduses kohalik kaust, failid `0600`). Need kustutatakse `RETENTION_MONTHS` pärast päringu loomist (API teeb seda käivitudes ja kord päevas).
5. **Agent:** `refine-roof` saadab agendile kuni 4 uusimat fotot pildina pärast mudeli teksti ja salvestab nende ID-d (`RoofRefinement.photoIds`). Süsteemiviip selgitab:
   - fotod on lisatõend, mitte kaart;
   - asukoha otsustab ortofoto, olemasolu otsustab foto;
   - inimesi, numbrimärke ega loetavat teksti ei kirjeldata.
   Pärast muutmist tuleb `ai:setup` uuesti käivitada.
6. **Automaatne käivitus (`AI_REFINEMENT=auto`):** üleslaadimine käivitab täpsustuse, kui mõõtmine on valmis ja ükski täpsustus ei käi. Fotod, mis tulid agendi töö ajal, käivitavad töö lõpus uue täpsustuse. `manual` režiimis käivitab töötaja.

Andmekaitse: Anthropicule lähevad nüüd ka kliendi fotod (ainult pikslid, ilma metaandmete ja failinimeta). Aadressi, nime ja kontakti endiselt ei saadeta (test `photos.test.ts`). Enne tootmist tuleb privaatsustingimustesse lisada fotode punkt (`NEXT_PUBLIC_PRIVACY_URL`).

## Tagajärjed

- (+) Puuduvad takistused ja valed tahud leitakse enne töötaja kohalesõitu. Iga ettepaneku juures on tõendus ja kindlus.
- (+) Leping (CC-6) on lisav. Kliendivoog ei muutu.
- (−) Hind: päris sessiooni hinda pole veel mõõdetud (2 pilti + kuni 8 suumi). Hinnalagi on $3 sessiooni kohta ja tegelik hind salvestatakse (`costUsd`).
- (−) Sõltuvus beeta-API-st (`managed-agents-2026-04-01`), SDK `@anthropic-ai/sdk` 1.6.0.
- (−) Pildi tekstid (tahkude ID-d, joonlaud) joonistatakse SVG-tekstina (sharp/librsvg). Serveris peab olema font, Dockeris nt `fonts-dejavu-core`.
- Täpsust pole veel mõõdetud. Enne „Rakenda“ nuppu tuleb INT-4 võrdlusandmetega kontrollida, kui palju ettepanekutest on õiged.
