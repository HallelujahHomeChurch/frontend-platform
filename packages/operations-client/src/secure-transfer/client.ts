import { checkTransfer, prepareClaim, sealPassword } from './password.js'
import { textBytes } from './validation.js'
// Named exports from @hallelujahhomechurch/operations-client/secure-transfer
export type TransferPost = (path: string, body: unknown, signal?: AbortSignal) => Promise<unknown>
export type TransferState = 'pending' | 'claimed' | 'expired' | 'revoked' | 'unavailable'
export type TransferRow = {
  id: string
  name: string
  sentAt: number
  expiresAt: number
  passwordRequired: boolean
}
export type TransferDevice = { deviceId: string; active: boolean; createdAt: number }
import { compactDecrypt, compactVerify, importJWK } from 'jose'
import {
  createTransferDevice,
  openClaimedTransfer,
  sealTransfer,
  type TransferContext,
  type ApprovedTransferDevice,
} from './index.js'

function valid(test: unknown): asserts test {
  if (!test) throw new Error('Invalid transfer response')
}
function response(value: unknown) {
  valid(value && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}
function result(value: unknown): TransferState {
  const { state } = response(value)
  valid(
    state === 'pending' ||
      state === 'claimed' ||
      state === 'expired' ||
      state === 'revoked' ||
      state === 'unavailable',
  )
  return state
}
const decode = (data: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(data)

async function verifyTicket(ticket: unknown, signerJwk: string) {
  valid(typeof ticket === 'string' && ticket.length <= 20000)
  const key = await importJWK(JSON.parse(signerJwk), 'ES256')
  const verified = await compactVerify(ticket, key, { algorithms: ['ES256'] })
  valid(verified.protectedHeader.typ === 'hhc-transfer-roster')
  return JSON.parse(decode(verified.payload)) as {
    context: TransferContext
    devices: ApprovedTransferDevice[]
    nonce: string
    seconds: number
    until: number
  }
}

export function memberTransfers(post: TransferPost, signerJwk: string) {
  const base = '/api/operations/me/secure-transfer/'
  return {
    async ready(signal?: AbortSignal) {
      return response(await post(base + 'ready', {}, signal)).ready === true
    },
    async send(
      draft: { text: string; seconds: number; password?: string },
      onPrepared: (id: string, expiresAt: number) => void,
      signal?: AbortSignal,
    ) {
      const nonce = crypto.randomUUID()
      const { ticket } = response(
        await post(
          base + 'prepare',
          { seconds: draft.seconds, passwordRequired: draft.password !== undefined, nonce },
          signal,
        ),
      )
      const body = await verifyTicket(ticket, signerJwk)
      const ctx = body.context
      valid(
        body.nonce === nonce &&
          body.seconds === draft.seconds &&
          body.until > Date.now() &&
          ctx.passwordRequired === (draft.password !== undefined),
      )
      const envelope = await sealTransfer(ctx, body.devices, draft.text, draft.password)
      signal?.throwIfAborted()
      valid(body.until > Date.now())
      onPrepared(ctx.transferId, ctx.expiresAtMs)
      return result(await post(base + 'send', { ticket, envelope }, signal))
    },
    async status(id: string, signal?: AbortSignal) {
      return result(await post(base + 'status', { id }, signal))
    },
    async revoke(id: string, signal?: AbortSignal) {
      return result(await post(base + 'revoke', { id }, signal))
    },
  }
}

type Local = Awaited<ReturnType<typeof createTransferDevice>> & { deviceId: string }
// Private CryptoKey is stored via structured clone and is never exported.
async function keyStore(
  owner: string,
  operation: 'get' | 'put' | 'delete',
  expectedId?: string,
  record?: Local,
): Promise<Local | undefined> {
  valid(owner)
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('hhc-transfer-keys', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('devices')
    request.onerror = () => reject(new Error('Device storage unavailable'))
    request.onsuccess = () => resolve(request.result)
  })
  try {
    return await new Promise<Local | undefined>((resolve, reject) => {
      const tx = db.transaction('devices', operation === 'get' ? 'readonly' : 'readwrite')
      const store = tx.objectStore('devices')
      const r = store.get(owner)
      if (operation !== 'get') {
        r.onsuccess = () => {
          if (r.result?.deviceId !== expectedId) {
            if (operation === 'put') tx.abort()
            return
          }
          if (operation === 'put') store.put(record, owner)
          else store.delete(owner)
        }
      }
      tx.oncomplete = () => resolve(operation === 'get' ? r.result : undefined)
      tx.onabort = () => reject(new Error('Device storage unavailable'))
    })
  } finally {
    db.close()
  }
}

export function staffTransfers(post: TransferPost, accountId: string) {
  const base = '/api/admin/operations/secure-transfer/'
  async function local() {
    const device = await keyStore(accountId, 'get')
    valid(device)
    return device
  }
  async function prove(
    action: 'register' | 'approve' | 'claim' | 'inbox' | 'count',
    device: Local,
    otp: string | undefined,
    signal?: AbortSignal,
    transferId?: string,
  ) {
    const details = {
      deviceId: device.deviceId,
      transferId,
      publicJwk: action === 'register' ? device.publicJwk : undefined,
    }
    const { challenge } = response(await post(base + 'challenge', { action, ...details }, signal))
    valid(typeof challenge === 'string' && challenge.length <= 2048)
    const opened = await compactDecrypt(challenge, device.privateKey, {
      keyManagementAlgorithms: ['ECDH-ES+A256KW'],
      contentEncryptionAlgorithms: ['A256GCM'],
    })
    valid(opened.protectedHeader.typ === 'hhc-device-proof' && opened.plaintext.length === 36)
    signal?.throwIfAborted()
    if (action === 'approve' || action === 'claim' || action === 'register') {
      valid((await local()).deviceId === device.deviceId)
      signal?.throwIfAborted()
    }
    return response(await post(base + action, { ...details, otp, proof: decode(opened.plaintext) }, signal))
  }
  async function devices(signal?: AbortSignal) {
    const { devices } = response(await post(base + 'devices', {}, signal))
    valid(
      Array.isArray(devices) &&
        devices.every(
          (d) =>
            typeof d.deviceId === 'string' &&
            typeof d.active === 'boolean' &&
            Number.isSafeInteger(d.createdAt),
        ),
    )
    const current = await keyStore(accountId, 'get')
    return {
      localId: current && devices.some((d) => d.deviceId === current.deviceId) ? current.deviceId : null,
      devices: devices as TransferDevice[],
    }
  }
  return {
    devices,
    async register(otp: string, signal?: AbortSignal) {
      // Serialize enrollment through the server response as well as the local write.
      valid(navigator.locks)
      await navigator.locks.request('hhc-transfer-register:' + accountId, { ifAvailable: true }, async lock => {
        valid(lock)
        const previous = await keyStore(accountId, 'get')
        const found = await devices(signal)
        valid(!found.localId)
        const device = { deviceId: crypto.randomUUID(), ...(await createTransferDevice()) }
        signal?.throwIfAborted()
        await keyStore(accountId, 'put', previous?.deviceId, device)
        valid((await prove('register', device, otp, signal)).ok === true)
      })
    },
    async approve(otp: string, deviceId: string, signal?: AbortSignal) {
      const device = await local()
      valid(device.deviceId === deviceId)
      valid((await prove('approve', device, otp, signal)).ok === true)
    },
    async revoke(deviceId: string, otp: string, signal?: AbortSignal) {
      valid(response(await post(base + 'revoke', { deviceId, otp }, signal)).ok === true)
      await keyStore(accountId, 'delete', deviceId)
    },
    async count(signal?: AbortSignal) {
      const { count } = await prove('count', await local(), undefined, signal)
      valid(typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
      return count
    },
    async inbox(signal?: AbortSignal) {
      const { rows } = await prove('inbox', await local(), undefined, signal)
      valid(
        Array.isArray(rows) &&
          rows.every(
            (r) =>
              typeof r.id === 'string' &&
              typeof r.name === 'string' &&
              typeof r.passwordRequired === 'boolean' &&
              Number.isSafeInteger(r.sentAt) &&
              Number.isSafeInteger(r.expiresAt),
          ),
      )
      return rows as TransferRow[]
    },
    async claim(row: TransferRow, otp: string, deviceId: string, signal?: AbortSignal) {
      const device = await local()
      valid(device.deviceId === deviceId)
      const deadline = Date.now() + 60000
      const data = await prove('claim', device, otp, signal, row.id)
      const ctx = data.context as TransferContext
      valid(
        ctx.transferId === row.id &&
          ctx.expiresAtMs === row.expiresAt &&
          ctx.passwordRequired === row.passwordRequired,
      )
      const expiresAt = Math.min(deadline, row.expiresAt)
      let packet: unknown = data.packet
      delete data.packet
      const clear = () => {
        packet = undefined
      }
      signal?.throwIfAborted()
      valid(expiresAt > Date.now())
      const timer = setTimeout(clear, expiresAt - Date.now())
      return {
        expiresAt,
        clear() {
          clearTimeout(timer)
          clear()
        },
        async open(password?: string) {
          valid(packet && Date.now() < expiresAt)
          const text = await openClaimedTransfer(ctx, device.deviceId, device.privateKey, packet, password)
          valid(packet && Date.now() < expiresAt)
          signal?.throwIfAborted()
          clear()
          return text
        },
      }
    },
  }
}

export function passwordMemberTransfers(post: TransferPost, signerJwk: string) {
  const base = '/api/operations/me/secure-transfer/'
  const { status, revoke } = memberTransfers(post, signerJwk)
  return {
    status,
    revoke,
    async send(
      { text, seconds, password }: { text: string; seconds: number; password: string },
      onPrepared: (id: string, expiresAt: number) => void,
      signal?: AbortSignal,
    ) {
      const plaintext = textBytes(text, 4000)
      const secret = textBytes(password, 128)
      valid(Number.isSafeInteger(seconds) && seconds > 0)
      signal?.throwIfAborted()
      const nonce = crypto.randomUUID()
      const { ticket } = response(await post(
        base + 'prepare', { version: 2, nonce, seconds, passwordRequired: true }, signal,
      ))
      const body = await verifyTicket(ticket, signerJwk)
      const ctx = body.context
      valid(body.nonce === nonce && body.seconds === seconds &&
        Number.isSafeInteger(body.until) && body.until > Date.now() &&
        ctx?.rosterVersion === 'password-v2' && ctx.passwordRequired === true)
      signal?.throwIfAborted()
      const envelope = await sealPassword(ctx.transferId, ctx.expiresAtMs, secret, plaintext)
      signal?.throwIfAborted()
      valid(body.until > Date.now() && ctx.expiresAtMs > Date.now())
      onPrepared(ctx.transferId, ctx.expiresAtMs)
      return result(await post(base + 'send', { ticket, envelope }, signal))
    },
  }
}

export function passwordStaffTransfers(post: TransferPost) {
  const base = '/api/admin/operations/secure-transfer/'
  return {
    async count(signal?: AbortSignal) {
      const { count } = response(await post(base + 'count', { version: 2 }, signal))
      valid(typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)
      return count
    },
    async inbox(signal?: AbortSignal) {
      const { rows } = response(await post(base + 'inbox', { version: 2 }, signal))
      valid(Array.isArray(rows) && rows.every(r =>
        typeof r?.id === 'string' && typeof r.name === 'string' && r.passwordRequired === true &&
        Number.isSafeInteger(r.sentAt) && Number.isSafeInteger(r.expiresAt)))
      return rows as TransferRow[]
    },
    async claim(row: TransferRow, password: string, signal?: AbortSignal) {
      const { id, expiresAt } = row
      valid(row.passwordRequired === true)
      signal?.throwIfAborted()
      const claim = await prepareClaim(id, expiresAt, password)
      signal?.throwIfAborted()
      checkTransfer(id, expiresAt)
      // Never retry. Once a valid proof reaches the server the message may be consumed.
      const { envelope } = response(await post(
        base + 'claim', { version: 2, transferId: id, proof: claim.proof }, signal,
      ))
      signal?.throwIfAborted()
      const text = await claim.open(envelope)
      signal?.throwIfAborted()
      checkTransfer(id, expiresAt)
      return text
    },
  }
}
