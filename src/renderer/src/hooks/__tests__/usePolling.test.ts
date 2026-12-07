import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { act, renderHook } from "@testing-library/react"

import { useAppStore } from "../../../store/app.store"
import { type PollingOptions, usePolling } from "../usePolling"

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** jsdom reports the page as visible; this lets a test hide it the way
 *  Electron does when the window is minimized. */
function setVisibility(state: "visible" | "hidden"): void {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  })
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
}

function poll(options?: PollingOptions): {
  fn: ReturnType<typeof vi.fn>
  rerender: (options?: PollingOptions) => void
} {
  const fn = vi.fn()
  const { rerender } = renderHook(
    (props: PollingOptions | undefined) => usePolling(fn, props),
    { initialProps: options },
  )
  return { fn, rerender }
}

describe("usePolling", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    // Drop the own property so the next test reads jsdom's own value.
    delete (document as { visibilityState?: unknown }).visibilityState
  })

  test("repeats on the refresh setting, leaving the first load to the caller", async () => {
    const { fn } = poll()
    expect(fn).not.toHaveBeenCalled()

    await advance(30_000)
    expect(fn).toHaveBeenCalledTimes(1)
    await advance(30_000)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  test("follows a change to the refresh setting", async () => {
    const { fn } = poll()
    act(() => useAppStore.getState().setRefreshInterval(10))

    await advance(10_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('stops when the refresh setting is "off"', async () => {
    act(() => useAppStore.getState().setRefreshInterval("off"))
    const { fn } = poll()

    await advance(10 * 60_000)
    expect(fn).not.toHaveBeenCalled()
  })

  test("a fixed period ignores the refresh setting, off included", async () => {
    act(() => useAppStore.getState().setRefreshInterval("off"))
    const { fn } = poll({ intervalMs: 1_000 })

    await advance(3_000)
    expect(fn).toHaveBeenCalledTimes(3)
  })

  test("stops while disabled", async () => {
    const { fn } = poll({ enabled: false })

    await advance(5 * 60_000)
    expect(fn).not.toHaveBeenCalled()
  })

  test("re-enabled after missing a tick, runs at once and then on the period", async () => {
    const { fn, rerender } = poll({ enabled: false })
    await advance(45_000)

    rerender({ enabled: true })
    expect(fn).toHaveBeenCalledTimes(1)

    await advance(30_000)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  test("stops while the window is hidden", async () => {
    const { fn } = poll()
    setVisibility("hidden")

    await advance(5 * 60_000)
    expect(fn).not.toHaveBeenCalled()
  })

  test("coming back after a missed tick catches up once, straight away", async () => {
    const { fn } = poll()
    setVisibility("hidden")
    await advance(5 * 60_000)

    setVisibility("visible")
    expect(fn).toHaveBeenCalledTimes(1)

    await advance(30_000)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  test("coming back before a tick was due waits for the next one", async () => {
    const { fn } = poll()
    await advance(10_000)
    setVisibility("hidden")
    await advance(5_000)

    setVisibility("visible")
    expect(fn).not.toHaveBeenCalled()

    await advance(30_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test("a new restart key starts the period over", async () => {
    const { fn, rerender } = poll({ restartKey: "a" })
    await advance(20_000)

    rerender({ restartKey: "b" })
    await advance(20_000)
    expect(fn).not.toHaveBeenCalled()

    await advance(10_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test("calls the latest callback without restarting the period", async () => {
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(
      ({ fn }: { fn: () => void }) => usePolling(fn),
      { initialProps: { fn: first } },
    )
    await advance(20_000)

    rerender({ fn: second })
    await advance(10_000)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
