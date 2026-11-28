# MT4 / MT5 Bridge Protocol (SMRT)

MetaTrader cannot be controlled from a browser alone. SMRT expects a **local authenticated bridge** (EA or helper process) that talks to a logged-in terminal.

## Environment

| Variable | Purpose |
|----------|---------|
| `MT5_BRIDGE_URL` | Base URL of the MT5 bridge (e.g. `http://127.0.0.1:8765`) |
| `MT5_BRIDGE_TOKEN` | Bearer pairing token |
| `MT4_BRIDGE_URL` | Base URL of the **separate** MT4 bridge |
| `MT4_BRIDGE_TOKEN` | Bearer pairing token for MT4 |

MT4 and MT5 use **distinct** env vars. Exness MT accounts should use the MT5 bridge path until an eligible Exness API is verified.

## Required endpoints

All requests: `Authorization: Bearer <token>`, `Accept: application/json`.

### `GET /health`
```json
{
  "connected": true,
  "accountId": "12345678",
  "server": "Broker-Server",
  "currency": "USD",
  "balance": 10000.0,
  "message": "optional"
}
```
`connected=false` or missing `accountId` ⇒ SMRT reports disconnected / bridge offline.

### `GET /account` (preferred for sync)
```json
{
  "accountId": "12345678",
  "currency": "USD",
  "balance": 10000.0,
  "equity": 10050.0,
  "margin": 200.0,
  "freeMargin": 9850.0,
  "marginLevel": 5025.0,
  "leverage": 100,
  "profit": 50.0
}
```

### `GET /positions` (optional, capability `positions`)
```json
{
  "positions": [
    {
      "ticket": 1,
      "symbol": "EURUSD",
      "type": "BUY",
      "volume": 0.1,
      "priceOpen": 1.08,
      "priceCurrent": 1.081,
      "sl": 1.07,
      "tp": 1.09,
      "profit": 10.0
    }
  ]
}
```

## Security
- Bind the bridge to localhost unless you terminate TLS and firewall deliberately.
- Rotate pairing tokens; never commit them.
- SMRT never invents bridge balances when `/health` or `/account` fails.
