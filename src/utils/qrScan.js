'use client'

/**
 * QR decoding for the admin scanner.
 *
 * Native BarcodeDetector handles supported browsers. jsQR runs a cheap pass on
 * every frame. zxing-wasm (ZXing in WebAssembly) handles low contrast, glare and
 * rotated codes. A deep jsQR pass runs every few frames for pale or small codes.
 */

import jsQR from 'jsqr'

const QUICK_WIDTH = 640
const DEEP_WIDTH = 960
const TURNED_WIDTH = 640

let scratch = null
let warned = false
let zxing = null

function scratchCanvas() {
    if (typeof document === 'undefined') return null
    if (!scratch) scratch = document.createElement('canvas')
    return scratch
}

function clampByte(value) {
    return value < 0 ? 0 : value > 255 ? 255 : value
}

/** Stretch the crop to full black-to-white. Returns false on a flat frame. */
export function stretchContrast(image) {
    const data = image.data
    if (data.length < 4) return false

    let low = 255
    let high = 0
    for (let i = 0; i < data.length; i += 4) {
        const luma = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
        if (luma < low) low = luma
        if (luma > high) high = luma
    }

    if (high - low < 24) return false

    const scale = 255 / (high - low)
    for (let i = 0; i < data.length; i += 4) {
        data[i] = clampByte((data[i] - low) * scale)
        data[i + 1] = clampByte((data[i + 1] - low) * scale)
        data[i + 2] = clampByte((data[i + 2] - low) * scale)
    }
    return true
}

/** Greyscale and sharpen the crop in place. Helps soft, hand-held codes. */
export function sharpenInPlace(image) {
    const { data, width, height } = image
    if (width < 3 || height < 3) return

    const gray = new Uint8ClampedArray(width * height)
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
        gray[p] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
    }

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const p = y * width + x
            const centre = gray[p]
            const left = gray[x > 0 ? p - 1 : p]
            const right = gray[x < width - 1 ? p + 1 : p]
            const up = gray[y > 0 ? p - width : p]
            const down = gray[y < height - 1 ? p + width : p]
            const edge = clampByte(centre * 5 - left - right - up - down)
            data[p * 4] = edge
            data[p * 4 + 1] = edge
            data[p * 4 + 2] = edge
            data[p * 4 + 3] = 255
        }
    }
}

/** Local black-and-white cut with a white quiet zone. Helps pale screens. */
export function binarizeWithQuietZone(image) {
    const { data, width, height } = image
    if (width < 16 || height < 16) return null

    const stride = width + 1
    const sum = new Float64Array(stride * (height + 1))
    for (let y = 0; y < height; y += 1) {
        let rowSum = 0
        for (let x = 0; x < width; x += 1) {
            const i = (y * width + x) * 4
            rowSum += (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
            sum[(y + 1) * stride + (x + 1)] = sum[y * stride + (x + 1)] + rowSum
        }
    }

    const radius = Math.max(12, Math.round(width * 0.045))
    const offset = 14
    const pad = Math.max(8, Math.round(width * 0.06))
    const outWidth = width + pad * 2
    const outHeight = height + pad * 2
    const out = new Uint8ClampedArray(outWidth * outHeight * 4)
    out.fill(255)

    for (let y = 0; y < height; y += 1) {
        const y0 = Math.max(0, y - radius)
        const y1 = Math.min(height - 1, y + radius)
        for (let x = 0; x < width; x += 1) {
            const x0 = Math.max(0, x - radius)
            const x1 = Math.min(width - 1, x + radius)
            const area = (x1 - x0 + 1) * (y1 - y0 + 1)
            const total =
                sum[(y1 + 1) * stride + (x1 + 1)] -
                sum[y0 * stride + (x1 + 1)] -
                sum[(y1 + 1) * stride + x0] +
                sum[y0 * stride + x0]
            const mean = total / area
            const i = (y * width + x) * 4
            const luma = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000
            const value = luma < mean - offset ? 0 : 255
            const to = ((y + pad) * outWidth + (x + pad)) * 4
            out[to] = value
            out[to + 1] = value
            out[to + 2] = value
            out[to + 3] = 255
        }
    }

    return { data: out, width: outWidth, height: outHeight }
}

function turnOf(image) {
    const { data, width, height } = image
    const turned = new Uint8ClampedArray(data.length)
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const from = (y * width + x) * 4
            const to = (x * height + (height - 1 - y)) * 4
            turned[to] = data[from]
            turned[to + 1] = data[from + 1]
            turned[to + 2] = data[from + 2]
            turned[to + 3] = 255
        }
    }
    return { data: turned, width: height, height: width }
}

