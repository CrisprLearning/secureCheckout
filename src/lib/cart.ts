// Shopping cart kept in localStorage, the same way the candidate portal's checkout keeps it (in memory for the
// page view when the browser blocks storage, as some in-app browsers do; see src/lib/storage.ts).
// It can hold several items. Courses and test series are limited to one each; books and merchandise can have several copies.
// The server checks every stored price against its catalogue before it prices or charges anything.

import type { CartLine, CatalogItem, Summary } from '../api/types'
import { CART_COUNT_COOKIE, CART_COUNT_DOMAIN } from '../config'
import { getItem, removeItem, setItem } from './storage'

/** What an item code in a link may look like (/cart?addItem=CB001). Anything else is not looked up. */
export const ITEM_ID = /^[A-Za-z0-9_-]{1,32}$/

const CART_KEY = 'crisprCart'
const CODE_KEY = 'crisprCartDiscountCode'
// Pay & Join invites, by course code: { "NEET27": "<token from the link>" }.
const INVITES_KEY = 'crisprCartInvites'

// When the browser blocks storage (some in-app browsers do), src/lib/storage.ts keeps the cart in memory,
// so it lasts for this page view instead of vanishing the moment it is written.
const read = (key: string): string => getItem('local', key) ?? ''
const write = (key: string, value: string) => setItem('local', key, value)

/** How many things are in the cart: every copy of a book or merchandise item counts. */
export const cartCount = (lines: CartLine[]) =>
  lines.reduce((total, line) => total + (Number.isFinite(line.number) && line.number > 0 ? Math.round(line.number) : 1), 0)

/**
 * Tells the main site how many items the cart holds, in the `crisprCartCount` cookie. On crisprlearning.com
 * the cookie is set for the whole domain, so pages on crisprlearning.com can show the number on their cart
 * icon; on any other host (localhost) it stays on that host. An empty cart removes the cookie.
 */
function publishCartCount(lines: CartLine[]) {
  try {
    const shared = window.location.hostname.endsWith(CART_COUNT_DOMAIN.replace(/^\./, ''))
    const secure = window.location.protocol === 'https:' ? '; Secure' : ''
    const scope = `; path=/; SameSite=Lax${secure}${shared ? `; domain=${CART_COUNT_DOMAIN}` : ''}`
    const count = cartCount(lines)
    document.cookie =
      count > 0
        ? `${CART_COUNT_COOKIE}=${count}; max-age=${365 * 24 * 60 * 60}${scope}`
        : `${CART_COUNT_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 UTC${scope}`
  } catch {
    // Cookies blocked: the main site shows no number.
  }
}

/** A row id not yet used in the cart: the item's code, then code~2, code~3 for further rows of the same item. */
function newLineId(lines: CartLine[], itemId: string): string {
  const used = new Set(lines.map((l) => l.lineId))
  let id = itemId
  for (let n = 2; used.has(id); n += 1) id = `${itemId}~${n}`
  return id
}

/** The id of a cart row, for rows that came from somewhere other than the stored cart. */
export const rowId = (line: CartLine) => line.lineId ?? line.itemId

/**
 * The picks named in a link: /cart?addItem=M001&selection=M. With several options the values are separated
 * by commas, in the catalogue's order (selection=M,Black). Returns nothing unless every value is one the item offers.
 */
function picksFrom(item: CatalogItem, selection: string | null): Record<string, string> | undefined {
  const values = (selection ?? '').split(',').map((v) => v.trim())
  if (item.options.length === 0 || values.length !== item.options.length) return undefined
  const picks: Record<string, string> = {}
  for (const [i, option] of item.options.entries()) {
    const match = option.values.find((v) => v.toLowerCase() === values[i].toLowerCase())
    if (!match) return undefined
    picks[option.name] = match
  }
  return picks
}

/** True when two rows of one item carry the same picks (both unpicked counts as the same). */
const samePicks = (a: Record<string, string> = {}, b: Record<string, string> = {}) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((name) => (a[name] ?? '') === (b[name] ?? ''))

export function retrieveCart(): CartLine[] {
  try {
    const parsed: unknown = JSON.parse(read(CART_KEY) || '[]')
    const lines = Array.isArray(parsed) ? (parsed as CartLine[]) : []
    // Rows saved before rows had ids get one now.
    for (const line of lines) line.lineId ??= newLineId(lines, line.itemId)
    return lines
  } catch {
    return []
  }
}

export function saveCart(lines: CartLine[]) {
  write(CART_KEY, JSON.stringify(lines))
  publishCartCount(lines)
}

// A cart saved before the count was published, or changed in another tab, is published when the site loads.
publishCartCount(retrieveCart())

/**
 * Adds an item, with the picks named in the link if any. An item already in the cart with the same picks
 * gains a copy (courses and test series stay at one); with different picks it becomes a row of its own.
 */
