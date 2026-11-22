#!/usr/bin/env bash
# One-time setup so that GitHub Actions deploys staging on every push to main (INT-5.2).
# Run after the first deploy.sh, in the same shell (it reads the passwords from $SECRETS_FILE).
# Needs: az (Owner on the subscription), gh (logged in, admin on the repo).
#
#   deploy/azure/setup-github.sh
#
# GitHub signs in to Azure with OIDC through a user-assigned managed identity in the resource group,
# so no app registration in the directory (Entra ID) and no stored Azure password are needed.
set -euo pipefail

RG="${AZURE_RESOURCE_GROUP:-roofit-solar-staging}"
REPO="${GITHUB_REPO:-UPPS1/roofit.solar}"
LOCATION="${AZURE_LOCATION:-swedencentral}"
ACR_NAME="${ACR_NAME:-roofitsolarstg2611}"
SEED_ADMIN_EMAIL="${SEED_ADMIN_EMAIL:-admin@roofit.solar}"
SECRETS_FILE="${SECRETS_FILE:-$HOME/.roofit-azure-$RG.env}"
IDENTITY=roofit-github

[ -f "$SECRETS_FILE" ] || { echo "missing $SECRETS_FILE: run deploy/azure/deploy.sh first (same shell)"; exit 1; }
. "$SECRETS_FILE"
az group show --name "$RG" --output none

SUB="$(az account show --query id --output tsv)"
TENANT="$(az account show --query tenantId --output tsv)"
SCOPE="/subscriptions/$SUB/resourceGroups/$RG"

echo "==> managed identity $IDENTITY"
az identity create --resource-group "$RG" --name "$IDENTITY" --location "$LOCATION" --output none
CLIENT_ID="$(az identity show -g "$RG" -n "$IDENTITY" --query clientId -o tsv)"
PRINCIPAL_ID="$(az identity show -g "$RG" -n "$IDENTITY" --query principalId -o tsv)"

if ! az identity federated-credential show -g "$RG" --identity-name "$IDENTITY" --name github-staging --output none 2>/dev/null; then
  az identity federated-credential create -g "$RG" --identity-name "$IDENTITY" --name github-staging \
    --issuer https://token.actions.githubusercontent.com \
    --subject "repo:$REPO:environment:staging" \
    --audiences api://AzureADTokenExchange --output none
fi

REPO_INFO="$(gh api "repos/$REPO" --jq '[.owner.login, .owner.id, .name, .id] | @tsv')"
IFS=$'\t' read -r OWNER OWNER_ID REPO_NAME REPO_ID <<<"$REPO_INFO"
IMMUTABLE_SUBJECT="repo:${OWNER}@${OWNER_ID}/${REPO_NAME}@${REPO_ID}:environment:staging"

ensure_federated_subject() {
  local name="$1"
  local subject="$2"

  if az identity federated-credential show -g "$RG" --identity-name "$IDENTITY" --name "$name" --output none 2>/dev/null; then
    local current_subject
    current_subject="$(az identity federated-credential show -g "$RG" --identity-name "$IDENTITY" --name "$name" --query subject --output tsv)"
    if [ "$current_subject" != "$subject" ]; then
      az identity federated-credential update -g "$RG" --identity-name "$IDENTITY" --name "$name" \
        --issuer https://token.actions.githubusercontent.com \
        --subject "$subject" \
        --audiences api://AzureADTokenExchange --output none
    fi
  else
    az identity federated-credential create -g "$RG" --identity-name "$IDENTITY" --name "$name" \
      --issuer https://token.actions.githubusercontent.com \
      --subject "$subject" \
      --audiences api://AzureADTokenExchange --output none
  fi
}

# New and transferred repositories use immutable OIDC subjects containing owner/repo IDs.
# Keep the legacy subject for repositories that have immutable subjects disabled.
ensure_federated_subject github-staging-immutable "$IMMUTABLE_SUBJECT"

echo "==> roles on $RG"
# Contributor: deploy resources and push images. RBAC Administrator: the Bicep keeps the AcrPull assignment.
for role in Contributor "Role Based Access Control Administrator"; do
  for i in 1 2 3 4 5 6; do  # a new identity takes a moment to appear for role assignments
    az role assignment create --assignee-object-id "$PRINCIPAL_ID" --assignee-principal-type ServicePrincipal \
      --role "$role" --scope "$SCOPE" --output none && break
    sleep 10
  done
done

echo "==> GitHub $REPO (environment staging, variables, secrets)"
gh api --method PUT "repos/$REPO/environments/staging" --silent
gh variable set AZURE_CLIENT_ID --repo "$REPO" --body "$CLIENT_ID"
gh variable set AZURE_TENANT_ID --repo "$REPO" --body "$TENANT"
gh variable set AZURE_SUBSCRIPTION_ID --repo "$REPO" --body "$SUB"
gh variable set AZURE_RESOURCE_GROUP --repo "$REPO" --body "$RG"
gh variable set AZURE_LOCATION --repo "$REPO" --body "$LOCATION"
gh variable set ACR_NAME --repo "$REPO" --body "$ACR_NAME"
gh variable set SEED_ADMIN_EMAIL --repo "$REPO" --body "$SEED_ADMIN_EMAIL"
gh secret set POSTGRES_ADMIN_PASSWORD --repo "$REPO" --env staging --body "$POSTGRES_ADMIN_PASSWORD"
gh secret set SEED_ADMIN_PASSWORD --repo "$REPO" --env staging --body "$SEED_ADMIN_PASSWORD"

echo
echo "Done. Every push to main now deploys staging (Actions → \"Deploy (Azure staging)\", also Run workflow)."
