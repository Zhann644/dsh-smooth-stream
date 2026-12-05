import { act, cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import fadeCss from '../src/client/LogarithmicFade.module.css'
import { FADE_SETTLE_DISPOSE_MS, useLogarithmicFade } from '../src/client/useLogarithmicFade.ts'

const registry = new Map<string, Set<Range>>()

function FadeProbe({ active }: { readonly active: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const speedCpsRef = useRef(300)
  useLogarithmicFade(root, true, active, speedCpsRef)
  return <div ref={root}>一段足够长的回答文本，用来产生淡入尾部并观察控制器的生命周期。</div>
}

function scopeAttached(container: HTMLElement): boolean {
  const root = container.firstElementChild
  return root instanceof HTMLElement && root.classList.contains(fadeCss.scope!)
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout'],
  })
  registry.clear()
  vi.stubGlobal('Highlight', class extends Set<Range> {})
  vi.stubGlobal('CSS', { highlights: registry, supports: () => true })
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('releases a settled fade controller after its tail drains and rebuilds on the next stream', () => {
  const view = render(<FadeProbe active />)
  act(() => { vi.advanceTimersByTime(64) })
  expect(scopeAttached(view.container)).toBe(true)

  act(() => { view.rerender(<FadeProbe active={false} />) })
  // The completion tail may still paint for its full curve.
  expect(scopeAttached(view.container)).toBe(true)
  act(() => { vi.advanceTimersByTime(FADE_SETTLE_DISPOSE_MS + 64) })
  // Then a settled record keeps neither the observer, the text-node table,
  // nor the previous reply string for the rest of the session.
  expect(scopeAttached(view.container)).toBe(false)

  // A later stream in the same row creates a fresh controller.
  act(() => { view.rerender(<FadeProbe active />) })
  act(() => { vi.advanceTimersByTime(32) })
  expect(scopeAttached(view.container)).toBe(true)
})

it('drops a settled controller on unmount without waiting for the grace period', () => {
  const view = render(<FadeProbe active />)
  act(() => { vi.advanceTimersByTime(64) })
  expect(scopeAttached(view.container)).toBe(true)
  act(() => { view.rerender(<FadeProbe active={false} />) })
  view.unmount()
  // Cleanup disposes synchronously; nothing may keep painting after unmount.
  expect(scopeAttached(view.container)).toBe(false)
})
