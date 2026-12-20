export const encoder = new TextEncoder()
export const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid secure transfer')
}

export function fields(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
  check(Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)))
}

export function identifier(value: string) {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value))
}

export function encoded(value: unknown, max: number, min = max): asserts value is string {
  check(typeof value === 'string' && value.length >= min && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value))
}

export function textBytes(value: string, limit: number) {
  check(typeof value === 'string' && value.length <= limit * 2 && value.trim() && [...value].length <= limit)
  const bytes = encoder.encode(value)
  check(decoder.decode(bytes) === value)
  return bytes
}
