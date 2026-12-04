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

function parseComputedBg(el: Element): [number, number, number] | null {
  const match = window
    .getComputedStyle(el)
    .backgroundColor.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/)
  if (!match) return null
  if (match[4] !== undefined && Number(match[4]) <= 0.2) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function resolveContrastColor(
  el: Element | null,
  baseColor: string,
  invertedColor: string,
  explicitInvert: boolean
): string {
  if (explicitInvert) return invertedColor
  const target = el?.closest('a, button, [role~="button"]') ?? el
  const bg = target ? parseComputedBg(target) : null
  if (!bg) return baseColor

  const [r, g, b] = bg
  const baseRgb = parseHexRgb(baseColor)
  const closeToBase = baseRgb
    ? Math.hypot(r - baseRgb[0], g - baseRgb[1], b - baseRgb[2]) < 120
    : false
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  const isIndigoButton = b > r + 20 && b > g + 20 && luminance < 0.35
  if (!closeToBase && !isIndigoButton) return baseColor
  return luminance < 0.45 ? '#ffffff' : '#10111a'
}

export function hexToRgba(color: string, alpha: number): string {
  if (!color) return `rgba(0,0,0,${alpha})`
  if (color.startsWith('rgba')) {
    return color.replace(
      /rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*[^)]+\)/,
      (_, r, g, b) => `rgba(${r},${g},${b},${alpha})`
    )
  }
  if (color.startsWith('rgb(')) return `rgba(${color.slice(4, -1)},${alpha})`
  const rgb = parseHexRgb(color)
  if (rgb) return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
  return `rgba(0,0,0,${alpha})`
}
