'use client'

function parseHexRgb(hex: string): [number, number, number] | null {
  if (!hex.startsWith('#')) return null
  if (hex.length === 4) {
    return [
      parseInt(hex.charAt(1) + hex.charAt(1), 16),
      parseInt(hex.charAt(2) + hex.charAt(2), 16),
      parseInt(hex.charAt(3) + hex.charAt(3), 16),
    ]
  }
  if (hex.length === 7) {
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16),
    ]
  }
  return null
}

function parseChannel(raw: string): number {
  if (raw.endsWith('%')) {
    return Math.round((Math.min(100, Math.max(0, Number(raw.slice(0, -1)))) / 100) * 255)
  }
  return Number(raw)
}

function parseColorRgba(color: string): [number, number, number, number] | null {
  const trimmed = color.trim()
  const hex = parseHexRgb(trimmed)
  if (hex) return [hex[0], hex[1], hex[2], 1]
  const match = trimmed.match(
    /^rgba?\(\s*([\d.]+%?)\s*,\s*([\d.]+%?)\s*,\s*([\d.]+%?)(?:\s*,\s*([\d.]+))?\s*\)$/
  )
  if (!match || !match[1] || !match[2] || !match[3]) return null
  const alpha = match[4] === undefined ? 1 : Number(match[4])
  return [parseChannel(match[1]), parseChannel(match[2]), parseChannel(match[3]), alpha]
}

function parseOpaqueComputedBg(el: Element): [number, number, number] | null {
  const rgba = parseColorRgba(window.getComputedStyle(el).backgroundColor)
  if (!rgba || rgba[3] < 0.85) return null
  return [rgba[0], rgba[1], rgba[2]]
}

export function resolveContrastColor(
  el: Element | null,
  baseColor: string,
  invertedColor: string,
  explicitInvert: boolean
): string {
  if (explicitInvert) return invertedColor
  const target = el?.closest('a, button, [role~="button"]') ?? el
  const bg = target ? parseOpaqueComputedBg(target) : null
  if (!bg) return baseColor

  const [r, g, b] = bg
  const baseRgb = parseColorRgba(baseColor)
  const closeToBase = baseRgb
    ? Math.hypot(r - baseRgb[0], g - baseRgb[1], b - baseRgb[2]) < 120
    : false
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  const isIndigoButton = b > r + 20 && b > g + 20 && luminance < 0.35
  if (!closeToBase && !isIndigoButton) return baseColor
  return luminance < 0.45 ? '#ffffff' : '#10111a'
}

export function hexToRgba(color: string, alpha: number): string {
  const rgba = color ? parseColorRgba(color) : null
  if (rgba) return `rgba(${rgba[0]},${rgba[1]},${rgba[2]},${alpha})`
  return `rgba(0,0,0,${alpha})`
}