/** Raw text of the first QR inside a slice of the frame. */
export function decodeQrTextInRegion(
    source,
    from = 0,
    to = 1,
    top = 0,
    bottom = 1,
    zoom = true,
    deep = true,
) {
    const canvas = scratchCanvas()
    if (!canvas || source.width === 0 || source.height === 0) return null

    const fromX = Math.max(0, Math.min(1, from))
    const toX = Math.max(fromX, Math.min(1, to))
    const fromY = Math.max(0, Math.min(1, top))
    const toY = Math.max(fromY, Math.min(1, bottom))
    const sliceWidth = Math.round(source.width * (toX - fromX))
    const sliceHeight = Math.round(source.height * (toY - fromY))
    if (sliceWidth < 8 || sliceHeight < 8) return null

    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null

    const grab = (targetWidth) => {
        const scale = Math.min(1, targetWidth / sliceWidth)
        const width = Math.max(1, Math.round(sliceWidth * scale))
        const height = Math.max(1, Math.round(sliceHeight * scale))
        canvas.width = width
        canvas.height = height
        ctx.drawImage(
            source,
            Math.round(source.width * fromX),
            Math.round(source.height * fromY),
            sliceWidth,
            sliceHeight,
            0,
            0,
            width,
            height,
        )
        return ctx.getImageData(0, 0, width, height)
    }

    const decode = (image, mode) => {
        try {
            return jsQR(image.data, image.width, image.height, { inversionAttempts: mode })?.data || null
        } catch (error) {
            if (!warned) {
                warned = true
                console.warn('QR decode failed:', error)
            }
            return null
        }
    }

    // Quick: one grab, both polarities. Most codes land here.
    const quick = grab(QUICK_WIDTH)
    const straight = decode(quick, 'dontInvert')
    if (straight) return straight

    // jsQR 1.4.0 breaks with 'onlyInvert'; 'invertFirst' reads inverted codes.
    const darkMode = decode(quick, 'invertFirst')
    if (darkMode) return darkMode

    if (!deep) return null

    // Deep 1: sharper, full tonal range, both polarities.
    const clean = grab(DEEP_WIDTH)
    sharpenInPlace(clean)
    if (stretchContrast(clean)) {
        const sharpened = decode(clean, 'attemptBoth')
        if (sharpened) return sharpened
    }

    // Deep 2: quarter turn, for a phone on its side.
    const turned = turnOf(grab(TURNED_WIDTH))
    const rotated = decode(turned, 'attemptBoth')
    if (rotated) return rotated

    // Deep 3: local black-and-white with a white border, for a pale code.
    const flat = binarizeWithQuietZone(grab(DEEP_WIDTH))
    if (flat) {
        const pale = decode(flat, 'attemptBoth')
        if (pale) return pale
    }

    // Deep 4: the centre 60%, for a small or glossy code.
    if (zoom) {
        const cx = (fromX + toX) / 2
        const cy = (fromY + toY) / 2
        const hw = (toX - fromX) * 0.3
        const hh = (toY - fromY) * 0.3
        const centred = decodeQrTextInRegion(
            source,
            cx - hw,
            cx + hw,
            cy - hh,
            cy + hh,
            false,
            true,
        )
        if (centred) return centred
    }

    return null
}

/** Whole-frame jsQR decode. Set deep=false for the cheap pass. */
export function decodeQrText(source, deep = true) {
    return decodeQrTextInRegion(source, 0, 1, 0, 1, true, deep)
}

function loadZxing() {
    zxing ??= (async () => {
        const mod = await import('zxing-wasm/reader')
        mod.prepareZXingModule({
            overrides: {
                locateFile: (path) =>
                    path.endsWith('.wasm') ? '/zxing_reader.wasm' : path,
            },
        })
        return mod.readBarcodes
    })()
    return zxing
}

/** Start loading the local WASM reader before the first hard code arrives. */
export function warmZxing() {
    loadZxing().catch(() => {})
}

/** Raw text of a QR in an ImageData frame, read by ZXing in WebAssembly. */
export async function decodeQrTextWithZxing(image) {
    try {
        const readBarcodes = await loadZxing()
        const results = await readBarcodes(image, {
            formats: ['QRCode'],
            tryHarder: true,
            tryRotate: true,
            tryInvert: true,
            maxNumberOfSymbols: 1,
        })
        const hit = results.find((result) => result.text)
        return hit?.text || null
    } catch {
        return null
    }
}