export function addToCart(item: CatalogItem, selection: string | null = null): CartLine[] {
  forgetCouponCode()
  const cart = retrieveCart()
  const picks = picksFrom(item, selection)
  const found = cart.find((line) => line.itemId === item.code && samePicks(line.options, picks))
  if (found) {
    if (found.type !== 'Course' && found.type !== 'Test Series') found.number = Math.min(MAX_QUANTITY, found.number + 1)
  } else {
    cart.push({
      lineId: newLineId(cart, item.code),
      itemId: item.code,
      title: item.title,
      type: item.type,
      unitPrice: item.sellingPrice,
      number: 1,
      displayImage: item.photo,
      isBook: item.isBook,
      isMerch: item.isMerch,
      chargeLabels: item.chargeLabels,
      choices: item.options,
      plans: item.plans,
      // The plan with priority 1 is selected to begin with; the catalogue lists plans in priority order.
      ...(item.plans.length > 0 ? { plan: item.plans[0].type } : {}),
      commencement: item.commencement,
      ...(item.inviteOnly ? { inviteOnly: true } : {}),
      ...(picks ? { options: picks } : {}),
    })
  }
  saveCart(cart)
  return cart
}

export const MAX_QUANTITY = 10

/** "size" -> "Size", for display. */
export const optionLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

/** Changes how many copies of a book or merchandise item are in the cart, within 1 to MAX_QUANTITY. Other items stay at one. */
export function setQuantity(lineId: string, number: number): CartLine[] {
  const cart = retrieveCart()
  const line = cart.find((l) => l.lineId === lineId)
  if (line && isDelivered(line)) line.number = Math.min(MAX_QUANTITY, Math.max(1, Math.round(number)))
  saveCart(cart)
  return cart
}

/** Books and merchandise are sent to the billing address. */
export const isDelivered = (line: CartLine) => !!line.isBook || !!line.isMerch

/**
 * Records the buyer's pick for one option of a row (size: M). If that makes the row the same as another
 * row of the item, the two become one row with the copies added together.
 */
export function setOption(lineId: string, name: string, value: string): CartLine[] {
  let cart = retrieveCart()
  const line = cart.find((l) => l.lineId === lineId)
  if (line?.choices?.some((c) => c.name === name && c.values.includes(value))) {
    line.options = { ...line.options, [name]: value }
    const twin = cart.find((l) => l !== line && l.itemId === line.itemId && samePicks(l.options, line.options))
    if (twin) {
      twin.number = Math.min(MAX_QUANTITY, twin.number + line.number)
      cart = cart.filter((l) => l !== line)
    }
  }
  saveCart(cart)
  return cart
}

/** Puts a line on one of the payment plans the catalogue offers for it. */
export function setPlan(lineId: string, type: string): CartLine[] {
  const cart = retrieveCart()
  const line = cart.find((l) => l.lineId === lineId)
  if (line?.plans?.some((p) => p.type === type)) line.plan = type
  saveCart(cart)
  return cart
}

/** The first choice still to be made in the cart, if any. Picks that the catalogue no longer offers count as not made. */
export function missingOption(lines: CartLine[]): { line: CartLine; name: string } | null {
  for (const line of lines) {
    for (const c of line.choices ?? []) {
      if (!c.values.includes(line.options?.[c.name] ?? '')) return { line, name: c.name }
    }
  }
  return null
}

/** The server names tax and extra rows by charge code (SHIPPING); this swaps in the catalogue's label (Delivery Charges) and names the items of each row's split. */
export function withChargeLabels(summary: Summary, lines: CartLine[]): Summary {
  const labels: Record<string, string> = Object.assign({}, ...lines.map((line) => line.chargeLabels ?? {}))
  const titles = new Map(lines.map((line) => [line.itemId, line.title]))
  const relabel = (rows: Summary['taxes'] = []) =>
    rows.map((row) => ({
      ...row,
      label: labels[row.label] ?? row.label,
      // The split names items by code; the titles come from the cart.
      items: row.items?.map((item) => ({ ...item, title: titles.get(item.itemId) ?? item.itemId })),
    }))
  return { ...summary, taxes: relabel(summary.taxes), extras: relabel(summary.extras) }
}

export function removeFromCart(lineId: string): CartLine[] {
  forgetCouponCode()
  const cart = retrieveCart().filter((line) => line.lineId !== lineId)
  saveCart(cart)
  return cart
}

export const getCouponCode = () => read(CODE_KEY)
export const rememberCouponCode = (code: string) => write(CODE_KEY, code)
export const forgetCouponCode = () => write(CODE_KEY, '')

function invites(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(read(INVITES_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

/** Keeps the invite an invite-only course was opened with, so it can go to the server with the cart. */
export function rememberInvite(courseCode: string, token: string) {
  write(INVITES_KEY, JSON.stringify({ ...invites(), [courseCode]: token }))
}

/** The invite of the invite-only course in the cart, or '' when there is none. */
export function inviteTokenFor(lines: CartLine[]): string {
  const kept = invites()
  for (const line of lines) {
    const token = line.inviteOnly ? kept[line.itemId] : undefined
    if (typeof token === 'string' && token) return token
  }
  return ''
}

export function clearCheckoutData() {
  removeItem('local', CART_KEY)
  removeItem('local', CODE_KEY)
  removeItem('local', INVITES_KEY)
  publishCartCount([])
}
