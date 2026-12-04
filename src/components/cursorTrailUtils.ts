'use client'

export interface CursorDotTrailProps {
  color?: string
  darkColor?: string
  colorInverted?: string
  darkColorInverted?: string
  size?: number
  hoverSize?: number
  borderWidth?: number
  spring?: number
  friction?: number
  trailDuration?: number
  transitionSpeed?: number
}

export interface TrailPoint {
  x: number
  y: number
  age: number
}

export interface CursorVisualState {
  ballX: number
  ballY: number
  radius: number
  fillOpacity: number
  strokeOpacity: number
  lineOpacity: number
  lineWidth: number
  isLink: boolean
  hideDot: boolean
}

export interface CursorRuntimeState {
  active: boolean
  initialized: boolean
  animId: number
  lastTime: number
  viewportW: number
  viewportH: number
  points: TrailPoint[]
  ball: { x: number; y: number }
  target: { x: number; y: number }
  velocity: { x: number; y: number }
  radius: number
  fillOpacity: number
  strokeOpacity: number
  lineOpacity: number
  lineWidth: number
  lineTargetWidth: number
  lineProgress: number
}

export interface ResolvedTrailConfig {
  color: string
  darkColor: string
  colorInverted: string
  darkColorInverted: string
  size: number
  hoverSize: number
  borderWidth: number
  spring: number
  friction: number
  trailDuration: number
  transitionSpeed: number
}

export const MAX_TRAIL_POINTS = 120

const NATIVE_PRESERVED_CURSORS = new Set(
  'text vertical-text not-allowed col-resize row-resize n-resize s-resize e-resize w-resize ne-resize nw-resize se-resize sw-resize ew-resize ns-resize nesw-resize nwse-resize grab grabbing zoom-in zoom-out'.split(
    ' '
  )
)

export function lerp(from: number, to: number, amt: number): number {
  return from + (to - from) * amt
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
  if (color.startsWith('#')) {
    let r = 0
    let g = 0
    let b = 0
    if (color.length === 4) {
      r = parseInt(color.charAt(1) + color.charAt(1), 16)
      g = parseInt(color.charAt(2) + color.charAt(2), 16)
      b = parseInt(color.charAt(3) + color.charAt(3), 16)
    } else if (color.length === 7) {
      r = parseInt(color.slice(1, 3), 16)
      g = parseInt(color.slice(3, 5), 16)
      b = parseInt(color.slice(5, 7), 16)
    }
    return `rgba(${r},${g},${b},${alpha})`
  }
  return `rgba(0,0,0,${alpha})`
}

export function shouldYieldToNativeCursor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], :disabled, [aria-disabled="true"]'
    )
  ) {
    return true
  }
  const computed = window.getComputedStyle(target).cursor
  return NATIVE_PRESERVED_CURSORS.has(computed)
}

export function resolveTrailTarget(el: Element | null) {
  const linkEl = el?.closest('[data-cursor-trail~="link"]') ?? null
  return {
    isHideTrail: Boolean(el?.closest('[data-cursor-trail~="hide"]')),
    isInvertColor: Boolean(el?.closest('[data-cursor-trail~="invert"]')),
    isRing: Boolean(el?.closest('a, button, [role~="button"]')),
    hideDot: Boolean(el?.closest('[data-cursor-trail~="none"]')),
    linkEl,
    isLink: Boolean(linkEl),
    isWorkCard: Boolean(el?.closest('[data-cursor-trail~="card"]')),
  }
}

export function drawTrailPath(
  ctx: CanvasRenderingContext2D,
  points: TrailPoint[],
  currentColor: string,
  size: number,
  trailDuration: number
): void {
  if (points.length <= 1) return
  ctx.beginPath()
  ctx.moveTo(points[0]!.x, points[0]!.y)
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i]!.x, points[i]!.y)
  }
  const oldest = points[0]!
  const newest = points[points.length - 1]!
  const oldestOpacity = 1 - oldest.age / trailDuration
  const gradient = ctx.createLinearGradient(oldest.x, oldest.y, newest.x, newest.y)
  gradient.addColorStop(0, hexToRgba(currentColor, Math.max(0, oldestOpacity * 0.3)))
  gradient.addColorStop(1, hexToRgba(currentColor, 1))
  ctx.strokeStyle = gradient
  ctx.lineWidth = Math.max(2, size / 4)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
}

export function drawCursorShape(
  ctx: CanvasRenderingContext2D,
  state: CursorVisualState,
  currentColor: string,
  borderWidth: number,
  linkEl: Element | null
): void {
  if (state.hideDot) return
  if (state.isLink && state.lineOpacity > 0.01 && linkEl) {
    const linkRect = linkEl.getBoundingClientRect()
    const y = linkRect.bottom + 1
    const startX = linkRect.left + (linkRect.width - state.lineWidth) / 2
    ctx.beginPath()
    ctx.moveTo(startX, y)
    ctx.lineTo(startX + state.lineWidth, y)
    ctx.strokeStyle = hexToRgba(currentColor, state.lineOpacity)
    ctx.lineWidth = Math.max(1, borderWidth - 1)
    ctx.stroke()
    return
  }

  ctx.beginPath()
  ctx.arc(state.ballX, state.ballY, Math.max(0.5, state.radius), 0, Math.PI * 2)
  if (state.strokeOpacity > 0.01) {
    ctx.strokeStyle = hexToRgba(currentColor, state.strokeOpacity)
    ctx.lineWidth = borderWidth
    ctx.stroke()
  }
  if (state.fillOpacity > 0.01) {
    ctx.fillStyle = hexToRgba(currentColor, state.fillOpacity)
    ctx.fill()
  }
}

