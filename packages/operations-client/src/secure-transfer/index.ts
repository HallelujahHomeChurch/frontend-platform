import {
  CompactEncrypt, GeneralEncrypt, compactDecrypt, decodeProtectedHeader,
  exportJWK, flattenedDecrypt, generateKeyPair, importJWK,
  type FlattenedJWE, type JWK,
} from 'jose'

// Transport must also enforce these UTF-8 JSON limits before parsing.
export const maxTransferBytes = 65536
export const maxClaimBytes = 32768

const alg = 'ECDH-ES+A256KW'
const enc = 'A256GCM'
const passwordAlg = 'PBES2-HS512+A256KW'
const iterations = 220000
const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export interface TransferContext {
  transferId: string
  senderRef: string
  rosterVersion: string
  expiresAtMs: number
  passwordRequired: boolean
}

export interface ApprovedTransferDevice {
  kid: string
  publicJwk: JWK
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid secure transfer')
}

function fields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
  check(Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)))
}

function identifier(value: string) {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value))
}

function encoded(value: unknown, max: number, min = max): asserts value is string {
  check(typeof value === 'string' && value.length >= min && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value))
}

function publicKey(key: unknown): asserts key is JWK {
  fields(key, ['kty','crv','x','y'])
  check(key.kty === 'EC' && key.crv === 'P-256')
  encoded(key.x, 43)
  encoded(key.y, 43)
}

function textBytes(value: string, limit: number) {
  check(typeof value === 'string' && value.length <= limit * 2 && value.trim() && [...value].length <= limit)
  const bytes = encoder.encode(value)
  check(decoder.decode(bytes) === value)
  return bytes
}

function metadata(ctx: TransferContext) {
  const {transferId, senderRef, rosterVersion, expiresAtMs, passwordRequired} = ctx
  for (const value of [transferId, senderRef, rosterVersion]) identifier(value)
  check(Number.isSafeInteger(expiresAtMs) && expiresAtMs > Date.now() && typeof passwordRequired === 'boolean')
  return {alg, enc, typ:'hhc-secure-transfer+jwe', v:1, transferId, senderRef, rosterVersion, expiresAtMs, passwordRequired}
}

function passwordBytes(required: boolean, password?: string) {
  if (!required) {
    check(password === undefined)
    return
  }
  check(password !== undefined)
  return textBytes(password, 128)
}

export async function createTransferDevice() {
  const {privateKey, publicKey} = await generateKeyPair(alg, {crv:'P-256', extractable:false})
  return {privateKey, publicJwk:await exportJWK(publicKey)}
}

/** The caller must authenticate the complete roster against an independent trust root first. */
export async function sealTransfer(ctx: TransferContext, approved: readonly ApprovedTransferDevice[], text: string, password?: string) {
  const header = metadata(ctx)
  const secret = passwordBytes(header.passwordRequired, password)
  const bytes = textBytes(text, 4000)
  check(Array.isArray(approved) && approved.length > 0 && approved.length <= 32)
  const ids = new Set<string>()
  const keys = new Set<string>()
  const devices = approved.map(({kid,publicJwk}) => {
    identifier(kid)
    publicKey(publicJwk)
    const point = publicJwk.x + '.' + publicJwk.y
    check(!ids.has(kid) && !keys.has(point))
    ids.add(kid)
    keys.add(point)
    return {kid, jwk:{...publicJwk}}
  })
  const payload = secret ? encoder.encode(await new CompactEncrypt(bytes)
    .setProtectedHeader({alg:passwordAlg, enc})
    .setKeyManagementParameters({p2c:iterations}).encrypt(secret)) : bytes
  const request = new GeneralEncrypt(payload).setProtectedHeader(header)
  for (const {kid,jwk} of devices) {
    request.addRecipient(await importJWK(jwk,alg)).setUnprotectedHeader({kid})
  }
  const envelope = await request.encrypt()
  check(header.expiresAtMs > Date.now())
  check(encoder.encode(JSON.stringify(envelope)).length <= maxTransferBytes)
  return envelope
}

function validateClaim(packet: unknown, kid: string, expected: ReturnType<typeof metadata>): asserts packet is FlattenedJWE {
  fields(packet, ['protected','iv','ciphertext','tag','header','encrypted_key'])
  encoded(packet.protected, 2048, 1)
  encoded(packet.iv, 16)
  encoded(packet.tag, 22)
  encoded(packet.encrypted_key, 54)
  encoded(packet.ciphertext, 30000, 1)
  const header = decodeProtectedHeader({protected:packet.protected})
  // jose puts epk in the protected header for a single recipient only.
  const single = Object.hasOwn(header, 'epk')
  fields(header, [...Object.keys(expected), ...(single ? ['epk'] : [])])
  fields(packet.header, single ? ['kid'] : ['kid','epk'])
  identifier(kid)
  check(packet.header.kid === kid)
  publicKey(single ? header.epk : packet.header.epk)
  for (const [name,value] of Object.entries(expected)) check(header[name] === value)
}

async function unwrapPassword(payload: Uint8Array, secret: Uint8Array) {
  const compact = decoder.decode(payload)
  const parts = compact.split('.')
  check(parts.length === 5)
  encoded(parts[0], 512, 1)
  encoded(parts[1], 54)
  encoded(parts[2], 16)
  encoded(parts[3], 21334, 1)
  encoded(parts[4], 22)
  const header = decodeProtectedHeader(compact)
  fields(header, ['alg','enc','p2c','p2s'])
  check(header.alg === passwordAlg && header.enc === enc && header.p2c === iterations)
  encoded(header.p2s, 22)
  return (await compactDecrypt(compact, secret, {
    keyManagementAlgorithms:[passwordAlg], contentEncryptionAlgorithms:[enc], maxPBES2Count:iterations,
  })).plaintext
}

/** Accept only a single flattened claim and independently supplied expected metadata. */
export async function openClaimedTransfer(ctx: TransferContext, kid: string, privateKey: CryptoKey, packet: unknown, password?: string) {
  const header = metadata(ctx)
  const secret = passwordBytes(header.passwordRequired, password)
  check(privateKey instanceof CryptoKey && privateKey.type === 'private' && !privateKey.extractable &&
    privateKey.algorithm.name === 'ECDH' && (privateKey.algorithm as EcKeyAlgorithm).namedCurve === 'P-256')
  validateClaim(packet, kid, header)
  check(encoder.encode(JSON.stringify(packet)).length <= maxClaimBytes)
  const {plaintext} = await flattenedDecrypt(packet, privateKey, {
    keyManagementAlgorithms:[alg], contentEncryptionAlgorithms:[enc],
  })
  const text = decoder.decode(secret ? await unwrapPassword(plaintext,secret) : plaintext)
  textBytes(text,4000)
  check(header.expiresAtMs > Date.now())
  return text
}

export * from './client.js'
