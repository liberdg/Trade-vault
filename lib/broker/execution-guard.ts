import { NextRequest } from 'next/server'

/**
 * Shared-secret gate for broker execution / sensitive account routes.
 * - Default (read routes): open when SMRT_EXECUTION_SECRET is unset (local single-user mode).
 * - requireSecret (order placement, close-all): fails closed when the secret is unset.
 * When a secret is configured, requests must include a matching x-smrt-execution-secret header.
 */
export function assertExecutionAuthorized(
  request: NextRequest,
  options: { requireSecret?: boolean } = {},
): { ok: true } | { ok: false; status: number; message: string } {
  const required = process.env.SMRT_EXECUTION_SECRET?.trim()
  if (!required) {
    if (options.requireSecret) {
      return {
        ok: false,
        status: 503,
        message: 'Execution is disabled until SMRT_EXECUTION_SECRET is configured on the server.',
      }
    }
    return { ok: true }
  }
  const provided = request.headers.get('x-smrt-execution-secret')?.trim()
  if (!provided || provided !== required) {
    return {
      ok: false,
      status: 401,
      message: 'Unauthorized. Provide a valid x-smrt-execution-secret header matching SMRT_EXECUTION_SECRET.',
    }
  }
  return { ok: true }
}
