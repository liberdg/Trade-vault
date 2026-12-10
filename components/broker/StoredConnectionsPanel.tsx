'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, KeyRound, RefreshCw, Trash2 } from 'lucide-react'
import { CREDENTIAL_BROKERS, type CredentialBrokerId, type CredentialEnvironment } from '@/lib/broker/credential-catalog'
import { getExecutionSecretHeaders, readExecutionSecretSession, setExecutionSecretSession } from '@/lib/broker/client-execution-headers'

interface PublicAccount {
  accountId: string
  label: string
  environment: CredentialEnvironment
  currency?: string
  balance?: number
  equity?: number
}

interface PublicConnection {
  id: string
  brokerId: CredentialBrokerId
  environment: CredentialEnvironment
  label: string
  keyHint: string
  lastTestedAt?: string
  lastStatus: 'untested' | 'valid' | 'failed'
  lastMessage?: string
  permissions: string[]
  accounts: PublicAccount[]
  importedAccountIds: string[]
}

const BROKER_IDS = Object.keys(CREDENTIAL_BROKERS) as CredentialBrokerId[]

async function readJson(response: Response): Promise<{ ok?: boolean; message?: string; connections?: PublicConnection[]; connection?: PublicConnection }> {
  try {
    return await response.json()
  } catch {
    return { ok: false, message: `Réponse serveur inattendue (HTTP ${response.status}).` }
  }
}

