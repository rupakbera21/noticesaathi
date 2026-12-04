'use client'

import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import {
  CursorDotTrailProps,
  CursorRuntimeState,
  renderCursorFrame,
  ResolvedTrailConfig,
  shouldYieldToNativeCursor,
} from './cursorTrailUtils'

const emptySubscribe = () => () => {}

function createRuntimeState(size: number): CursorRuntimeState {
  return {
    active: false,
    initialized: false,
    animId: 0,
    lastTime: performance.now(),
    viewportW: window.innerWidth,
    viewportH: window.innerHeight,
    points: [],
    ball: { x: 0, y: 0 },
    target: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: size / 2,
    fillOpacity: 1,
    strokeOpacity: 0,
    lineOpacity: 0,
    lineWidth: 0,
    lineTargetWidth: 0,
    lineProgress: 0,
  }
}

function bindControllerEvents(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  state: CursorRuntimeState,
  root: HTMLElement,
  reducedMotionQuery: MediaQueryList | undefined,
  deactivate: () => void,
  startLoop: () => void,
  resize: () => void
): () => void {
  let needsScaleReset = false
  const onPointerMove = (e: PointerEvent) => {
    const blocked =
      e.pointerType === 'touch' ||
      e.pointerType === 'pen' ||
      reducedMotionQuery?.matches ||
      ctx.isContextLost?.() ||
      shouldYieldToNativeCursor(e.target)
    if (blocked) return deactivate()
    if (needsScaleReset) {
      resize()
      needsScaleReset = false
    }
    if (!state.initialized) {
      state.ball.x = e.clientX
      state.ball.y = e.clientY
      state.initialized = true
    }
    state.target.x = e.clientX
    state.target.y = e.clientY
    state.active = true
    root.classList.add('custom-cursor-active')
    startLoop()
  }
  const onPointerDown = (e: PointerEvent) =>
    (e.pointerType === 'touch' || e.pointerType === 'pen') && deactivate()
  const onScroll = () => {
    if (!state.active || !state.initialized) return
    const el =
      typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(state.target.x, state.target.y)
        : null
    if (shouldYieldToNativeCursor(el)) return deactivate()
    startLoop()
  }
  const onContextLost = () => ((needsScaleReset = true), deactivate())
  const onContextRestored = () => (resize(), (needsScaleReset = false))
  const onVisibilityChange = () => document.hidden && deactivate()
  const onReducedMotionChange = () => reducedMotionQuery?.matches && deactivate()
  const onResize = () => (resize(), state.active && startLoop())
  const themeObserver = new MutationObserver(() => state.active && startLoop())
  themeObserver.observe(root, { attributes: true, attributeFilter: ['class'] })

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('pointerdown', onPointerDown, { passive: true })
  window.addEventListener('resize', onResize, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('blur', deactivate)
  canvas.addEventListener('contextlost', onContextLost)
  canvas.addEventListener('contextrestored', onContextRestored)
  document.addEventListener('mouseleave', deactivate)
  document.addEventListener('visibilitychange', onVisibilityChange)
  reducedMotionQuery?.addEventListener?.('change', onReducedMotionChange)

  return () => {
    themeObserver.disconnect()
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('resize', onResize)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('blur', deactivate)
    canvas.removeEventListener('contextlost', onContextLost)
    canvas.removeEventListener('contextrestored', onContextRestored)
    document.removeEventListener('mouseleave', deactivate)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    reducedMotionQuery?.removeEventListener?.('change', onReducedMotionChange)
    deactivate()
  }
}

function setupCursorController(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  cfg: ResolvedTrailConfig
): () => void {
  const root = document.documentElement
  const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const state = createRuntimeState(cfg.size)

  const deactivate = () => {
    state.active = false
    state.initialized = false
    state.points.length = 0
    state.velocity.x = 0
    state.velocity.y = 0
    root.classList.remove('custom-cursor-active')
    if (state.animId) {
      cancelAnimationFrame(state.animId)
      state.animId = 0
    }
    ctx.clearRect(0, 0, state.viewportW, state.viewportH)
  }

  const resize = () => {
    const dpr = Math.max(1, window.devicePixelRatio || 1)
    state.viewportW = window.innerWidth
    state.viewportH = window.innerHeight
    canvas.style.width = `${state.viewportW}px`
    canvas.style.height = `${state.viewportH}px`
    canvas.width = Math.floor(state.viewportW * dpr)
    canvas.height = Math.floor(state.viewportH * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  const tick = () => {
    state.animId = 0
    if (ctx.isContextLost?.()) return deactivate()
    if (!state.active || !state.initialized || reducedMotionQuery?.matches) {
      ctx.clearRect(0, 0, state.viewportW, state.viewportH)
      return
    }
    if (!renderCursorFrame(ctx, state, cfg, root.classList.contains('dark'))) {
      state.animId = requestAnimationFrame(tick)
    }
  }

  const startLoop = () => {
    if (state.animId || !state.active || reducedMotionQuery?.matches) return
    state.lastTime = performance.now()
    state.animId = requestAnimationFrame(tick)
  }

  resize()
  return bindControllerEvents(
    canvas,
    ctx,
    state,
    root,
    reducedMotionQuery,
    deactivate,
    startLoop,
    resize
  )
}

export function CursorDotTrail(props: CursorDotTrailProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const cfg = useMemo<ResolvedTrailConfig>(
    () => ({
      color: props.color ?? '#4338ca',
      darkColor: props.darkColor ?? '#b4a6ff',
      colorInverted: props.colorInverted ?? '#ffffff',
      darkColorInverted: props.darkColorInverted ?? '#10111a',
      size: props.size ?? 12,
      hoverSize: props.hoverSize ?? 40,
      borderWidth: props.borderWidth ?? 2,
      spring: props.spring ?? 0.15,
      friction: props.friction ?? 0.5,
      trailDuration: props.trailDuration ?? 200,
      transitionSpeed: props.transitionSpeed ?? 0.15,
    }),
    [
      props.color,
      props.darkColor,
      props.colorInverted,
      props.darkColorInverted,
      props.size,
      props.hoverSize,
      props.borderWidth,
      props.spring,
      props.friction,
      props.trailDuration,
      props.transitionSpeed,
    ]
  )

  useEffect(() => {
    if (!isMounted) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    return setupCursorController(canvas, ctx, cfg)
  }, [isMounted, cfg])

  if (!isMounted) return null

  return createPortal(
    <canvas
      ref={canvasRef}
      data-testid="cursor-dot-trail"
      aria-hidden="true"
      className="pointer-events-none"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        display: 'block',
        pointerEvents: 'none',
        zIndex: 9999,
      }}
    />,
    document.body
  )
}
