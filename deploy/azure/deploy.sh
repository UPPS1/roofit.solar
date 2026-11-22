#!/usr/bin/env bash
# Deploy roofit.solar staging to Azure (INT-5.2). Needs: az (logged in), git, openssl; docker optional
# (without it the images are built in the registry with ACR Tasks, e.g. in Azure Cloud Shell).
#
#   AZURE_SUBSCRIPTION="calendar" deploy/azure/deploy.sh
#
# Settings (environment variables, all optional except the subscription):
#   AZURE_SUBSCRIPTION   subscription name or id
#   AZURE_RESOURCE_GROUP resource group (created if missing)      default: roofit-solar-staging
#   AZURE_LOCATION       region                                    default: swedencentral
#   ACR_NAME             globally unique registry name             default: roofitsolarstg2611
#   PREFIX               resource name prefix                      default: roofit
#   SEED_ADMIN_EMAIL     admin login for /admin                    default: admin@roofit.solar
#   POSTGRES_ADMIN_PASSWORD, SEED_ADMIN_PASSWORD
#                        generated on the first run and kept in $SECRETS_FILE (outside the repo)
#   IMAGE_TAG            default: current git commit
#   API_DOCKERFILE, WEB_DOCKERFILE, DOCKER_BUILD_FLAGS   build overrides (e.g. behind a proxy)
set -euo pipefail

: "${AZURE_SUBSCRIPTION:?set AZURE_SUBSCRIPTION (name or id)}"
RG="${AZURE_RESOURCE_GROUP:-roofit-solar-staging}"
LOCATION="${AZURE_LOCATION:-swedencentral}"
ACR_NAME="${ACR_NAME:-roofitsolarstg2611}"
PREFIX="${PREFIX:-roofit}"
SEED_ADMIN_EMAIL="${SEED_ADMIN_EMAIL:-admin@roofit.solar}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TAG="${IMAGE_TAG:-$(git -C "$ROOT" rev-parse --short=12 HEAD)}"
API_DOCKERFILE="${API_DOCKERFILE:-$ROOT/deploy/docker/api.Dockerfile}"
WEB_DOCKERFILE="${WEB_DOCKERFILE:-$ROOT/deploy/docker/web.Dockerfile}"
SECRETS_FILE="${SECRETS_FILE:-$HOME/.roofit-azure-$RG.env}"

# Secrets: environment wins, then the secrets file, then generate (letters and digits: they go into a URL).
gen() { openssl rand -hex 16; }
[ -f "$SECRETS_FILE" ] && . "$SECRETS_FILE"
POSTGRES_ADMIN_PASSWORD="${POSTGRES_ADMIN_PASSWORD:-Pg$(gen)}"
SEED_ADMIN_PASSWORD="${SEED_ADMIN_PASSWORD:-Rf$(gen)}"
umask 077
printf 'POSTGRES_ADMIN_PASSWORD=%s\nSEED_ADMIN_PASSWORD=%s\n' "$POSTGRES_ADMIN_PASSWORD" "$SEED_ADMIN_PASSWORD" > "$SECRETS_FILE"

echo "==> subscription $AZURE_SUBSCRIPTION, resource group $RG ($LOCATION)"
az account set --subscription "$AZURE_SUBSCRIPTION"
for ns in Microsoft.App Microsoft.ContainerRegistry Microsoft.DBforPostgreSQL Microsoft.OperationalInsights Microsoft.ManagedIdentity; do
  # a CI identity scoped to the resource group may not register providers; they are set up by then
  az provider register --namespace "$ns" --wait --output none 2>/dev/null || echo "   (could not register $ns, continuing)"
done
az group create --name "$RG" --location "$LOCATION" --tags app=roofit.solar env=staging --output none

deploy() {
  az deployment group create --resource-group "$RG" --name "roofit-$1-$(date +%s)" \
    --template-file "$ROOT/deploy/azure/main.bicep" \
    --parameters location="$LOCATION" prefix="$PREFIX" acrName="$ACR_NAME" \
      postgresAdminPassword="$POSTGRES_ADMIN_PASSWORD" seedAdminEmail="$SEED_ADMIN_EMAIL" \
      seedAdminPassword="$SEED_ADMIN_PASSWORD" "${@:2}" \
    --query properties.outputs --output json
}

