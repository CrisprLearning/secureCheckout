// localStorage and sessionStorage, with a stand-in kept in memory when the browser blocks them.
//
// Some in-app browsers (YouTube's on Android, for one) show pages in a WebView with web storage switched
// off: window.localStorage is null, or every call throws. Before this stand-in existed, an item added from
// /cart?addItem= was written nowhere, the cart page read it back as nothing, and the buyer saw
// "Your cart is empty". With it, the cart, the terms tick and the payment result last for the page view:
// the whole checkout, login and Razorpay included, runs in one page view, so that is enough to pay.

type Area = 'local' | 'session'

const memory: Record<Area, Map<string, string>> = { local: new Map(), session: new Map() }
const probed: Partial<Record<Area, Storage | null>> = {}

/** The browser's storage for `area`, or null when it is missing or refuses writes. Checked once per page. */
function browserStore(area: Area): Storage | null {
  if (area in probed) return probed[area] ?? null
  let store: Storage | null = null
  try {
    const candidate = area === 'local' ? globalThis.localStorage : globalThis.sessionStorage
    if (candidate) {
      const probe = '__crispr_storage_probe__'
      candidate.setItem(probe, '1')
      candidate.removeItem(probe)
      store = candidate
    }
  } catch {
    store = null
  }
  probed[area] = store
  return store
}

/** True when this browser keeps nothing between page views, so the cart lasts only while this page is open. */
export const storageBlocked = () => browserStore('local') === null

export function getItem(area: Area, key: string): string | null {
  // A value that could not be written to the browser's storage (blocked, or full) is kept here instead.
  if (memory[area].has(key)) return memory[area].get(key) ?? null
  try {
    return browserStore(area)?.getItem(key) ?? null
  } catch {
    return null
  }
}

export function setItem(area: Area, key: string, value: string) {
  const store = browserStore(area)
  if (store) {
    try {
      store.setItem(key, value)
      memory[area].delete(key)
      return
    } catch {
      // Full or refused: keep it in memory below.
    }
  }
  memory[area].set(key, value)
}

export function removeItem(area: Area, key: string) {
  memory[area].delete(key)
  try {
    browserStore(area)?.removeItem(key)
  } catch {
    // Nothing more to remove.
  }
}