export function StoredConnectionsPanel() {
  const [connections, setConnections] = useState<PublicConnection[]>([])
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [secret, setSecret] = useState('')
  const [brokerId, setBrokerId] = useState<CredentialBrokerId>('oanda')
  const [environment, setEnvironment] = useState<CredentialEnvironment>('demo')
  const [label, setLabel] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})

  const spec = CREDENTIAL_BROKERS[brokerId]

  async function load() {
    try {
      const response = await fetch('/api/broker/connections', { cache: 'no-store' })
      const json = await readJson(response)
      if (!response.ok) throw new Error(json.message ?? `HTTP ${response.status}`)
      setConnections(json.connections ?? [])
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Chargement impossible.')
    }
  }

  useEffect(() => {
    setSecret(readExecutionSecretSession())
    void load()
  }, [])

  function updateSecret(value: string) {
    setSecret(value)
    setExecutionSecretSession(value)
  }

  function clearFields() {
    setFields({})
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setNotice('')
    const credentials = { ...fields }
    clearFields()
    try {
      const response = await fetch('/api/broker/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getExecutionSecretHeaders() },
        body: JSON.stringify({ brokerId, environment, label, credentials }),
      })
      const json = await readJson(response)
      if (!response.ok || !json.ok) {
        setNotice(json.message ?? `Test refusé (HTTP ${response.status}). Aucune connexion enregistrée.`)
        return
      }
      setNotice(`${json.message ?? 'Connexion validée.'} Connexion enregistrée.`)
      setLabel('')
      await load()
    } catch {
      setNotice('Requête impossible : le serveur est injoignable. Aucune connexion enregistrée.')
    } finally {
      setSubmitting(false)
    }
  }

  async function retest(id: string) {
    setBusyId(id)
    setNotice('')
    try {
      const response = await fetch(`/api/broker/connections/${id}/test`, { method: 'POST', headers: getExecutionSecretHeaders() })
      const json = await readJson(response)
      setNotice(json.ok ? (json.message ?? 'Test réussi.') : (json.message ?? `Test échoué (HTTP ${response.status}).`))
      await load()
    } catch {
      setNotice('Re-test impossible : le serveur est injoignable. Statut inchangé.')
    } finally {
      setBusyId(null)
    }
  }

  async function toggleAccount(connection: PublicConnection, accountId: string) {
    const next = connection.importedAccountIds.includes(accountId)
      ? connection.importedAccountIds.filter(id => id !== accountId)
      : [...connection.importedAccountIds, accountId]
    setBusyId(connection.id)
    try {
      const response = await fetch(`/api/broker/connections/${connection.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getExecutionSecretHeaders() },
        body: JSON.stringify({ importedAccountIds: next }),
      })
      const json = await readJson(response)
      if (!response.ok || !json.ok) setNotice(json.message ?? `Mise à jour refusée (HTTP ${response.status}).`)
      await load()
    } finally {
      setBusyId(null)
    }
  }

  async function remove(id: string) {
    setBusyId(id)
    try {
      const response = await fetch(`/api/broker/connections/${id}`, { method: 'DELETE', headers: getExecutionSecretHeaders() })
      const json = await readJson(response)
      if (!response.ok || !json.ok) setNotice(json.message ?? `Suppression refusée (HTTP ${response.status}).`)
      else setNotice('Connexion supprimée du serveur.')
      await load()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="workstation-panel space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><KeyRound className="h-4 w-4" /> Connexions par identifiants (serveur)</h2>
          <p className="text-xs text-muted">Clés chiffrées côté serveur (AES-256-GCM). Un test réel auprès du fournisseur est requis avant enregistrement. Aucun retrait ni ordre n&apos;est autorisé.</p>
        </div>
        <label className="workstation-label flex items-center gap-2">
          Secret d&apos;exécution
          <input type="password" value={secret} onChange={e => updateSecret(e.target.value)} className="market-input w-56 py-1.5 text-xs" autoComplete="off" />
        </label>
      </header>

      {loadError && <p className="text-xs text-bear">Chargement des connexions impossible : {loadError}</p>}
      {notice && <p className="rounded-lg border border-border bg-[#080C12] p-3 text-xs text-white">{notice}</p>}

      {connections.length === 0 ? (
        <p className="text-xs text-muted">Aucune connexion enregistrée.</p>
      ) : (
        <ul className="space-y-3">
          {connections.map(connection => (
            <li key={connection.id} className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm text-white">
                  <span className="font-semibold">{connection.label}</span>{' '}
                  <span className="text-xs text-muted">{CREDENTIAL_BROKERS[connection.brokerId].name} · {connection.environment === 'demo' ? 'Demo' : 'Live'} · clé …{connection.keyHint}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs flex items-center gap-1">
                    {connection.lastStatus === 'valid' ? <CheckCircle2 className="h-3 w-3 text-bull" /> : <AlertTriangle className="h-3 w-3 text-gold" />}
                    {connection.lastStatus === 'valid' ? 'Valide' : connection.lastStatus === 'failed' ? 'Échec' : 'Non testé'}
                  </span>
                  <button type="button" disabled={busyId === connection.id} onClick={() => retest(connection.id)} className="rounded-lg border border-border px-3 py-1.5 font-mono text-xs text-white hover:bg-white/[0.04] flex items-center gap-1 disabled:opacity-40">
                    <RefreshCw className="h-3 w-3" /> Re-tester
                  </button>
                  <button type="button" disabled={busyId === connection.id} onClick={() => remove(connection.id)} className="rounded-lg border border-border px-3 py-1.5 font-mono text-xs text-white hover:bg-white/[0.04] flex items-center gap-1 disabled:opacity-40">
                    <Trash2 className="h-3 w-3" /> Supprimer
                  </button>
                </div>
              </div>
              {connection.lastMessage && <p className="text-xs text-muted">{connection.lastMessage}</p>}
              {connection.permissions.length > 0 && <p className="text-xs text-muted">Permissions : {connection.permissions.join(', ')}</p>}
              {connection.accounts.length > 0 && (
                <div className="space-y-1">
                  <p className="workstation-label">Comptes découverts (cochez ceux à importer)</p>
                  {connection.accounts.map(account => (
                    <label key={account.accountId} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={connection.importedAccountIds.includes(account.accountId)}
                        disabled={busyId === connection.id}
                        onChange={() => toggleAccount(connection, account.accountId)}
                      />
                      <span>{account.label} ({account.accountId})</span>
                      {account.balance !== undefined && <span className="text-muted">solde {account.balance} {account.currency ?? ''}</span>}
                    </label>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={submit} className="rounded-lg border border-dashed border-border p-4 space-y-3">
        <div className="workstation-label">Ajouter une connexion</div>
        <div className="grid gap-2 md:grid-cols-3">
          <label className="workstation-label space-y-1.5">
            Fournisseur
            <select value={brokerId} onChange={e => { setBrokerId(e.target.value as CredentialBrokerId); clearFields() }} className="market-input py-2 text-xs">
              {BROKER_IDS.map(id => <option key={id} value={id}>{CREDENTIAL_BROKERS[id].name}</option>)}
            </select>
          </label>
          <label className="workstation-label space-y-1.5">
            Environnement
            <select value={environment} onChange={e => setEnvironment(e.target.value as CredentialEnvironment)} className="market-input py-2 text-xs">
              <option value="demo">Demo / testnet</option>
              <option value="real">Live (réel)</option>
            </select>
          </label>
          <label className="workstation-label space-y-1.5">
            Libellé
            <input value={label} onChange={e => setLabel(e.target.value)} maxLength={80} className="market-input py-2 text-xs" />
          </label>
        </div>
        {environment === 'real' && <p className="text-xs text-gold">Compte réel : la clé doit être en lecture seule, sans retrait.</p>}
        <p className="text-xs text-muted">{spec.help}</p>
        <div className="grid gap-2 md:grid-cols-2">
          {spec.fields.map(field => (
            <label key={field.key} className="text-xs space-y-1">
              {field.label}
              <input
                type={field.secret ? 'password' : 'text'}
                autoComplete="off"
                value={fields[field.key] ?? ''}
                placeholder={field.placeholder}
                onChange={e => setFields(prev => ({ ...prev, [field.key]: e.target.value }))}
                className="market-input py-2 font-mono text-xs"
              />
            </label>
          ))}
        </div>
        <button type="submit" disabled={submitting} className="rounded-lg bg-accent px-5 py-2.5 font-mono text-xs font-bold text-void disabled:cursor-not-allowed disabled:opacity-40">
          {submitting ? 'Test auprès du fournisseur…' : 'Tester et enregistrer'}
        </button>
      </form>
    </section>
  )
}
