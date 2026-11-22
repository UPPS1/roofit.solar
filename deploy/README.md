# Juurutamine Azure'i (staging)

Otsus ja lihtsustused: [ADR 0002](../docs/decisions/0002-hosting.md). Infra: [azure/main.bicep](azure/main.bicep).

```
deploy/
  docker/api.Dockerfile   API + inline worker; käivitusel prisma migrate deploy (+ seed)
  docker/web.Dockerfile   Next.js; API_URL küpsetatakse ehitamisel /api/* rewrite'i
  azure/main.bicep        ACR, PostgreSQL Flexible Server, Container Apps keskkond ja 2 rakendust
  azure/deploy.sh         kogu juurutus ühe käsuga
  azure/setup-github.sh   GitHub Actionsi ühekordne seadistus
  scripts/                LOD2 import (kogu Eesti) ja tootmise seed, käivituvad API kujutises
```

## 1. Käsitsi juurutus (arendaja masinast)

Vaja: `az` (sisse logitud kasutajaga, kellel on tellimuses Owner), `docker`, `git`, `openssl`.

```bash
az login
AZURE_SUBSCRIPTION="calendar" deploy/azure/deploy.sh
```

Skript loob ressursigrupi `roofit-solar-staging` (kui puudub), registreerib ressursipakkujad, juurutab infra, ehitab ja lükkab kujutised ACR-i ning uuendab rakendused. Esimene kord võtab ~10–15 min (Postgres), hiljem ~5 min. Lõpus prinditakse veebi aadress.

Paroolid (`POSTGRES_ADMIN_PASSWORD`, `SEED_ADMIN_PASSWORD`) genereeritakse esimesel korral ja hoitakse failis `~/.roofit-azure-<grupp>.env` (mitte gitis). Teisest masinast juurutades anna need keskkonnamuutujatena, muidu need vahetatakse.

Seaded (keskkonnamuutujad): `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION` (vaikimisi `swedencentral`), `ACR_NAME` (globaalselt unikaalne), `PREFIX`, `SEED_ADMIN_EMAIL` (vaikimisi `admin@roofit.solar`), `IMAGE_TAG`.

## 2. Mis jookseb

| Rakendus | Kuidas kätte saab |
|---|---|
| `roofit-web` | `https://roofit-web.<keskkonna-domeen>` — avaleht, kliendi voog, `/admin/login` |
| `roofit-api` | ainult sisevõrgus (`http://roofit-api`); brauser käib läbi veebi `/api/*` |
| `roofit-lod2-import` | töö: laadib kogu Eesti LOD2 hooned andmebaasi (1–3 h). `deploy.sh` käivitab selle esimesel korral |
| Postgres | `roofit-pg-<räsi>.postgres.database.azure.com`, andmebaas `roofit` |

Andmed on päris (ADR 0002 „Päris andmed“): In-ADS aadressid, LOD2 hooned, PVGIS. Kuni LOD2 import pole lõppenud, aadressi juures hooneid ei leita.

LOD2 import käsitsi ja selle jälgimine:

```bash
az containerapp job start -n roofit-lod2-import -g roofit-solar-staging
az containerapp job execution list -n roofit-lod2-import -g roofit-solar-staging -o table
```

Logid: Azure Portal → Container Apps → rakendus → *Log stream* või
`az containerapp logs show -g roofit-solar-staging -n roofit-api --follow`.

## 3. Automaatne juurutus (GitHub Actions)

[deploy-azure.yml](../.github/workflows/deploy-azure.yml) juurutab staging'u iga `main`-i push'iga ja käsitsi (Actions → *Deploy (Azure staging)* → *Run workflow*). Töövoog jääb vahele, kuni repo muutuja `AZURE_CLIENT_ID` puudub.

Ühekordne seadistus — käivita **pärast esimest `deploy.sh`-i samas shellis** (Owner-õigustega `az`, repo admin-õigustega `gh`):

```bash
deploy/azure/setup-github.sh
```

