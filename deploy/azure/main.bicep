// roofit.solar staging on Azure (INT-5.2, ADR 0002).
// Container Apps (web + api with the inline pg-boss worker + LOD2 import job), Azure Database for
// PostgreSQL Flexible Server, Azure Container Registry, Log Analytics.
// Real data only: In-ADS address search, Land Board LOD2 buildings (imported by the job), PVGIS.
//
// Two passes (deploy/azure/deploy.sh, .github/workflows/deploy-azure.yml):
//   1. deployApps=false: registry, database, environment (images do not exist yet)
//   2. deployApps=true:  the two container apps with the pushed image tags
targetScope = 'resourceGroup'

@description('Azure region for all resources.')
param location string = resourceGroup().location

@description('Name prefix for the resources.')
param prefix string = 'roofit'

@description('Globally unique container registry name (5-50 lowercase letters and digits).')
param acrName string

@description('PostgreSQL administrator password (letters and digits only: it goes into a URL).')
@secure()
param postgresAdminPassword string

@description('Admin user created by the seed (login to /admin).')
param seedAdminEmail string

@secure()
param seedAdminPassword string

@description('Create the container apps. False on the first pass, before the images exist.')
param deployApps bool = false

@description('Full image reference of the API, e.g. myacr.azurecr.io/roofit-api:sha.')
param apiImage string = ''

@description('Full image reference of the web app.')
param webImage string = ''

@description('Seed on API start: production = products + admin only (removes demo data), demo = all fixtures, none.')
@allowed(['production', 'demo', 'none'])
param seedMode string = 'production'

@description('Address search: inads = Land Board In-ADS (real), fixture = demo addresses.')
@allowed(['inads', 'fixture'])
param geocoder string = 'inads'

@description('Buildings and roofs: lod2 = imported Land Board 3D models (real), fixture = demo buildings.')
@allowed(['lod2', 'fixture'])
param buildings string = 'lod2'


@description('Web replicas kept warm (0 = scale to zero, cold start of a few seconds).')
param webMinReplicas int = 1

@description('Custom domains of the web app ({ name, certificateId, bindingType }). deploy.sh passes the bindings the app already has, so a redeploy keeps a domain that was bound by hand (e.g. totally.ee).')
param webCustomDomains array = []

var apiName = '${prefix}-api'
var webName = '${prefix}-web'
var pgServerName = '${prefix}-pg-${uniqueString(resourceGroup().id)}'
var pgAdmin = 'roofitadmin'
var pgDatabase = 'roofit'
var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${prefix}-logs'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource acr 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: acrName
  location: location
  sku: { name: 'Basic' }
  properties: { adminUserEnabled: false }
}

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${prefix}-apps'
  location: location
}

resource acrPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(acr.id, identity.id, acrPullRoleId)
  scope: acr
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource pg 'Microsoft.DBforPostgreSQL/flexibleServers@2023-12-01-preview' = {
  name: pgServerName
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: pgAdmin
    administratorLoginPassword: postgresAdminPassword
    storage: { storageSizeGB: 32, autoGrow: 'Enabled' }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
    network: { publicNetworkAccess: 'Enabled' }
  }
}

resource pgDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2023-12-01-preview' = {
  parent: pg
  name: pgDatabase
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

// Staging: only Azure services (the Container Apps outbound IPs) may connect.
resource pgAzure 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2023-12-01-preview' = {
  parent: pg
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
}

resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${prefix}-env'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

var webOrigin = 'https://${webName}.${env.properties.defaultDomain}'
var databaseUrl = 'postgresql://${pgAdmin}:${postgresAdminPassword}@${pg.properties.fullyQualifiedDomainName}:5432/${pgDatabase}?sslmode=require'
var registries = [{ server: acr.properties.loginServer, identity: identity.id }]

// API + inline worker. Internal ingress only: the browser reaches it through the web app's /api/* rewrite.
// One replica: pg-boss runs in this process and photos are on local disk (staging).
resource api 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: apiName
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }
  dependsOn: [acrPull, pgDb, pgAzure]
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: { external: false, targetPort: 4000, transport: 'http', allowInsecure: true }
      registries: registries
      secrets: [
        { name: 'database-url', value: databaseUrl }
        { name: 'seed-admin-password', value: seedAdminPassword }
      ]
    }
    template: {
      containers: [
        {
          name: 'api'
          image: apiImage
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'NODE_ENV', value: 'production' }
            { name: 'PORT', value: '4000' }
            { name: 'LOG_LEVEL', value: 'info' }
            { name: 'WEB_ORIGIN', value: webOrigin }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
            { name: 'WORKER_INLINE', value: 'true' }
            { name: 'GEOCODER', value: geocoder }
            { name: 'BUILDINGS', value: buildings }
            { name: 'PRODUCTION_ESTIMATOR', value: 'pvgis' }
            { name: 'PUBLIC_SUMMARY_ENABLED', value: 'true' }
            { name: 'RUN_MIGRATIONS', value: 'true' }
            { name: 'SEED_MODE', value: seedMode }
            { name: 'SEED_ADMIN_EMAIL', value: seedAdminEmail }
            { name: 'SEED_ADMIN_PASSWORD', secretRef: 'seed-admin-password' }
          ]
          probes: [
            {
              type: 'Startup'
              httpGet: { path: '/health', port: 4000 }
              periodSeconds: 5
              failureThreshold: 60
            }
            {
              type: 'Liveness'
              httpGet: { path: '/health', port: 4000 }
              periodSeconds: 30
            }
          ]
        }
      ]
      scale: { minReplicas: 1, maxReplicas: 1 }
    }
  }
}

resource web 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: webName
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }
  dependsOn: [acrPull]
  properties: {
    managedEnvironmentId: env.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: { external: true, targetPort: 3000, transport: 'auto', customDomains: webCustomDomains }
      registries: registries
    }
    template: {
      containers: [
        {
          name: 'web'
          image: webImage
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [{ name: 'NODE_ENV', value: 'production' }]
        }
      ]
      scale: {
        minReplicas: webMinReplicas
        maxReplicas: 3
        rules: [{ name: 'http', http: { metadata: { concurrentRequests: '50' } } }]
      }
    }
  }
}

// LOD2 import of all of Estonia (deploy/scripts/import-lod2-estonia.sh). Manual trigger: deploy.sh
// starts it once when it has never succeeded; re-run any time to refresh (idempotent).
resource lod2Job 'Microsoft.App/jobs@2024-03-01' = if (deployApps) {
  name: '${prefix}-lod2-import'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }
  dependsOn: [acrPull, pgDb, pgAzure]
  properties: {
    environmentId: env.id
    configuration: {
      triggerType: 'Manual'
      replicaTimeout: 21600
      replicaRetryLimit: 0
      manualTriggerConfig: { parallelism: 1, replicaCompletionCount: 1 }
      registries: registries
      secrets: [{ name: 'database-url', value: databaseUrl }]
    }
    template: {
      containers: [
        {
          name: 'import'
          image: apiImage
          command: ['/usr/local/bin/import-lod2-estonia.sh']
          resources: { cpu: json('1.0'), memory: '2Gi' }
          env: [
            { name: 'NODE_ENV', value: 'production' }
            { name: 'DATABASE_URL', secretRef: 'database-url' }
          ]
        }
      ]
    }
  }
}

output acrLoginServer string = acr.properties.loginServer
output apiInternalUrl string = 'http://${apiName}'
output webUrl string = webOrigin
output postgresHost string = pg.properties.fullyQualifiedDomainName
