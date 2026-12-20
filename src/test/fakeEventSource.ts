import { vi } from 'vitest'

/**
 * Заглушка EventSource для SSE-тестов — подменяет EventSourcePolyfill в каждом тест-файле:
 * `vi.mock('event-source-polyfill', () => ({ EventSourcePolyfill: FakeEventSource }))`,
 * где класс берётся через динамический import внутри фабрики (vi.mock хоистится выше статических
 * импортов). Запоминает URL/опции конструктора, `close()` — шпион, события отправляются вручную.
 */
export class FakeEventSource extends EventTarget {
  static instances: FakeEventSource[] = []

  readonly url: string
  readonly options?: { headers?: Record<string, string>; heartbeatTimeout?: number }
  readyState = 0
  onerror: ((event: Event) => void) | null = null
  readonly close = vi.fn(() => {
    this.readyState = 2
  })

  constructor(url: string, options?: { headers?: Record<string, string>; heartbeatTimeout?: number }) {
    super()
    this.url = url
    this.options = options
    FakeEventSource.instances.push(this)
  }

  emit(type: string, data?: string): void {
    this.dispatchEvent(new MessageEvent(type, { data }))
  }

  fail(): void {
    this.onerror?.(new Event('error'))
  }

  static reset(): void {
    FakeEventSource.instances = []
  }

  static last(): FakeEventSource {
    const source = FakeEventSource.instances.at(-1)
    if (!source) throw new Error('no FakeEventSource created')
    return source
  }
}
