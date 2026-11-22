# ADR 0002 — Majutus (staging)

- **Staatus:** accepted (kasutaja palve 22.11.2026: „juuruta MVP Azure'i“)
- **Kuupäev:** 2026-11-22
- **Autor:** Integraator

## Kontekst

MVP koosneb kolmest osast: Next.js veeb (klient + admin), Fastify API koos pg-boss workeriga ja PostgreSQL 16. Brauser räägib ainult veebiga (`/api/*` → API rewrite, [mvp-plan.md](../mvp-plan.md) §4). Vaja on staging-keskkonda, mida Roofiti töötajad saavad proovida. Kasutaja valis pilveks **Azure'i** (olemasolev tellimus „calendar“).

## Otsus

| Osa | Azure'i teenus | Miks |
|---|---|---|
| veeb | Container Apps (`roofit-web`, avalik HTTPS) | konteiner, automaatne TLS ja skaleerimine, tasu kasutuse järgi |
| API + worker | Container Apps (`roofit-api`, ainult sisevõrgus, 1 koopia, `WORKER_INLINE=true`) | sama keskkond; brauser API-t otse ei näe |
| LOD2 import | Container Apps Job (`roofit-lod2-import`, käsitsi käivitus) | sama kujutis kui API |
| andmebaas | Azure Database for PostgreSQL Flexible Server 16, Burstable B1ms | hallatud Postgres, varukoopiad 7 päeva |
| kujutised | Azure Container Registry (Basic) | Container Apps tõmbab hallatud identiteediga (AcrPull), paroole pole |
| logid | Log Analytics | Container Appsi vaikimisi logid |

Piirkond: `swedencentral` (lähim EL-i piirkond, kus Container Apps ja Flexible Server on olemas).

Infra on koodina: [deploy/azure/main.bicep](../../deploy/azure/main.bicep), juurutus [deploy/azure/deploy.sh](../../deploy/azure/deploy.sh) või GitHub Actions ([deploy-azure.yml](../../.github/workflows/deploy-azure.yml), OIDC). Juhend: [deploy/README.md](../../deploy/README.md).

## Päris andmed

| Andmed | Allikas | Seade |
|---|---|---|
| aadressiotsing | Maa- ja Ruumiameti In-ADS | `GEOCODER=inads` |
| hooned ja katused | Maa- ja Ruumiameti LOD2 3D-mudelid, **kogu Eesti** | `BUILDINGS=lod2` |
| aastatoodang | EU PVGIS 5.3 (varu: lihtne tabel) | `PRODUCTION_ESTIMATOR=pvgis` |
| aluskaart | Maa- ja Ruumiameti ortofoto | vaikimisi |

LOD2 laaditakse Container Appsi tööga `roofit-lod2-import` ([import-lod2-estonia.sh](../../deploy/scripts/import-lod2-estonia.sh)): failide nimekiri loetakse geoportaali allalaadimislehelt, iga zip voogedastatakse läbi `unzip`-i otse andmebaasi (lahtipakitult ~6 GB CityGML-i, kettale ei pakita). `deploy.sh` käivitab töö, kuni üks käivitus on õnnestunud; värskendamiseks käivita uuesti (idempotentne). Litsents: Maa- ja Ruumiameti avaandmete litsents, viide „Ehitiste 3D-mudelid: Maa- ja Ruumiamet“.

## Teadlikud lihtsustused (staging, mitte tootmine)

- Postgres on avalikus võrgus, tulemüür lubab ainult Azure'i teenuseid (`0.0.0.0`). Tootmises: VNet + privaatne lõpp-punkt.
- Klientide fotod (`PHOTO_STORAGE_DIR`) on konteineri kettal ja kaovad uue versiooni juurutamisel. Tootmises: Azure Files või Blob Storage.
- Seed käib iga API käivitusega režiimis `SEED_MODE=production`: ainult tooted ja admin; varasemad näidispäringud ja näidistöötajad kustutatakse. **Tooted on lepingu fixture'itest ja märgitud „(ajutine)“** — Roofiti päris tootespetsifikatsioonid on vaja asendada.
- Saladused on Container Appi saladustena, mitte Key Vaultis.

## Hind (hinnang, 2026-11)

Postgres B1ms + 32 GB ~15 €/kuu, Container Apps (2 × 0,5 vCPU, 1 koopia alati üleval) ~15–40 €/kuu sõltuvalt koormusest, ACR Basic ~5 €/kuu, logid paar eurot. Kokku umbes **35–60 €/kuu**. Odavamaks: `webMinReplicas=0`.