Skript loob ressursigruppi hallatud identiteedi `roofit-github`, lisab sellele kaks GitHubi OIDC föderatiivset tunnust (vt allpool), annab ressursigrupis rollid Contributor ja Role Based Access Control Administrator ning seab GitHubis keskkonna `staging`, muutujad (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `ACR_NAME`, `SEED_ADMIN_EMAIL`) ja saladused (`POSTGRES_ADMIN_PASSWORD`, `SEED_ADMIN_PASSWORD`). Rakenduse registreerimist Entra ID-s pole vaja (ülikooli kataloog seda sageli ei luba) ega Azure'i parooli GitHubis.

**Föderatiivsed tunnused.** Azure lubab sisselogimise ainult siis, kui GitHubi tokeni `sub` (subjekt) klapib täpselt mõne identiteedile registreeritud tunnusega. GitHub saadab ühte kahest kujust, seega registreerib skript mõlemad:

| Tunnus | Subjekt | Millal GitHub seda saadab |
|---|---|---|
| `github-staging` | `repo:UPPS1/roofit.solar:environment:staging` | vanemad repod (ainult nimed) |
| `github-staging-ids` | `repo:UPPS1@75800436/roofit.solar@1466465688:environment:staging` | repod, mis on github.com-is loodud, ümber nimetatud või üle viidud alates 2026. aasta keskpaigast (muutumatu subjekt omaniku ja repo ID-ga) — **see repo** |

Skript loeb ID-d `gh api repos/<repo>` kaudu, seega sobib see ka repo ümbernimetamisel või kahvlis. Allikas: [GitHubi muudatuste logi](https://github.blog/changelog/2026-04-23-immutable-subject-claims-for-github-actions-oidc-tokens), [Microsofti juhend](https://learn.microsoft.com/en-us/entra/workload-id/workload-identities-github-immutable-subjects).

**Tõrge `AADSTS700213: No matching federated identity record found`** sammus *azure/login* tähendab, et GitHubi saadetud subjekti pole registreeritud. GitHubi tegelik subjekt on logis tõrketeate juures. Lisa puuduv tunnus Cloud Shellis (või käivita `setup-github.sh` uuesti; olemasolevad tunnused jäetakse vahele):

```bash
az identity federated-credential create -g roofit-solar-staging --identity-name roofit-github \
  --name github-staging-ids --issuer https://token.actions.githubusercontent.com \
  --subject "repo:UPPS1@75800436/roofit.solar@1466465688:environment:staging" \
  --audiences api://AzureADTokenExchange
```

Seejärel GitHubis: Actions → *Deploy (Azure staging)* → ebaõnnestunud käivitus → *Re-run jobs*. Uus tunnus võib hakata kehtima minuti-paari pärast. Teade `auth-type` kohta on järeltõrge, seda võib eirata.

### Oma domeen (nt totally.ee)

Domeen seotakse veebirakendusega käsitsi (portaal või Cloud Shell). `deploy.sh` loeb enne juurutust `roofit-web`-i praegused domeenid ja annab need Bicepile edasi, seega ei kustuta uus juurutus seotud domeeni. Enne seda parandust kustutas iga juurutus domeeni ära, sest Bicep seda ei tundnud. Kui sait vastab ainult Azure'i aadressil ja domeeni TLS-ühendus katkeb, seo domeen uuesti (hallatud sertifikaat jääb keskkonda alles):

```bash
az containerapp env certificate list -g roofit-solar-staging -n roofit-env --managed-certificates-only -o table
az containerapp hostname bind -g roofit-solar-staging -n roofit-web --hostname totally.ee \
  --environment roofit-env --certificate <sertifikaadi nimi esimesest käsust>
```

Uue domeeni jaoks on vaja DNS-kirjeid (A või CNAME ja TXT `asuid.<domeen>`). `az containerapp hostname bind --validation-method HTTP` (või TXT) loob siis ka hallatud sertifikaadi.

## 4. Kustutamine

```bash
az group delete --name roofit-solar-staging --yes
```
