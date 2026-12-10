import { mkdir, readFile, rename, writeFile } from 'fs/promises'
import path from 'path'
import { randomUUID } from 'crypto'
import type { EncryptedPayload } from '@/lib/security/credential-vault'
import type { CredentialBrokerId, CredentialEnvironment, DiscoveredAccount } from './credential-providers'

/**
 * Server-side persistence of broker connections.
 * Only the credential payload is encrypted (AES-256-GCM, see lib/security/credential-vault.ts).
 * Non-secret metadata and last-known account summaries are stored in clear in the same file.
 * The file lives in SMRT_DATA_DIR (default ./.smrt-data, git-ignored), mode 0600.
 * Single-process write lock only; not intended for multi-instance deployments.
 */

export interface StoredConnection {
  id: string
  brokerId: CredentialBrokerId
  environment: CredentialEnvironment
  label: string
  keyHint: string
  createdAt: string
  updatedAt: string
  lastTestedAt?: string
  lastStatus: 'untested' | 'valid' | 'failed'
  lastMessage?: string
  permissions: string[]
  accounts: DiscoveredAccount[]
  importedAccountIds: string[]
  encrypted: EncryptedPayload
}

export type PublicConnection = Omit<StoredConnection, 'encrypted'>

export function toPublicConnection(connection: StoredConnection): PublicConnection {
  const { encrypted: _encrypted, ...rest } = connection
  return rest
}

function storePath(): string {
  const dir = process.env.SMRT_DATA_DIR?.trim() || path.join(process.cwd(), '.smrt-data')
  return path.join(dir, 'broker-connections.json')
}

let queue: Promise<unknown> = Promise.resolve()

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

async function readAll(): Promise<StoredConnection[]> {
  try {
    const raw = await readFile(storePath(), 'utf8')
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed as StoredConnection[] : []
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function writeAll(connections: StoredConnection[]): Promise<void> {
  const target = storePath()
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  const tmp = `${target}.${randomUUID()}.tmp`
  await writeFile(tmp, JSON.stringify(connections, null, 2), { mode: 0o600 })
  await rename(tmp, target)
}

export function listConnections(): Promise<StoredConnection[]> {
  return serialize(readAll)
}

export function getConnection(id: string): Promise<StoredConnection | undefined> {
  return serialize(async () => (await readAll()).find(c => c.id === id))
}

export function insertConnection(input: Omit<StoredConnection, 'id' | 'createdAt' | 'updatedAt'>): Promise<StoredConnection> {
  return serialize(async () => {
    const now = new Date().toISOString()
    const connection: StoredConnection = { ...input, id: randomUUID(), createdAt: now, updatedAt: now }
    await writeAll([...await readAll(), connection])
    return connection
  })
}

export function updateConnection(
  id: string,
  patch: (current: StoredConnection) => Partial<StoredConnection>,
): Promise<StoredConnection | undefined> {
  return serialize(async () => {
    const all = await readAll()
    const index = all.findIndex(c => c.id === id)
    if (index === -1) return undefined
    const next = { ...all[index], ...patch(all[index]), updatedAt: new Date().toISOString() }
    all[index] = next
    await writeAll(all)
    return next
  })
}

export function deleteConnection(id: string): Promise<boolean> {
  return serialize(async () => {
    const all = await readAll()
    const remaining = all.filter(c => c.id !== id)
    if (remaining.length === all.length) return false
    await writeAll(remaining)
    return true
  })
}
