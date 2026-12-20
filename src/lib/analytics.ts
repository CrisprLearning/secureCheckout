// GA4 events. They carry item IDs, types and amounts only, never personal data.
// Events go to window.dataLayer; they are picked up once a GA4 / Tag Manager snippet is added to index.html.

import { getItem, setItem } from './storage'

type EventName =
  | 'view_cart'
  | 'portal_handoff'
  | 'login_started'
  | 'login_completed'
  | 'begin_checkout'
  | 'purchase'
  | 'payment_failed'

interface EventParams {
  item_id?: string
  item_type?: string
  value?: number
  currency?: string
  transaction_id?: string
}

declare global {
  interface Window {
    dataLayer?: unknown[]
  }
}

export function track(event: EventName, params: EventParams = {}) {
  window.dataLayer ??= []
  window.dataLayer.push({ event, ...params })
}

/** Fires `purchase` at most once per order in this browser (AC-16). */
export function trackPurchaseOnce(orderNumber: string, params: EventParams) {
  const key = `crispr-purchase-${orderNumber}`
  if (getItem('local', key)) return
  setItem('local', key, '1')
  track('purchase', { ...params, transaction_id: orderNumber })
}
