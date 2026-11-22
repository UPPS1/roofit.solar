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

Skript loob ressursigruppi hallatud identiteedi `roofit-github`, lisab sellele mõlemad GitHubi OIDC tunnuse vormid keskkonna `staging` jaoks: tavavormi (`repo:UPPS1/roofit.solar:environment:staging`) ja muutmatu vormi, mis sisaldab omaniku ja repo numbrilisi ID-sid. See on vajalik pärast GitHubi muutmatute OIDC subjekti claim'ide sisselülitamist või repo loomist peale 2026-07-15. Skript annab ressursigrupis rollid Contributor ja Role Based Access Control Administrator ning seab GitHubis keskkonna `staging`, muutujad (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `ACR_NAME`, `SEED_ADMIN_EMAIL`) ja saladused (`POSTGRES_ADMIN_PASSWORD`, `SEED_ADMIN_PASSWORD`). Rakenduse registreerimist Entra ID-s pole vaja (ülikooli kataloog seda sageli ei luba) ega Azure'i parooli GitHubis.

## 4. Kustutamine

```bash
az group delete --name roofit-solar-staging --yes
```
