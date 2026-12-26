// Score pairs of parallel stroke rows on a thumbnail. A clear gap between
// the rows is more useful than a strong edge along the page border.
export function locateBand(gray: Uint8Array, width: number, height: number) {
  const edges: number[] = []
  for (let y = 1; y < height - 1; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x
      if (Math.abs(gray[i - 1] - gray[i + 1]) > 26) edges.push(i)
    }
  }
  if (!edges.length || edges.length > gray.length / 3) return
  const pad = Math.ceil(width * 0.14)
  let band: {angle: number; center: number; score: number} | undefined
  for (let half = -24; half <= 24; half++) {
    const angle = half * Math.PI / 360
    const slope = Math.tan(angle)
    const counts = new Uint16Array(height + pad * 2)
    const shifts = Int16Array.from({length: width}, (_, x) => pad - Math.round((x - width / 2) * slope))
    for (const i of edges) counts[Math.floor(i / width) + shifts[i % width]]++
    const rows = new Float32Array(counts.length)
    for (let y = 2; y < counts.length - 2; y++) {
      rows[y] = (counts[y-2] + counts[y-1] + counts[y] + counts[y+1] + counts[y+2]) / 5
    }
    for (let y = pad; y < height+pad; y++) {
      if (rows[y] < width * 0.055) continue
      for (let gap = Math.round(width * 0.024); gap <= width * 0.072 && y+gap < height+pad; gap++) {
        const low = Math.min(rows[y], rows[y+gap])
        const valley = rows[y+Math.round(gap/2)]
        const score = (low - valley * 0.8) / width
        if (score > (band?.score ?? 0) && low > width * 0.055) {
          band = {angle, center: y + gap/2 - pad, score}
        }
      }
    }
  }
  return band
}

type Crop = {turn: number; angle: number; center: number; height: number; mirror?: boolean; fallback?: boolean}

function draw(image: ImageBitmap, ctx: CanvasRenderingContext2D, crop: Crop, width: number) {
  const {canvas} = ctx
  const sideways = crop.turn % 2
  const scale = width / (sideways ? image.height : image.width)
  canvas.width = width
  canvas.height = Math.max(1, Math.round(crop.height * scale))
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.scale(crop.mirror ? -scale : scale, scale)
  ctx.rotate(-crop.angle)
  ctx.translate(0, (sideways ? image.width : image.height) / 2 - crop.center)
  ctx.rotate(crop.turn * Math.PI / 2)
  ctx.drawImage(image, -image.width / 2, -image.height / 2)
}

export function findCrops(image: ImageBitmap, ctx: CanvasRenderingContext2D) {
  const order = image.width >= image.height ? [0, 1] : [1, 0]
  const bands = []
  const bottom: Crop[] = []
  for (const turn of order) {
    const w = turn ? image.height : image.width
    const h = turn ? image.width : image.height
    if (w < 240) continue
    for (const direction of [turn, turn+2]) {
      const height = Math.min(w * 0.35, h * 0.34)
      bottom.push({turn: direction, angle: 0, center: h - height/2, height, fallback: true})
    }
    // A half turn reverses both axes, so only two projections are needed.
    const width = Math.min(640, w, Math.round(1000 * w / h))
    draw(image, ctx, {turn, angle: 0, center: h/2, height: h}, width)
    const {data, height} = ctx.getImageData(0, 0, width, ctx.canvas.height)
    const gray = new Uint8Array(width * height)
    for (let i = 0; i < gray.length; i++) gray[i] = (data[i*4] + 2*data[i*4+1] + data[i*4+2]) / 4
    const band = locateBand(gray, width, height)
    if (!band) continue
    const center = band.center * w / width
    const pair = [
      {turn, angle: band.angle, center, height: w * 0.16},
      {turn: turn+2, angle: band.angle, center: h-center, height: w * 0.16},
    ]
    if (center < h/2) pair.reverse()
    bands.push({score: band.score, pair})
  }
  bands.sort((a,b) => b.score - a.score)
  // A dense header can outrank the MRZ. Keep the fixed bottom crop for
  // every direction, even those that had a detected band.
  const ranked: Crop[] = bands.flatMap(b => b.pair)
  if (ranked.length) ranked.splice(1, 0, {...ranked[0], mirror: true})
  return [...ranked, ...bottom]
}

export type PassportLighting = 'glare' | 'shadow'

// Sample the middle of the detected rows. Require a local change in the
// paper itself: a uniformly bright page or a dark border is not glare.
export function bandLighting(data: Uint8ClampedArray, width: number, height: number): PassportLighting | undefined {
  const step = Math.max(1, Math.round(width / 40))
  let dark = 0, bright = 0, normal = 0, ink = 0, streak = 0, faded = false
  for (let left = step * 2; left + step <= width - step * 2; left += step) {
    let paper = 0, clipped = 0, count = 0, black = 0, grayInk = 0
    for (let y = Math.floor(height / 3); y < 2 * height / 3; y += 2) {
      for (let x = left; x < left + step; x += 2) {
        const i = 4 * (y * width + x)
        const gray = (data[i] + 2 * data[i+1] + data[i+2]) / 4
        if (gray > paper) paper = gray
        if (gray >= 250) clipped++
        if (gray < 80) black++
        else if (gray < 200) grayInk++
        count++
      }
    }
    // Specular light can wash out ink before the paper clips. Require
    // legible ink elsewhere so uniformly faint pages retain their normal path.
    if (black > count * 0.02) ink++
    const faint = black <= count * 0.02 && grayInk > count * 0.02 && count - black - grayInk > count / 4
    streak = faint ? streak + 1 : 0
    if (streak >= 2) faded = true
    if (paper < 175) dark++
    else if (clipped > count * 0.6) bright++
    else if (paper > 200) normal++
  }
  if (normal < 8) return
  if (dark >= 2) return 'shadow'
  if (bright >= 2 || (ink >= 16 && faded)) return 'glare'
}

