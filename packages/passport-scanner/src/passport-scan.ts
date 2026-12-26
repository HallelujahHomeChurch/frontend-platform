import {drawCrop, findCrops} from './passport-band.js'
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
export async function scanPassport(file: File, signal: AbortSignal, assets: PassportAssets) {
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
    let reading: PassportReading | undefined
    for (const crop of findCrops(image, ctx)) {
      for (const retry of [false, true]) {
        // Up to five detected crops at two scales and four fixed crops.
        // Retry a fixed crop only to cross-check a full result (15 jobs max).
        if (retry && crop.fallback && !reading?.family) break
        signal.throwIfAborted()
        drawCrop(image, ctx, crop, retry)
        const result = await wait(worker.recognize(canvas))
        signal.throwIfAborted()
        const parsed = readTD3(result.data.text)
        if (!parsed) continue
        if (reading && (reading.number !== parsed.number || reading.expiry !== parsed.expiry)) return
        if (reading?.family && parsed.family) {
          if (reading.family !== parsed.family || reading.given !== parsed.given) {
            return {number: parsed.number, expiry: parsed.expiry}
          }
          for (const key of ['birth', 'gender', 'issuer', 'nationality'] as const) {
            if (reading[key] !== parsed[key]) delete parsed[key]
          }
        }
        if (!reading || parsed.family) reading = parsed
      }
      if (reading?.family) return reading
    }
    return reading
  } finally {
    signal.removeEventListener('abort', cancel)
    canvas.width = canvas.height = 0
    void decoding?.then(image => image.close()).catch(() => {})
    void loading?.then(worker => worker.terminate()).catch(() => {})
  }
}