export function stepCursorPhysics(
  state: CursorRuntimeState,
  cfg: ResolvedTrailConfig,
  dt: number
): void {
  const dx = state.target.x - state.ball.x
  const dy = state.target.y - state.ball.y
  state.velocity.x = (state.velocity.x + dx * cfg.spring) * cfg.friction
  state.velocity.y = (state.velocity.y + dy * cfg.friction) * cfg.friction
  state.ball.x += state.velocity.x
  state.ball.y += state.velocity.y

  if (
    Math.abs(state.velocity.x) > 0.05 ||
    Math.abs(state.velocity.y) > 0.05 ||
    state.points.length > 0
  ) {
    state.points.push({ x: state.ball.x, y: state.ball.y, age: 0 })
  }
  for (let i = state.points.length - 1; i >= 0; i--) {
    state.points[i]!.age += dt
    if (state.points[i]!.age >= cfg.trailDuration) state.points.splice(i, 1)
  }
  if (state.points.length > MAX_TRAIL_POINTS) {
    state.points.splice(0, state.points.length - MAX_TRAIL_POINTS)
  }
}

function computeTargetVisuals(
  hit: ReturnType<typeof resolveTrailTarget>,
  cfg: ResolvedTrailConfig
) {
  if (hit.isWorkCard) {
    return { radius: cfg.size / 2, fill: 1, stroke: 0, line: 0 }
  }
  const isExpanded = hit.isRing || hit.isLink
  return {
    radius: isExpanded ? cfg.hoverSize / 2 : cfg.size / 2,
    fill: isExpanded ? 0 : 1,
    stroke: hit.isRing ? 1 : 0,
    line: hit.isLink ? 1 : 0,
  }
}

function isCursorSettled(
  state: CursorRuntimeState,
  targets: ReturnType<typeof computeTargetVisuals>
): boolean {
  const posSettled =
    Math.abs(state.target.x - state.ball.x) < 0.1 &&
    Math.abs(state.target.y - state.ball.y) < 0.1 &&
    Math.abs(state.velocity.x) < 0.05 &&
    Math.abs(state.velocity.y) < 0.05
  const visualSettled =
    Math.abs(state.radius - targets.radius) < 0.05 &&
    Math.abs(state.fillOpacity - targets.fill) < 0.005 &&
    Math.abs(state.strokeOpacity - targets.stroke) < 0.005 &&
    Math.abs(state.lineOpacity - targets.line) < 0.005
  return state.points.length === 0 && posSettled && visualSettled
}

export function renderCursorFrame(
  ctx: CanvasRenderingContext2D,
  state: CursorRuntimeState,
  cfg: ResolvedTrailConfig,
  isDark: boolean
): boolean {
  const now = performance.now()
  const dt = Math.min(Math.max(now - state.lastTime, 0), 33)
  state.lastTime = now
  ctx.clearRect(0, 0, state.viewportW, state.viewportH)

  stepCursorPhysics(state, cfg, dt)

  const el =
    typeof document.elementFromPoint === 'function'
      ? document.elementFromPoint(state.target.x, state.target.y)
      : null
  const hit = resolveTrailTarget(el)
  if (hit.isHideTrail) return true

  const baseColor = isDark ? cfg.darkColor : cfg.color
  const inverted = isDark ? cfg.darkColorInverted : cfg.colorInverted
  const currentColor = hit.isInvertColor ? inverted : baseColor

  drawTrailPath(ctx, state.points, currentColor, cfg.size, cfg.trailDuration)

  if (hit.isLink && hit.linkEl) {
    const rect = hit.linkEl.getBoundingClientRect()
    state.ball.x = rect.left + rect.width / 2
    state.ball.y = rect.bottom
    state.lineTargetWidth = rect.width
  } else {
    state.lineTargetWidth = 0
  }

  const targets = computeTargetVisuals(hit, cfg)
  state.radius = lerp(state.radius, targets.radius, cfg.transitionSpeed)
  state.fillOpacity = lerp(state.fillOpacity, targets.fill, cfg.transitionSpeed)
  state.strokeOpacity = lerp(state.strokeOpacity, targets.stroke, cfg.transitionSpeed)
  state.lineOpacity = lerp(state.lineOpacity, targets.line, cfg.transitionSpeed)
  state.lineProgress = lerp(state.lineProgress, hit.isLink ? 1 : 0, 0.15)
  state.lineWidth = lerp(
    state.lineWidth,
    state.lineTargetWidth * state.lineProgress,
    cfg.transitionSpeed
  )

  drawCursorShape(
    ctx,
    {
      ballX: state.ball.x,
      ballY: state.ball.y,
      radius: state.radius,
      fillOpacity: state.fillOpacity,
      strokeOpacity: state.strokeOpacity,
      lineOpacity: state.lineOpacity,
      lineWidth: state.lineWidth,
      isLink: hit.isLink,
      hideDot: hit.hideDot,
    },
    currentColor,
    cfg.borderWidth,
    hit.linkEl
  )

  return isCursorSettled(state, targets)
}
