# Juurutamine Azure'i (staging)

Otsus ja lihtsustused: [ADR 0002](../docs/decisions/0002-hosting.md). Infra: [azure/main.bicep](azure/main.bicep).

```
deploy/
  docker/api.Dockerfile   API + inline worker; käivitusel prisma migrate deploy (+ seed)
  docker/web.Dockerfile   Next.js; API_URL küpsetatakse ehitamisel /api/* rewrite'i
  azure/main.bicep        ACR, PostgreSQL Flexible Server, Container Apps keskkond ja 2 rakendust
  azure/deploy.sh         kogu juurutus ühe käsuga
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
| Postgres | `roofit-pg-<räsi>.postgres.database.azure.com`, andmebaas `roofit` |

Logid: Azure Portal → Container Apps → rakendus → *Log stream* või
`az containerapp logs show -g roofit-solar-staging -n roofit-api --follow`.

## 3. Automaatne juurutus (GitHub Actions)

[deploy-azure.yml](../.github/workflows/deploy-azure.yml) käivitub `main`-i push'il ja käsitsi (*Run workflow*), kui repo muutuja `AZURE_CLIENT_ID` on seatud. Ühekordne seadistus (Owner-õigustega `az` ja `gh`):

```bash
RG=roofit-solar-staging; REPO=UPPS1/roofit.solar
SUB=$(az account show --query id -o tsv); TENANT=$(az account show --query tenantId -o tsv)
APP=$(az ad app create --display-name roofit-solar-github --query appId -o tsv)
az ad sp create --id "$APP"
az ad app federated-credential create --id "$APP" --parameters "{\"name\":\"staging\",\"issuer\":\"https://token.actions.githubusercontent.com\",\"subject\":\"repo:$REPO:environment:staging\",\"audiences\":[\"api://AzureADTokenExchange\"]}"
az role assignment create --assignee "$APP" --role Contributor --scope "/subscriptions/$SUB/resourceGroups/$RG"
az role assignment create --assignee "$APP" --role "Role Based Access Control Administrator" --scope "/subscriptions/$SUB/resourceGroups/$RG"
gh api -X PUT "repos/$REPO/environments/staging"
for kv in AZURE_CLIENT_ID=$APP AZURE_TENANT_ID=$TENANT AZURE_SUBSCRIPTION_ID=$SUB AZURE_RESOURCE_GROUP=$RG AZURE_LOCATION=swedencentral ACR_NAME=roofitsolarstg2611 SEED_ADMIN_EMAIL=admin@roofit.solar; do gh variable set "${kv%%=*}" --repo "$REPO" --body "${kv#*=}"; done
. ~/.roofit-azure-$RG.env
gh secret set POSTGRES_ADMIN_PASSWORD --repo "$REPO" --env staging --body "$POSTGRES_ADMIN_PASSWORD"
gh secret set SEED_ADMIN_PASSWORD --repo "$REPO" --env staging --body "$SEED_ADMIN_PASSWORD"
```

## 4. Kustutamine

```bash
az group delete --name roofit-solar-staging --yes
```
