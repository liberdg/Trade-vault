import { afterEach, describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { assertExecutionAuthorized } from './execution-guard'

const req = (headers: Record<string, string> = {}) => new NextRequest('http://localhost/api/x', { headers })

describe('assertExecutionAuthorized', () => {
  const original = process.env.SMRT_EXECUTION_SECRET
  afterEach(() => { process.env.SMRT_EXECUTION_SECRET = original })

  it('fails closed for execution routes when no secret is configured', () => {
    delete process.env.SMRT_EXECUTION_SECRET
    expect(assertExecutionAuthorized(req(), { requireSecret: true }).ok).toBe(false)
    expect(assertExecutionAuthorized(req()).ok).toBe(true)
  })

  it('requires a matching header when a secret is configured', () => {
    process.env.SMRT_EXECUTION_SECRET = 'abc'
    expect(assertExecutionAuthorized(req(), { requireSecret: true }).ok).toBe(false)
    expect(assertExecutionAuthorized(req({ 'x-smrt-execution-secret': 'wrong' })).ok).toBe(false)
    expect(assertExecutionAuthorized(req({ 'x-smrt-execution-secret': 'abc' }), { requireSecret: true }).ok).toBe(true)
  })
})
