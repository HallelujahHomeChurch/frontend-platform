import { base64url, CompactSign, exportJWK, generateKeyPair } from 'jose'
import { expect, it, vi } from 'vitest'
import { passwordMemberTransfers, passwordStaffTransfers } from './index.js'

const password = ' ' + '🔐'.repeat(126) + ' '
const text = '🌍'.repeat(4000)
const draft = { text, password, seconds: 600 }
const row = {
  id: crypto.randomUUID(), name: 'Member', sentAt: Date.now(),
  expiresAt: Date.now() + 600000, passwordRequired: true,
}

async function fixture(overrides = {}) {
  const { privateKey, publicKey } = await generateKeyPair('ES256')
  const context = {
    transferId: row.id, expiresAtMs: row.expiresAt, passwordRequired: true,
    rosterVersion: 'password-v2', senderRef: crypto.randomUUID(),
  }
  let sent: { version: number; ciphertext: string; iv: string; verifier: string }
  let claimed = false
  const post = vi.fn(async (path: string, request: unknown) => {
    const body = JSON.parse(JSON.stringify(request))
    expect(JSON.stringify(request)).not.toContain('🔐')
    expect(JSON.stringify(request)).not.toContain('🌍')
    switch (path) {
      case '/api/operations/me/secure-transfer/prepare': {
        expect(body).toEqual({ version: 2, nonce: expect.any(String), passwordRequired: true, seconds: 600 })
        const payload = { context, nonce: body.nonce, seconds: 600, until: Date.now() + 30000, ...overrides }
        const ticket = await new CompactSign(new TextEncoder().encode(JSON.stringify(payload)))
          .setProtectedHeader({ alg: 'ES256', typ: 'hhc-transfer-roster' }).sign(privateKey)
        return { ticket }
      }
      case '/api/operations/me/secure-transfer/send':
        sent = body.envelope
        expect(sent).toEqual({
          version: 2, iv: expect.stringMatching(/^[\w-]{16}$/),
          verifier: expect.stringMatching(/^[\w-]{43}$/), ciphertext: expect.stringMatching(/^[\w-]{21355}$/),
        })
        return { state: 'pending' }
      case '/api/admin/operations/secure-transfer/claim': {
        expect(body).toEqual({ version: 2, transferId: row.id, proof: expect.stringMatching(/^[\w-]{43}$/) })
        if (claimed) throw { status: 410 }
        const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(base64url.decode(body.proof)))
        if (base64url.encode(new Uint8Array(digest)) !== sent.verifier) throw { status: 422 }
        claimed = true
        return { envelope: { version: 2, iv: sent.iv, ciphertext: sent.ciphertext } }
      }
      default: throw new Error('Unexpected request')
    }
  })
  const member = passwordMemberTransfers(post, JSON.stringify(await exportJWK(publicKey)))
  return { post, member, staff: passwordStaffTransfers(post) }
}

it('protects a maximum-size message and preserves password whitespace across a failed claim', async () => {
  const { member, staff } = await fixture()
  const prepared = vi.fn()
  await expect(member.send(draft, prepared)).resolves.toBe('pending')
  expect(prepared).toHaveBeenCalledWith(row.id, row.expiresAt)
  await expect(staff.claim(row, password.trim())).rejects.toEqual({ status: 422 })
  await expect(staff.claim(row, password)).resolves.toBe(text)
  await expect(staff.claim(row, password)).rejects.toEqual({ status: 410 })
})

it('binds the authenticated ciphertext to expiry', async () => {
  const { member, staff } = await fixture()
  await member.send(draft, vi.fn())
  await expect(staff.claim({ ...row, expiresAt: row.expiresAt + 1 }, password)).rejects.toThrow()
})

it('rejects unsigned, stale, mixed or unrelated tickets before sending', async () => {
  const prepared = vi.fn()
  for (const change of [{ until: 0 }, { nonce: 'other' }, { seconds: 30 }, { context: { passwordRequired: false } }]) {
    const { member, post } = await fixture(change)
    await expect(member.send(draft, prepared)).rejects.toThrow()
    expect(post).toHaveBeenCalledOnce()
  }
  const { member, post } = await fixture()
  post.mockResolvedValueOnce({ ticket: 'unsigned' })
  await expect(member.send(draft, prepared)).rejects.toThrow()
  expect(prepared).not.toHaveBeenCalled()
})

it('rejects blank, overlong and malformed Unicode inputs before making requests', async () => {
  const { member, staff, post } = await fixture()
  for (const value of ['', '   ', '\ud800', password + 'a']) {
    await expect(member.send({ ...draft, password: value }, vi.fn())).rejects.toThrow()
    await expect(staff.claim(row, value)).rejects.toThrow()
  }
  await expect(member.send({ ...draft, text: text + 'a' }, vi.fn())).rejects.toThrow()
  expect(post).not.toHaveBeenCalled()
})

it('uses only versioned list/count requests and forwards claim errors without retry', async () => {
  const post = vi.fn().mockResolvedValueOnce({ rows: [row] }).mockResolvedValueOnce({ count: 1 })
  const staff = passwordStaffTransfers(post)
  expect(await staff.inbox()).toEqual([row])
  expect(await staff.count()).toBe(1)
  expect(post.mock.calls.map(call => call[1])).toEqual([{ version: 2 }, { version: 2 }])
  for (const error of [{ status: 429 }, { status: 403 }, new Error('disconnected')]) {
    post.mockRejectedValueOnce(error)
    await expect(staff.claim(row, password)).rejects.toBe(error)
  }
  expect(post).toHaveBeenCalledTimes(5)
})

it('does not submit a claim for an expired, legacy or cancelled row', async () => {
  const post = vi.fn()
  const staff = passwordStaffTransfers(post)
  await expect(staff.claim({ ...row, expiresAt: Date.now() - 1 }, password)).rejects.toThrow()
  await expect(staff.claim({ ...row, passwordRequired: false }, password)).rejects.toThrow()
  await expect(staff.claim(row, password, AbortSignal.abort())).rejects.toThrow()
  expect(post).not.toHaveBeenCalled()
})

it('does not disclose content after cancellation or accept an unexpected envelope', async () => {
  const controller = new AbortController()
  const post = vi.fn()
    .mockResolvedValueOnce({ envelope: { version: 1 } })
    .mockImplementationOnce(() => {
      controller.abort()
      return { envelope: {} }
    })
  const staff = passwordStaffTransfers(post)
  await expect(staff.claim(row, password)).rejects.toThrow()
  await expect(staff.claim(row, password, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(post).toHaveBeenCalledTimes(2)
})
