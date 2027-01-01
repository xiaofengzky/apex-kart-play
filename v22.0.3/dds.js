function maskShift(mask) {
 if (!mask) return {shift: 0, max: 1}
 let shift = 0, m = mask >>> 0
 while ((m & 1) === 0) { m >>>= 1; shift++ }
 return {shift, max: m}
}

// Decode DDS directly into straight-alpha RGBA pixels BEFORE touching any 2D canvas.
// AC stores specular/detail masks in DXT5 alpha, so premultiplied canvas putImageData
// with alpha=0 would otherwise wipe out RGB channels to black.
export function decodeDDS(bytes, {opaque = false, flipNormalY = false} = {}) {
 const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
 if (b.length < 128) return null
 const d = new DataView(b.buffer, b.byteOffset, b.length)
 if (d.getUint32(0, true) !== 0x20534444) return null
 const h = d.getUint32(12, true), w = d.getUint32(16, true)
 if (!w || !h || w > 8192 || h > 8192) return null
 const fourcc = String.fromCharCode(b[84], b[85], b[86], b[87])
 const out = new Uint8ClampedArray(w * h * 4)

 if (fourcc === 'DXT1' || fourcc === 'DXT3' || fourcc === 'DXT5') {
  const sz = fourcc === 'DXT1' ? 8 : 16
  if (128 + Math.ceil(w / 4) * Math.ceil(h / 4) * sz > b.length) return null
  let i = 128
  const palette = new Uint8Array(16), alphas = new Uint8Array(8)
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4, i += sz) {
   const j = i + sz - 8
   const c0 = d.getUint16(j, true), c1 = d.getUint16(j + 2, true), idx = d.getUint32(j + 4, true)
   for (let a = 0; a < 2; a++) {
    const c = a ? c1 : c0
    palette[a * 4] = Math.round(((c >> 11) & 31) * 255 / 31)
    palette[a * 4 + 1] = Math.round(((c >> 5) & 63) * 255 / 63)
    palette[a * 4 + 2] = Math.round((c & 31) * 255 / 31)
    palette[a * 4 + 3] = 255
   }
   for (let n = 0; n < 4; n++) {
    const a = palette[n], f = palette[4 + n]
    if (c0 <= c1 && sz === 8) {
     palette[8 + n] = (a + f) >> 1
     palette[12 + n] = 0
    } else {
     palette[8 + n] = Math.round((2 * a + f) / 3)
     palette[12 + n] = Math.round((a + 2 * f) / 3)
    }
   }
   if (fourcc === 'DXT5') {
    alphas[0] = b[i]; alphas[1] = b[i + 1]
    const n = alphas[0] > alphas[1] ? 7 : 5
    alphas[6] = 0; alphas[7] = 255
    for (let k = 1; k < n; k++) alphas[k + 1] = Math.round(((n - k) * alphas[0] + k * alphas[1]) / n)
   }
   for (let k = 0; k < 16; k++) {
    const u = x + (k & 3), v = y + (k >> 2)
    if (u >= w || v >= h) continue
    const offset = (v * w + u) * 4, l = ((idx >>> (k * 2)) & 3) * 4
    let r = palette[l], g = palette[l + 1], bl = palette[l + 2]
    if (flipNormalY) {
     if (r + g + bl < 15) { r = 128; g = 128; bl = 255 }
     else g = 255 - g
    }
    out[offset] = r
    out[offset + 1] = g
    out[offset + 2] = bl
    if (opaque) {
     out[offset + 3] = 255
    } else if (sz === 8) {
     out[offset + 3] = palette[l + 3]
    } else if (fourcc === 'DXT3') {
     out[offset + 3] = ((b[i + (k >> 1)] >> ((k & 1) * 4)) & 15) * 17
    } else {
     const s = i + 2 + ((k * 3) >> 3)
     out[offset + 3] = alphas[((b[s] | (b[s + 1] << 8)) >> ((3 * k) & 7)) & 7]
    }
   }
  }
  return {width: w, height: h, data: out}
 }

 if (fourcc === '\0\0\0\0') {
  const bpp = d.getUint32(88, true)
  const rMask = d.getUint32(92, true), gMask = d.getUint32(96, true)
  const bMask = d.getUint32(100, true), aMask = d.getUint32(104, true)
  const step = bpp >> 3
  if (![1, 2, 3, 4].includes(step) || 128 + w * h * step > b.length) return null
  const rM = maskShift(rMask), gM = maskShift(gMask), bM = maskShift(bMask), aM = maskShift(aMask)
  const isLuma = !gMask && !bMask && rMask
  for (let p = 0, src = 128; p < w * h * 4; p += 4, src += step) {
   let v = b[src]
   if (step >= 2) v |= b[src + 1] << 8
   if (step >= 3) v |= b[src + 2] << 16
   if (step === 4) v |= b[src + 3] << 24
   let r = Math.round((((v & rMask) >>> rM.shift) * 255) / rM.max)
   let g = isLuma ? r : Math.round((((v & gMask) >>> gM.shift) * 255) / gM.max)
   let bl = isLuma ? r : Math.round((((v & bMask) >>> bM.shift) * 255) / bM.max)
   const a = opaque || !aMask ? 255 : Math.round((((v & aMask) >>> aM.shift) * 255) / aM.max)
   if (flipNormalY) {
    if (bl < 115 && r < 65 && g < 65) { r = 128; g = 128; bl = 255 }
    else g = 255 - g
   }
   out[p] = r
   out[p + 1] = g
   out[p + 2] = bl
   out[p + 3] = a
  }
  return {width: w, height: h, data: out}
 }

 return null
}
