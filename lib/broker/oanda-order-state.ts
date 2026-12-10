export type OandaOrderState = 'submitted' | 'accepted' | 'filled' | 'canceled' | 'rejected' | 'uncertain'

/**
 * Classify an OANDA v20 order-create response from its transaction set.
 * Only an orderFillTransaction counts as a broker-confirmed fill.
 */
export function classifyOandaOrderResult(result: Record<string, unknown> | null | undefined): OandaOrderState {
  if (!result || typeof result !== 'object') return 'uncertain'
  if (result.orderRejectTransaction) return 'rejected'
  if (result.orderFillTransaction) return 'filled'
  if (result.orderCancelTransaction) return 'canceled'
  if (result.orderCreateTransaction) return 'accepted'
  return 'uncertain'
}

/** Maps an OANDA order `state` (GET /orders/{id}) to the local status vocabulary. */
export function classifyOandaOrderState(state: unknown): OandaOrderState {
  switch (state) {
    case 'FILLED': return 'filled'
    case 'CANCELLED': return 'canceled'
    case 'PENDING':
    case 'TRIGGERED': return 'accepted'
    default: return 'uncertain'
  }
}

/** True when a price timestamp is recent enough to size and validate an order against. */
export function isPriceFresh(time: unknown, nowMs: number, maxAgeMs = 60_000): boolean {
  if (typeof time !== 'string') return false
  const parsed = Date.parse(time)
  if (!Number.isFinite(parsed)) return false
  const age = nowMs - parsed
  return age >= -5_000 && age <= maxAgeMs
}

/** Client extension ID used to find an order again after an uncertain submission. */
export function buildClientOrderId(random: string): string {
  return `smrt-${random.replace(/[^A-Za-z0-9]/g, '').slice(0, 40)}`
}