// A summed-area table keeps the moving mean around each stroke linear
// in the pixel count, without seams at the boundaries of a shadow.
function flatten(data: Uint8ClampedArray, width: number, height: number, gain = 3, offset = 4) {
  const stride = width + 1
  const sum = new Uint32Array(stride * (height + 1))
  for(let y = 0; y < height; y++) {
    let row = 0
    for(let x = 0; x < width; x++) {
      const i = 4*(y*width + x)
      const gray = (data[i] + 2*data[i+1] + data[i+2]) >> 2
      data[i] = gray
      row += gray
      sum[(y+1)*stride+x+1] = sum[y*stride+x+1] + row
    }
  }
  const r = Math.max(1, Math.round(width / 96))
  for (let y = 0; y < height; y++) {
    const top = Math.max(0,y-r), bottom = Math.min(height,y+r+1)
    for (let x = 0; x < width; x++) {
      const left = Math.max(0,x-r), right = Math.min(width,x+r+1)
      const avg = (sum[bottom*stride+right] - sum[bottom*stride+left] - sum[top*stride+right] + sum[top*stride+left])/((bottom-top)*(right-left))
      const i = 4*(y*width+x)
      data[i] = data[i+1] = data[i+2] = 255 + (data[i] - avg + offset)*gain
    }
  }
}

// Estimate paper and ink levels in patches about one glyph wide.
// Limit gain on washed-out patches to avoid amplifying JPEG noise.
function contrast(data: Uint8ClampedArray, width: number, height: number, boost?: number, offset = 5) {
  const step = Math.max(1, Math.round(width / (boost ? 72 : 36)))
  for (let top = 0; top < height; top += step) {
    for (let left = 0; left < width; left += step) {
      const end = Math.min(left + step, width)
      const bottom = Math.min(top + step, height)
      let min = 255, max = 0
      for (let y = top; y < bottom; y++) {
        for (let i = 4*(y*width+left); i < 4*(y*width+end); i += 4) {
          const gray = (data[i] + 2*data[i+1] + data[i+2]) / 4
          data[i] = gray
          min = Math.min(min, gray)
          max = Math.max(max, gray)
        }
      }
      const gain = boost ?? 280 / Math.max(55, max - min)
      for (let y = top; y < bottom; y++) {
        for (let i = 4*(y*width+left); i < 4*(y*width+end); i += 4) {
          data[i] = data[i+1] = data[i+2] = 255 + (data[i] - max + offset) * gain
        }
      }
    }
  }
}

export function drawCrop(image: ImageBitmap, ctx: CanvasRenderingContext2D, crop: Crop,
  pass: number | 'checkName', lighting?: 'detect' | PassportLighting) {
  const w = crop.turn % 2 ? image.height : image.width
  const width = Math.min(1600, w * 2)
  const scales = lighting === 'shadow' ? [1450, 1600, 1500, 1450, 1400]
    : lighting === 'glare' ? [1450, 1600, 1400, 1400] : [1450, 1600, 1480, 1600, 1450]
  // Check spelling at a distinct scale from both glare contrast passes.
  const checkScale = lighting === 'glare' ? 1500 : 1400
  const scale = pass === 'checkName' ? checkScale : scales[pass]
  draw(image, ctx, crop, Math.round(width * scale / 1600))
  const {height} = ctx.canvas
  const pixels = ctx.getImageData(0, 0, ctx.canvas.width, height)
  const {data, width: size} = pixels
  const issue = lighting === 'detect' && !crop.fallback ? bandLighting(data, size, height) : undefined
  if (lighting === 'shadow' && pass !== 'checkName') {
    // Keep the first ordinary read. Use a moving mean to remove the shadow edge.
    if (pass === 4) contrast(data, size, height, 6)
    else flatten(data, size, height, 6)
  } else if (issue === 'glare' || lighting === 'glare') {
    // Cross-check half-glyph contrast against a moving mean. The smaller
    // retry trades a higher noise floor for a different stroke boundary.
    if (pass === 0) contrast(data, size, height, 6)
    else if (pass === 1) flatten(data, size, height, 12, 6)
    else if (pass === 2) contrast(data, size, height, 10, 12)
    else flatten(data, size, height, 6)
  } else if (pass !== 'checkName' && pass >= 2) flatten(data, size, height)
  else contrast(data, size, height)
  ctx.putImageData(pixels, 0, 0)
  return issue
}