echo "==> infrastructure (registry, PostgreSQL, Container Apps environment)"
deploy infra deployApps=false > /dev/null
LOGIN_SERVER="$(az acr show --name "$ACR_NAME" --query loginServer --output tsv)"
API_IMAGE="$LOGIN_SERVER/roofit-api:$TAG"
WEB_IMAGE="$LOGIN_SERVER/roofit-web:$TAG"

echo "==> images $TAG"
if docker info > /dev/null 2>&1; then
  az acr login --name "$ACR_NAME"
  # shellcheck disable=SC2086
  docker build ${DOCKER_BUILD_FLAGS:-} -f "$API_DOCKERFILE" -t "$API_IMAGE" "$ROOT"
  # The web container reaches the API by its Container Apps app name (internal ingress).
  # shellcheck disable=SC2086
  docker build ${DOCKER_BUILD_FLAGS:-} -f "$WEB_DOCKERFILE" --build-arg "API_URL=http://$PREFIX-api" -t "$WEB_IMAGE" "$ROOT"
  docker push "$API_IMAGE"
  docker push "$WEB_IMAGE"
else
  # No Docker (e.g. Azure Cloud Shell): build in the registry with ACR Tasks.
  echo "   docker not available, building in Azure Container Registry"
  az acr build --registry "$ACR_NAME" --image "roofit-api:$TAG" --file "$API_DOCKERFILE" "$ROOT" --output none
  az acr build --registry "$ACR_NAME" --image "roofit-web:$TAG" --file "$WEB_DOCKERFILE" \
    --build-arg "API_URL=http://$PREFIX-api" "$ROOT" --output none
fi

echo "==> container apps"
# A custom domain bound by hand (portal or `az containerapp hostname bind`) is not in the Bicep, and the
# deployment would remove it. Pass the web app's current bindings back. Only a web app that does not exist
# yet (first deploy) starts with none; if an existing app cannot be read, stop here rather than unbind.
WEB_APPS="$(az resource list --resource-group "$RG" --resource-type Microsoft.App/containerApps \
  --query "length([?name=='$PREFIX-web'])" --output tsv)"
if [ "$WEB_APPS" = "0" ]; then
  WEB_DOMAINS="[]"
else
  WEB_DOMAINS="$(az resource show --resource-group "$RG" --name "$PREFIX-web" \
    --resource-type Microsoft.App/containerApps \
    --query properties.configuration.ingress.customDomains --output json |
    python3 -c 'import json,sys; t=sys.stdin.read().strip(); print(json.dumps((json.loads(t) if t else None) or []))')"
fi
[ "$WEB_DOMAINS" = "[]" ] ||
  echo "   keeping custom domains: $(echo "$WEB_DOMAINS" | python3 -c 'import json,sys; print(", ".join(d["name"] for d in json.load(sys.stdin)))')"
OUT="$(deploy apps deployApps=true apiImage="$API_IMAGE" webImage="$WEB_IMAGE" webCustomDomains="$WEB_DOMAINS")"
WEB_URL="$(echo "$OUT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["webUrl"]["value"])')"

# LOD2 buildings of all of Estonia: start the import job once (until one run has succeeded).
JOB="$PREFIX-lod2-import"
az config set extension.use_dynamic_install=yes_without_prompt --only-show-errors > /dev/null 2>&1 || true
RUNS="$(az containerapp job execution list --name "$JOB" --resource-group "$RG" \
  --query "length([?properties.status=='Succeeded' || properties.status=='Running'])" --output tsv 2>/dev/null || echo 0)"
if [ "${RUNS:-0}" = "0" ]; then
  echo "==> starting the LOD2 import of all of Estonia (job $JOB, 1-3 h)"
  az containerapp job start --name "$JOB" --resource-group "$RG" --output none
else
  echo "==> LOD2 import already done or running (re-run: az containerapp job start -n $JOB -g $RG)"
fi

echo
echo "Done: $WEB_URL"
echo "Admin: $WEB_URL/admin/login  ($SEED_ADMIN_EMAIL, password in $SECRETS_FILE)"
