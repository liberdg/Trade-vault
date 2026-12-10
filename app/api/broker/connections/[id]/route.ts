import { NextRequest, NextResponse } from 'next/server'
import { assertExecutionAuthorized } from '@/lib/broker/execution-guard'
import { deleteConnection, getConnection, toPublicConnection, updateConnection, type StoredConnection } from '@/lib/broker/credential-store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: { id: string } }

/** Updates the label and the selection of imported accounts. Only accounts discovered by the last successful test can be selected. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = assertExecutionAuthorized(request, { requireSecret: true })
  if (!auth.ok) return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status })

  const existing = await getConnection(params.id)
  if (!existing) return NextResponse.json({ ok: false, message: 'Connexion introuvable.' }, { status: 404 })

  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, message: 'Le corps de la requête doit être du JSON valide.' }, { status: 400 })
  }

  const known = new Set(existing.accounts.map(a => a.accountId))
  const patch: Partial<StoredConnection> = {}

  if (body.importedAccountIds !== undefined) {
    if (!Array.isArray(body.importedAccountIds) || !body.importedAccountIds.every(id => typeof id === 'string' && known.has(id))) {
      return NextResponse.json({ ok: false, message: 'Sélection de comptes invalide : seuls les comptes découverts par le dernier test sont importables.' }, { status: 400 })
    }
    patch.importedAccountIds = Array.from(new Set(body.importedAccountIds as string[]))
  }
  if (typeof body.label === 'string' && body.label.trim()) {
    patch.label = body.label.trim().slice(0, 80)
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, message: 'Aucune modification valide fournie.' }, { status: 400 })
  }

  const updated = await updateConnection(params.id, () => patch)
  return NextResponse.json({ ok: true, connection: updated && toPublicConnection(updated) })
}

/** Deletes the stored encrypted credentials and metadata. No broker-side session exists to close. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = assertExecutionAuthorized(request, { requireSecret: true })
  if (!auth.ok) return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status })
  const removed = await deleteConnection(params.id)
  if (!removed) return NextResponse.json({ ok: false, message: 'Connexion introuvable.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
