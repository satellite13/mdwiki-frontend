import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { createJobEventsSource, parseJobSnapshot, type JobEventSnapshot } from '@/api/jobEvents'
import { readString } from '@/utils/localPreferences'

/** Задержка переподписки после ошибки — как в useTreeSse. */
const RECONNECT_DELAY_MS = 3000

/**
 * Подряд идущие ошибки без снапшота между ними, после которых подписка сдаётся (state = 'error').
 * Сетевые обрывы чередуются с успешными снапшотами и счётчик не растёт, а 401/404/503 без этого
 * крутились бы бесконечно — по запросу каждые 3 с и WARN в логе API на каждый 401.
 */
const MAX_RECONNECT_ATTEMPTS = 5

/**
 * - `idle` — подписки нет (jobId null или нет токена);
 * - `connecting` — ждём первый снапшот (подписка или переподписка после ошибки);
 * - `streaming` — снапшоты идут;
 * - `ended` — получен `end`, сервер закрыл соединение, подписка снята (без переподписки);
 * - `error` — превышен лимит переподписок; вручную — [reconnect].
 */
export type JobEventsState = 'idle' | 'connecting' | 'streaming' | 'ended' | 'error'

export interface UseJobEventsOptions {
  /** Реактивный id задачи: null → подписки нет, смена id → переподписка. */
  jobId: Ref<string | null>
  /** Каждый снапшот, включая первый (сразу при подписке). */
  onSnapshot?: (snapshot: JobEventSnapshot) => void
  /** Терминальный `end` — снапшот тот же, что последний `snapshot`, но гарантированно финальный. */
  onEnd?: (snapshot: JobEventSnapshot) => void
}

/**
 * SSE-подписка на прогресс одной задачи (`/api/jobs/{id}/events`, Этап 7).
 *
 * Каждый `snapshot` — полный снапшот, ничего не накапливаем. `end` → close(): сервер закрыл
 * соединение и polyfill иначе переподписался бы сам. Keepalive-комментарии (`:keepalive`)
 * EventSource не диспатчит — только держат соединение живым.
 *
 * Ошибка: соединение закрыто (обрыв, таймаут emitter'а на API, 503 по лимиту стримов с
 * `Retry-After` — сервер ждёт переподписки) → close() и новая подписка через [RECONNECT_DELAY_MS].
 * Polyfill сам переподписывается только после обрыва, а не-200 закрывает навсегда — поэтому
 * реконнект свой, единый для обоих случаев. Отписка чистая: close() на end, смене jobId и unmount.
 */
export function useJobEvents(options: UseJobEventsOptions) {
  const auth = useAuthStore()
  const snapshot = ref<JobEventSnapshot | null>(null)
  const state = ref<JobEventsState>('idle')
  let source: EventSource | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let mounted = true
  let attempts = 0
  let id: string | null = null

  function readSnapshot(event: Event): JobEventSnapshot | null {
    const data = (event as MessageEvent).data
    return typeof data === 'string' ? parseJobSnapshot(data) : null
  }

  function handleSnapshot(event: Event) {
    const parsed = readSnapshot(event)
    if (!parsed) return
    attempts = 0
    snapshot.value = parsed
    state.value = 'streaming'
    options.onSnapshot?.(parsed)
  }

  function handleEnd(event: Event) {
    const parsed = readSnapshot(event)
    if (parsed) {
      snapshot.value = parsed
      options.onEnd?.(parsed)
    }
    state.value = 'ended'
    disconnect()
  }

  function handleError() {
    disconnect()
    attempts += 1
    if (!mounted) return
    if (attempts > MAX_RECONNECT_ATTEMPTS) {
      state.value = 'error'
      return
    }
    state.value = 'connecting'
    if (reconnectTimer) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (mounted && id) connect()
    }, RECONNECT_DELAY_MS)
  }

  function connect() {
    if (!id) return
    const token = auth.token || readString('token')
    if (!token) {
      state.value = 'idle'
      return
    }
    disconnect()
    state.value = 'connecting'
    source = createJobEventsSource(id, token)
    source.addEventListener('snapshot', handleSnapshot)
    source.addEventListener('end', handleEnd)
    source.onerror = handleError
  }

  function disconnect() {
    if (!source) return
    source.removeEventListener('snapshot', handleSnapshot)
    source.removeEventListener('end', handleEnd)
    source.onerror = null
    source.close()
    source = null
  }

  function subscribe(next: string | null) {
    disconnect()
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
    id = next
    snapshot.value = null
    attempts = 0
    if (next) connect()
    else state.value = 'idle'
  }

  /** Ручная переподписка после `state = 'error'`: счётчик попыток с нуля. */
  function reconnect() {
    attempts = 0
    connect()
  }

  watch(options.jobId, subscribe, { immediate: true })

  onBeforeUnmount(() => {
    mounted = false
    disconnect()
    if (reconnectTimer) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  })

  return { snapshot, state, reconnect }
}
