import { it, expect, vi } from 'vitest'
import { memberTransfers, staffTransfers } from './index.js'

it('requires a verified roster before sealing or sending', async () => {
  const post = vi.fn().mockResolvedValue({ ticket: 'invalid' })
  const prepared = vi.fn()
  await expect(
    memberTransfers(post, '{}').send({ text: 'fixture', seconds: 600 }, prepared),
  ).rejects.toThrow()
  expect(prepared).not.toHaveBeenCalled()
  expect(post).toHaveBeenCalledOnce()
  expect(JSON.stringify(post.mock.calls)).not.toContain('fixture')
})
it('rejects an unexpected claim state and malformed inbox', async () => {
  const post = vi.fn().mockResolvedValue({ state: 'read' })
  await expect(memberTransfers(post, '{}').status('id')).rejects.toThrow()
  await expect(staffTransfers(post, 'staff').inbox()).rejects.toThrow()
})

it.each(['inbox', 'count'] as const)('does not request %s without the local key', async (action) => {
  const post = vi.fn().mockResolvedValue({ rows: [], count: 0 })
  await expect(staffTransfers(post, 'staff')[action]()).rejects.toThrow()
  expect(post).not.toHaveBeenCalled()
})

it('binds every inbox and count read to a fresh device challenge without OTP', async () => {
  const { CompactEncrypt, importJWK } = await import('jose')
  const { createTransferDevice } = await import('./index.js')
  const device = { deviceId: crypto.randomUUID(), ...(await createTransferDevice()) }
  const key = await importJWK(device.publicJwk, 'ECDH-ES+A256KW')
  const tx = { oncomplete: () => {}, objectStore: () => ({ get: () => ({ result: device }) }) }
  const open = {
    onsuccess: () => {},
    result: {
      close: () => {},
      transaction: () => {
        queueMicrotask(() => tx.oncomplete())
        return tx
      },
    },
  }
  vi.stubGlobal('indexedDB', {
    open: () => {
      queueMicrotask(() => open.onsuccess())
      return open
    },
  })
  try {
    let nonce = ''
    let action = ''
    const post = vi.fn(async (path: string, body: unknown) => {
      const payload = JSON.parse(JSON.stringify(body))
      if (path.endsWith('/challenge')) {
        action = payload.action
        expect(payload).toEqual({ action, deviceId: device.deviceId })
        nonce = crypto.randomUUID()
        const challenge = await new CompactEncrypt(new TextEncoder().encode(nonce))
          .setProtectedHeader({ alg: 'ECDH-ES+A256KW', enc: 'A256GCM', typ: 'hhc-device-proof' })
          .encrypt(key)
        return { challenge }
      }
      expect(path).toBe('/api/admin/operations/secure-transfer/' + action)
      expect(payload).toEqual({ deviceId: device.deviceId, proof: nonce })
      nonce = ''
      return { rows: [], count: 0 }
    })
    const client = staffTransfers(post, 'staff')
    await client.inbox()
    await client.count()
    await client.inbox()
    expect(post).toHaveBeenCalledTimes(6)
  } finally {
    vi.unstubAllGlobals()
  }
})
