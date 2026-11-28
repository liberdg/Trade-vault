# Broker Connection Center — Audit & Implementation Report

## Diagnostic préalable

| Fournisseur | Avant | Réalité code |
|-------------|-------|--------------|
| MT5 | BRIDGE REQUIRED | Probe `/health` + sync adapter si bridge up |
| MT4 | BRIDGE REQUIRED | Env MT4 dédiés (corrigé) |
| Deriv | REAL ADAPTER | PAT + OTP WS + account-data |
| Exness | BRIDGE REQUIRED | Via MT5 bridge uniquement |
| Binance | PENDING | **Adaptateur read-only ajouté** (clés serveur) |
| Bybit | PENDING | **Adaptateur read-only ajouté** (clés serveur) |
| cTrader | PENDING | Toujours sans adaptateur OAuth vérifié |
| OANDA | REAL ADAPTER | Status + sync + orders + close-all |

## Tableau final

| Fournisseur | Adaptateur | Authentification | Comptes | Synchronisation | Statut |
|-------------|------------|------------------|---------|-----------------|--------|
| MT5 | Oui (bridge) | Bearer bridge | Via health/account | Balance/positions si bridge | PARTIALLY IMPLEMENTED · BLOCKED sans bridge |
| MT4 | Oui (bridge séparé) | Bearer bridge | Via health/account | Idem | PARTIALLY IMPLEMENTED · BLOCKED sans bridge |
| Deriv | Routes OTP dédiées | PAT + App ID | Discovery multi-comptes | Balance/portfolio/statement | IMPLEMENTED · BLOCKED sans token |
| Exness | MT5 bridge path | Bridge | Via MT5 | Via MT5 | PARTIALLY IMPLEMENTED · NOT SUPPORTED official API |
| Binance | `BinanceAdapter` | HMAC API key | Spot USDT reporting | Wallet spot | IMPLEMENTED · BLOCKED sans clés · TESTED unit (sign) |
| Bybit | `BybitAdapter` | HMAC API key | Unified wallet | Wallet | IMPLEMENTED · BLOCKED sans clés · TESTED unit (sign) |
| cTrader | Non | — | — | — | NOT SUPPORTED / BLOCKED |
| OANDA | `OandaAdapter` | Token serveur | Account ID env | Summary/positions/orders | IMPLEMENTED · BLOCKED sans clés |

**Aucune connexion live OPERATIONAL dans cet environnement** : `.env.local` sans credentials.

## Livrables cette itération
- `/api/broker/diagnose`
- Adaptateurs Binance / Bybit read-only
- Statuts UI dérivés du backend (`lib/broker/status.ts`)
- Snapshots multi-comptes + séparation Demo/Live
- Journal d’événements IndexedDB (sans secrets)
- Rename / remove association (sans toucher le compte broker)
- Protocole bridge MT documenté
- Formulaires / actions Diagnose, Synchronize, Connect réels

## Tests
Exécuter `npm test`. Couverture ajoutée : status mapping, exchange HMAC, registry adapters.
