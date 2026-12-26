import {drawCrop, findCrops, type PassportLighting} from './passport-band.js'
import {readTD3, type PassportReading} from './passport-mrz.js'

export type PassportAssets = {workerPath: string; corePath: string; langPath: string}

function localAsset(path: string) {
  const url = new URL(path, location.origin)
  if (!path || url.origin !== location.origin || !/^https?:$/.test(url.protocol) || url.username || url.password) {
    throw new Error('invalid_ocr_asset')
  }
  return url.href
}

// The caller owns the deadline. Tesseract does not settle in-flight jobs
// after terminate(), and exposes the worker only after loading finishes.
export async function scanPassport(file: File, signal: AbortSignal, assets: PassportAssets, onUnreadable?: (issue: PassportLighting) => void) {
  signal.throwIfAborted()
  const workerPath = localAsset(assets.workerPath)
  const corePath = localAsset(assets.corePath)
  const langPath = localAsset(assets.langPath)
  let fail!: (reason: unknown) => void
  const stopped = new Promise<never>((_, reject) => { fail = reject })
  const cancel = () => fail(signal.reason)
  signal.addEventListener('abort', cancel, {once: true})
  const wait = <T>(job: Promise<T>) => Promise.race([job, stopped])
  const canvas = document.createElement('canvas')
  let decoding: Promise<ImageBitmap> | undefined
  let loading: ReturnType<typeof import('tesseract.js').createWorker> | undefined
  try {
    const {createWorker, OEM, PSM} = await wait(import('tesseract.js'))
    signal.throwIfAborted()
    loading = createWorker('mrz', OEM.LSTM_ONLY, {
      workerPath, corePath, langPath, workerBlobURL: false, cacheMethod: 'none',
      errorHandler: () => fail(new Error('ocr_failed')),
    })
    const worker = await wait(loading)
    signal.throwIfAborted()
    await wait(worker.setParameters({
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    }))
    signal.throwIfAborted()
    decoding = createImageBitmap(file)
    const image = await wait(decoding)
    signal.throwIfAborted()
    const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true})
    if (!ctx || !image.width || !image.height || image.width > 4*image.height || image.height > 4*image.width) return
    const crops = findCrops(image, ctx)
    let lighting: PassportLighting | undefined
    const readings: PassportReading[] = []
    let attempts = 0
    let firstGlarePass: number | undefined
    for (const [index, crop] of crops.entries()) {
      // Without a valid read, try 4 (3 for glare) + 2 + 2 + 1 + 1 ranked passes
      // and one per fixed rotation. A plausible read can use the reserve.
      let limit = crop.fallback || index >= 3 ? 1 : index === 0 ? 4 : 2
      for (let pass = 0; pass < limit && attempts < 15; pass++) {
        attempts++
        signal.throwIfAborted()
        const mode = attempts === 1 ? 'detect' : index === 0 ? lighting : undefined
        const issue = drawCrop(image, ctx, crop, readings.length === 2 && mode !== 'glare' ? 'checkName' : pass, mode)
        if (attempts === 1) lighting = issue
        const glare = index === 0 && lighting === 'glare'
        if (glare && pass === 0) limit = 3
        const result = await wait(worker.recognize(canvas))
        signal.throwIfAborted()
        const parsed = readTD3(result.data.text)
        if (!parsed) continue
        // Even a check digit can survive a substitution (e.g. B and L).
        const first = readings[0]
        if (first && (first.number !== parsed.number || first.expiry !== parsed.expiry)) return
        const previous = readings.at(-1)
        if (glare && !first) firstGlarePass = pass
        // Glare filters alternate. A repeated filter alone cannot confirm spelling.
        const sameFilter = glare && firstGlarePass === pass - 2
        const sameName = previous?.family && previous.family === parsed.family && previous.given === parsed.given
        if (sameName && !sameFilter) {
          for (const key of ['birth', 'gender', 'issuer', 'nationality'] as const) {
            if (readings.some(r => r[key] !== parsed[key])) delete parsed[key]
          }
          return parsed
        }
        readings.push(parsed)
        limit = glare ? 4 : 5
        if (sameFilter && sameName && pass === 2) {
          // Give the other filter one extra scale only if its first check is empty.
          limit = 5
          continue
        }
        // Never let two brightness-corrected reads overrule a different
        // name. Recheck once with ordinary contrast on a located band.
        if (readings.length > 1) {
          if (glare || crop.fallback || pass !== 2 || !parsed.family || !first.family) break
          limit = pass + 2
        }
      }
      if (readings.length > 1) return {number: readings[0].number, expiry: readings[0].expiry}
    }
    if (!readings.length && lighting) onUnreadable?.(lighting)
  } finally {
    signal.removeEventListener('abort', cancel)
    canvas.width = canvas.height = 0
    void decoding?.then(image => image.close()).catch(() => {})
    void loading?.then(worker => worker.terminate()).catch(() => {})
  }
}
