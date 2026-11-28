import { createHmac } from 'crypto'

export function binanceSignedQuery(params: Record<string, string | number>, secret: string): string {
  const query = Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&')
  const signature = createHmac('sha256', secret).update(query).digest('hex')
  return `${query}&signature=${signature}`
}

export function bybitSign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex')
}
