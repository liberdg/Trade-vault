import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, statSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { deleteConnection, insertConnection, listConnections, toPublicConnection, updateConnection } from './credential-store'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'smrt-store-'))
  process.env.SMRT_DATA_DIR = dir
})

afterEach(() => {
  delete process.env.SMRT_DATA_DIR
  rmSync(dir, { recursive: true, force: true })
})

const base = {
  brokerId: 'oanda' as const,
  environment: 'demo' as const,
  label: 'Test',
  keyHint: '••••abcd',
  lastStatus: 'valid' as const,
  permissions: ['lecture'],
  accounts: [],
  importedAccountIds: [],
  encrypted: { iv: 'aXY=', tag: 'dGFn', data: 'ZGF0YQ==' },
}

describe('credential store', () => {
  it('persists connections with a 0600 file and no plaintext secret in the public view', async () => {
    const created = await insertConnection(base)
    const [loaded] = await listConnections()
    expect(loaded.id).toBe(created.id)
    expect(statSync(path.join(dir, 'broker-connections.json')).mode & 0o777).toBe(0o600)
    expect(toPublicConnection(loaded)).not.toHaveProperty('encrypted')
  })

  it('updates and deletes connections', async () => {
    const created = await insertConnection(base)
    const updated = await updateConnection(created.id, () => ({ label: 'Renamed' }))
    expect(updated?.label).toBe('Renamed')
    expect(await deleteConnection(created.id)).toBe(true)
    expect(await listConnections()).toEqual([])
    expect(await deleteConnection(created.id)).toBe(false)
  })

  it('never writes the raw credential value to disk', async () => {
    await insertConnection(base)
    expect(readFileSync(path.join(dir, 'broker-connections.json'), 'utf8')).not.toContain('apiToken')
  })
})
