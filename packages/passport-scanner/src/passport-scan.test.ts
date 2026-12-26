import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {scanPassport} from './index.js'

const {createWorker} = vi.hoisted(() => ({createWorker: vi.fn()}))
vi.mock('tesseract.js', () => ({createWorker, OEM: {}, PSM: {}}))
vi.mock('./passport-band.js', () => ({
  findCrops: () => [...Array(5).fill({}), ...Array(4).fill({fallback: true})],
  drawCrop: vi.fn(),
}))

const assets = {workerPath: '/worker.js', corePath: '/core.js', langPath: '/models'}
const file = new File([], 'photo.jpg')
const bitmap = {width: 800, height: 600, close: vi.fn()}
const canvas = {width: 640, height: 480, getContext: () => ({})}
const worker = {setParameters: vi.fn(), recognize: vi.fn(), terminate: vi.fn()}
const sample = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10'
const partial = sample.replace('<\n', 'A\n')
const signal = new AbortController().signal

beforeEach(() => {
  vi.setSystemTime(new Date('2011-02-02Z'))
  vi.stubGlobal('document', {createElement: () => canvas})
  vi.stubGlobal('location', {origin: 'https://local.test'})
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap))
  createWorker.mockResolvedValue(worker)
  worker.recognize.mockResolvedValue({data: {text: ''}})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('uses local assets without cache and cleans up on success', async () => {
  worker.recognize.mockResolvedValue({data: {text: sample}})
  await expect(scanPassport(file, signal, assets)).resolves.toMatchObject({given: 'ANNA MARIA'})
  expect(createWorker).toHaveBeenCalledWith('mrz', undefined, expect.objectContaining({
    workerPath: 'https://local.test/worker.js', corePath: 'https://local.test/core.js',
    langPath: 'https://local.test/models', workerBlobURL: false, cacheMethod: 'none',
  }))
  expect(worker.recognize).toHaveBeenCalledTimes(2)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(bitmap.close).toHaveBeenCalledOnce()
  expect(canvas).toMatchObject({width: 0, height: 0})
})

it.each(['workerPath', 'corePath', 'langPath'])('rejects an external %s before starting OCR', async key => {
  await expect(scanPassport(file, signal, {...assets, [key]: '//outside.test/asset.js'}))
    .rejects.toThrow('invalid_ocr_asset')
  expect(createWorker).not.toHaveBeenCalled()
})

it('aborts before the worker finishes loading and terminates a late worker', async () => {
  const controller = new AbortController()
  let finish!: (value: typeof worker) => void
  createWorker.mockImplementationOnce(() => new Promise(resolve => {
    finish = resolve
    controller.abort()
  }))
  await expect(scanPassport(file, controller.signal, assets)).rejects.toMatchObject({name: 'AbortError'})
  finish(worker)
  await Promise.resolve()
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(worker.setParameters).not.toHaveBeenCalled()
})

it('rejects a failed model even if createWorker never settles', async () => {
  createWorker.mockImplementationOnce((_language, _mode, options) => {
    options.errorHandler('sensitive failure details')
    return new Promise(() => {})
  })
  await expect(scanPassport(file, signal, assets)).rejects.toThrow('ocr_failed')
  expect(createImageBitmap).not.toHaveBeenCalled()
})

it('stops a hanging job at the consumer deadline and ignores a late reply', async () => {
  const controller = new AbortController()
  let finish!: (value: unknown) => void
  worker.recognize.mockImplementationOnce(() => new Promise(resolve => {
    finish = resolve
    controller.abort(new DOMException('timed out', 'TimeoutError'))
  }))
  await expect(scanPassport(file, controller.signal, assets)).rejects.toMatchObject({name: 'TimeoutError'})
  finish({data: {text: sample}})
  expect(worker.recognize).toHaveBeenCalledOnce()
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(bitmap.close).toHaveBeenCalledOnce()
})

it.each([sample, partial])('rejects conflicting checked numbers across attempts %#', async first => {
  // A ten-step difference in one position still passes TD3 checks.
  worker.recognize.mockResolvedValueOnce({data: {text: first}})
    .mockResolvedValueOnce({data: {text: sample.replace('L898', 'B898')}})
  await expect(scanPassport(file, signal, assets)).resolves.toBeUndefined()
  expect(worker.recognize).toHaveBeenCalledTimes(2)
})

it.each([partial, sample.replace('ANNA', 'ANNE')])('only suggests checked fields on uncertain names %#', async text => {
  worker.recognize.mockResolvedValueOnce({data: {text}})
  if (text !== partial) worker.recognize.mockResolvedValueOnce({data: {text: sample}})
  await expect(scanPassport(file, signal, assets)).resolves.toEqual({number: 'L898902C3', expiry: '2012-04-15'})
})

it('discards disputed optional values without losing agreed fields', async () => {
  const first = sample.replaceAll('UTO', 'TWN')
  const second = first.replaceAll('TWN', 'JPN').replace('7408122F', '7408052M')
  worker.recognize.mockResolvedValueOnce({data: {text: first}}).mockResolvedValueOnce({data: {text: second}})
  await expect(scanPassport(file, signal, assets)).resolves.toEqual({
    family: 'ERIKSSON', given: 'ANNA MARIA', number: 'L898902C3', expiry: '2012-04-15',
  })
})

it('bounds empty retries and cross-checks a late fallback result', async () => {
  await expect(scanPassport(file, signal, assets)).resolves.toBeUndefined()
  expect(worker.recognize).toHaveBeenCalledTimes(14)
  worker.recognize.mockClear()
  worker.recognize.mockImplementation(async () => ({
    data: {text: worker.recognize.mock.calls.length >= 14 ? sample : ''},
  }))
  await expect(scanPassport(file, signal, assets)).resolves.toMatchObject({family: 'ERIKSSON'})
  expect(worker.recognize).toHaveBeenCalledTimes(15)
})
