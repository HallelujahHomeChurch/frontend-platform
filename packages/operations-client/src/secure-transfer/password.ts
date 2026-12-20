import { base64url } from 'jose'
import { check, decoder, encoded, encoder, fields, textBytes } from './validation.js'

const protocol = 'hhc-secure-transfer/password-v2'

export function checkTransfer(id: string, expires: number) {
  check(typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))
  check(Number.isSafeInteger(expires) && expires > Date.now())
}

async function derive(id: string, expires: number, password: Uint8Array<ArrayBuffer>) {
  checkTransfer(id, expires)
  const { subtle } = crypto
  const input = await subtle.importKey('raw', password, 'PBKDF2', false, ['deriveBits'])
  const seed = await subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: encoder.encode(protocol + '/' + id),
  }, input, 256)
  const root = await subtle.importKey('raw', seed, 'HKDF', false, ['deriveKey', 'deriveBits'])
  new Uint8Array(seed).fill(0)
  const expand = (label: string) => ({
    name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: encoder.encode(protocol + '/' + label),
  })
  const key = await subtle.deriveKey(expand('encryption'), root, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const proof = new Uint8Array(await subtle.deriveBits(expand('claim'), root, 256))
  const additionalData = encoder.encode(JSON.stringify([protocol, id, expires]))
  return { key, proof, additionalData }
}

export async function sealPassword(
  id: string, expires: number, password: Uint8Array<ArrayBuffer>, plaintext: Uint8Array<ArrayBuffer>,
) {
  const { key, proof, additionalData } = await derive(id, expires, password)
  const verifier = await crypto.subtle.digest('SHA-256', proof)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, plaintext)
  return {
    version: 2, iv: base64url.encode(iv), ciphertext: base64url.encode(new Uint8Array(ciphertext)),
    verifier: base64url.encode(new Uint8Array(verifier)),
  }
}

export async function prepareClaim(id: string, expires: number, password: string) {
  const { key, proof, additionalData } = await derive(id, expires, textBytes(password, 128))
  return {
    proof: base64url.encode(proof),
    async open(envelope: unknown) {
      fields(envelope, ['version', 'iv', 'ciphertext'])
      check(envelope.version === 2)
      encoded(envelope.iv, 16)
      encoded(envelope.ciphertext, 21355, 23)
      const iv = new Uint8Array(base64url.decode(envelope.iv))
      const ciphertext = new Uint8Array(base64url.decode(envelope.ciphertext))
      check(base64url.encode(ciphertext) === envelope.ciphertext)
      const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, ciphertext)
      const text = decoder.decode(plaintext)
      textBytes(text, 4000)
      return text
    },
  }
}
