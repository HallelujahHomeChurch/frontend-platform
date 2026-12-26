import { expect, it } from 'vitest'
import { bandLighting, findCrops, locateBand } from './passport-band.js'

it.each([-8,0,6])('locates two rows above the old bottom crop at %i degrees', degrees => {
  const width = 640
  const height = 620
  const pixels = new Uint8Array(width * height).fill(255)
  const angle = degrees * Math.PI / 180
  for (let i=0; i<44; i++) {
    for (const row of [220,252]) {
      for (const offset of [0,6]) {
        const x = 36 + i*13 + offset
        const y = row + Math.round((x - width/2) * Math.tan(angle))
        for (let dy=-7; dy<=7; dy++) pixels.fill(0,(y+dy)*width+x,(y+dy)*width+x+3)
      }
    }
  }
  const found = locateBand(pixels,width,height)
  expect(found).toBeDefined()
  expect(Math.abs(found!.center-236)).toBeLessThan(10)
  expect(Math.abs(found!.angle-angle)).toBeLessThan(0.022)
})

it('does not invent a band on a blank page', () => {
  expect(locateBand(new Uint8Array(640*480),640,480)).toBeUndefined()
})

it('keeps the bottom fallback when a header resembles the MRZ, without generating extra rotations', () => {
  const width = 640, height = 640
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (const row of [90, 120]) {
    for (let y = row; y < row+16; y++) {
      for (let x = 40; x < width-40; x += 12) data.fill(0, 4*(y*width+x), 4*(y*width+x+4))
    }
  }
  const noop = () => {}
  const ctx = {
    canvas: {}, fillRect: noop, translate: noop, scale: noop, rotate: noop, drawImage: noop,
    getImageData: () => ({data, height}),
  } as unknown as CanvasRenderingContext2D
  const crops = findCrops({width, height} as ImageBitmap, ctx)
  expect(crops.filter(c => !c.fallback)).toHaveLength(5)
  expect(crops.filter(c => c.fallback).map(c => c.turn).sort()).toEqual([0, 1, 2, 3])
  expect(crops.some(c => c.turn === 0 && c.center < 150)).toBe(true)
  expect(crops.some(c => c.turn === 0 && c.center > 500)).toBe(true)
})

it.each([['shadow', 95], ['glare', 254], [undefined, 215]] as const)(
  'distinguishes %s from an evenly lit band', (issue, brightness) => {
    const width = 400, height = 64
    const pixels = new Uint8ClampedArray(4*width*height).fill(222)
    for (let y = 0; y < height; y++) {
      pixels.fill(brightness, 4*(y*width+120), 4*(y*width+180))
    }
    expect(bandLighting(pixels, width, height)).toBe(issue)
    expect(bandLighting(pixels.fill(brightness), width, height)).toBeUndefined()
  },
)

it('distinguishes adjacent fading from uniform or isolated faint ink and a shadow', () => {
  const width = 400, height = 64
  const pixels = new Uint8ClampedArray(width*height*4).fill(235)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x += 10) pixels.fill(145,4*(y*width+x),4*(y*width+x+4))
  }
  expect(bandLighting(pixels,width,height)).toBeUndefined()
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x += 10) {
      if (x !== 150 && x !== 200) pixels.fill(36,4*(y*width+x),4*(y*width+x+4))
    }
  }
  expect(bandLighting(pixels,width,height)).toBeUndefined()
  for (let y = 0; y < height; y++) pixels.fill(145,4*(y*width+160),4*(y*width+164))
  expect(bandLighting(pixels,width,height)).toBe('glare')
  for (let y = 0; y < height; y++) pixels.fill(90,4*(y*width+240),4*(y*width+280))
  expect(bandLighting(pixels,width,height)).toBe('shadow')
})
