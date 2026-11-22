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

echo "==> managed identity $IDENTITY (OIDC federated credentials)"
az identity create --resource-group "$RG" --name "$IDENTITY" --location "$LOCATION" --output none
CLIENT_ID="$(az identity show -g "$RG" -n "$IDENTITY" --query clientId -o tsv)"
PRINCIPAL_ID="$(az identity show -g "$RG" -n "$IDENTITY" --query principalId -o tsv)"

add_federated_credential() {  # name subject (skips one that already exists)
  az identity federated-credential show -g "$RG" --identity-name "$IDENTITY" --name "$1" --output none 2>/dev/null && return
  az identity federated-credential create -g "$RG" --identity-name "$IDENTITY" --name "$1" \
    --issuer https://token.actions.githubusercontent.com \
    --subject "$2" \
    --audiences api://AzureADTokenExchange --output none
}

# GitHub sends one of two subject formats; Azure matches the subject exactly, so register both.
# Repos created, renamed or transferred on github.com since mid-2026 get the immutable format with
# the owner and repo IDs, e.g. repo:UPPS1@75800436/roofit.solar@1466465688:environment:staging
# (this repo). Older repos keep the name-only format unless they opt in.
REPO_IDS="$(gh api "repos/$REPO" --jq '"\(.owner.login)@\(.owner.id)/\(.name)@\(.id)"')"
add_federated_credential github-staging "repo:$REPO:environment:staging"
add_federated_credential github-staging-ids "repo:$REPO_IDS:environment:staging"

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
