# Kujundus — roofit.solar frontend

Lühike stiilijuhend kõigile FE-agentidele. Tokenid on failis `apps/web/src/app/globals.css`, komponendid `apps/web/src/components/ui/`, näidisleht `/dev/ui` (`pnpm dev:web`, ainult arenduses).

## Eeskujud

- **Roofit.Solar** (bränd): grafiit ja valge, **oranž rõhuvärv** (punkt logos, nooled linkides), puhas groteskkiri, kandilised nupud.
- **Talsinki** (arenduse veebileht, 3D-vaate paigutus): soe kreemjas taust, peenikesed jooned, suur kaldkirjas serif-pealkiri, sildid monospace-kirjas, tabel õhukeste reajoontega. **3D-vaade (FE-6) järgib seda paigutust:** vasakul filtripaneel (ümardatud paneel), keskel 3D-mudel, paremal tabel (tahud, paigutus). Pealkirja asemel on aadress, filtrite asemel kihid ja paigutuse parameetrid.

Me ei kopeeri kumbagi lehte. Võtame suuna: rahulik, materjalikeskne, palju õhku, numbrid on tähtsad.

## Tokenid

| Token | Väärtus | Kasutus |
|---|---|---|
| `paper` | #F1F0E6 | lehe taust |
| `surface` | #FAF9F4 | paneelid, väljad |
| `ink` / `ink-muted` | #161616 / #6B6A63 | tekst / sildid, abitekst |
| `line` | #D6D4C8 | reajooned, väljade piirjooned |
| `graphite` | #2B2D2F | põhinupp, tumedad pinnad |
| `accent` | #EE7623 | Roofiti oranž: lingid, fookus, esiletõst, valitud tahk |
| `success` · `warning` · `danger` · `info` | | olekud (Badge, teated) |

Kirjad: `font-sans` Inter Tight (tekst), `font-display` Instrument Serif (suured pealkirjad, sageli kaldkirjas), `font-mono` IBM Plex Mono (sildid, filtrid, väikesed numbrid). Numbrite tabelites: klass `tabular`.

## Reeglid

- Nupud on kandilised. Põhitoiming `primary` (grafiit), esiletõst `accent` (oranž), muu `secondary`/`ghost`. Link noolega: `variant="link"`, `trailingArrow`.
- Paneelid: `Card` (ümardus `rounded-panel`, 1 px joon). Tabelid: ainult horisontaalsed jooned, numbrid paremale joondatud.
- Värv ei ole ainus tähendus (värvipimedus): olek = värv + tekst; kaardil servatüüp = värv + joonestiil.
- Kõik tekstid `messages/et/*.json`-is, numbrid `src/lib/format.ts` kaudu (koma kümnendmärgina).
- Vähemalt AA kontrast. `accent` (#EE7623) taustal on tekst `ink` (6,3:1), mitte valge (2,9:1). Oranž tekst `paper` taustal: väikeses kirjas `accent-strong` (#B04E0C, 6,7:1), `accent` ainult ikoonide ja suure kirja jaoks.
