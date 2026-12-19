import { describe, expect, it } from 'vitest'
import { maxTransferBytes, maxClaimBytes, createTransferDevice, sealTransfer, openClaimedTransfer } from './index.js'

const context = {
  transferId: crypto.randomUUID(), senderRef: 'opaque', rosterVersion: '1',
  expiresAtMs: Date.now() + 600000, passwordRequired: false,
}
const message = '\uFEFF 你好\n' + '🌿'.repeat(3995)

describe('secure transfer', () => {
  it('opens only the selected device envelope and preserves original code points', async () => {
    const a = await createTransferDevice()
    const b = await createTransferDevice()
    expect(a.privateKey.extractable).toBe(false)
    expect(a.publicJwk).not.toHaveProperty('d')
    const roster = [a,b].map(({publicJwk}, i) => ({kid: String(i), publicJwk}))
    const { recipients, ...shared } = await sealTransfer(context, roster, message)
    expect(recipients).toHaveLength(2)
    const packet = {...shared, ...recipients[1]}
    const open = (value: unknown) => openClaimedTransfer(context, '1', b.privateKey, value)
    expect(await open(packet)).toBe(message)
    await expect(openClaimedTransfer(context, '1', a.privateKey, packet)).rejects.toThrow()
    await expect(openClaimedTransfer(context, '0', b.privateKey, packet)).rejects.toThrow()
    for (const change of [{transferId: crypto.randomUUID()}, {senderRef:'else'}, {rosterVersion:'2'},
      {expiresAtMs: context.expiresAtMs + 1}, {passwordRequired:true}]) {
      await expect(openClaimedTransfer({...context, ...change}, '1', b.privateKey, packet, change.passwordRequired ? 'example long phrase' : undefined)).rejects.toThrow()
    }
    for (const change of [{recipients}, {protected:'a'.repeat(3000)}, {ciphertext:'b'.repeat(40000)},
      {tag:'A'.repeat(22)}, {header:{...packet.header, alg:'dir'}}]) {
      await expect(open({...packet,...change})).rejects.toThrow()
    }
    for (const text of [' ', '', message+'x', '\ud800']) {
      await expect(sealTransfer(context, roster, text)).rejects.toThrow()
    }
    for (const bad of [[], [...roster, roster[0]], [{kid:'1',publicJwk:{...a.publicJwk,d:'bad'}}]]) {
      await expect(sealTransfer(context, bad, message)).rejects.toThrow()
    }
    await expect(sealTransfer({...context, expiresAtMs:0}, roster, message)).rejects.toThrow()
  })

  it('requires the nested password and allows retry with the same single-device claim', async () => {
    const {privateKey, publicJwk} = await createTransferDevice()
    const ctx = {...context, passwordRequired:true}
    const password = '🔐'.repeat(128)
    const largest = '🌿'.repeat(4000)
    expect(maxTransferBytes).toBe(65536)
    expect(maxClaimBytes).toBe(32768)
    await expect(sealTransfer(ctx, [{kid:'a',publicJwk}], largest, password+'x')).rejects.toThrow()
    const {recipients, ...shared} = await sealTransfer(ctx, [{kid:'a',publicJwk}], largest, password)
    const packet = {...shared,...recipients[0]}
    expect(new TextEncoder().encode(JSON.stringify(packet)).length).toBeLessThan(maxClaimBytes)
    const open = (phrase?:string) => openClaimedTransfer(ctx, 'a', privateKey, packet, phrase)
    await expect(open()).rejects.toThrow()
    await expect(open(password.slice(2))).rejects.toThrow()
    expect(await open(password)).toBe(largest)
  })
})
