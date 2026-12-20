import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Country } from '../lib/countries'

/**
 * Country dial-code picker, the prefix of the mobile number field. The button shows the flag and code; the
 * list shows flag, country name and code. The candidate portal's CountryCodeSelect, in this site's code.
 * Keyboard: Enter, Space or the arrow keys open it; arrows move, Enter picks, Escape closes, a letter jumps to
 * the next country starting with it.
 */
export function CountryCodeSelect({
  countries,
  value,
  onChange,
}: {
  countries: Country[]
  value: string
  onChange: (code: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const selected = countries.find((c) => c.code === value) ?? countries[0]

  // A click or tap anywhere else closes the list.
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  // Keeps the highlighted country in view and, on a short screen, the whole list.
  useEffect(() => {
    if (!open) return
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
    list.current?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  function show() {
    // Safari does not focus a button when it is clicked; the keyboard needs it focused.
    button.current?.focus()
    setActive(Math.max(0, countries.findIndex((c) => c.code === value)))
    setOpen(true)
  }

  function pick(country: Country) {
    setOpen(false)
    button.current?.focus()
    if (country.code !== value) onChange(country.code)
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        show()
      }
      return
    }
    if (e.key === 'Tab') return setOpen(false)
    if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'ArrowDown') setActive((a) => Math.min(countries.length - 1, a + 1))
    else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1))
    else if (e.key === 'Home') setActive(0)
    else if (e.key === 'End') setActive(countries.length - 1)
    else if (e.key === 'Enter' || e.key === ' ') pick(countries[active])
    else if (/^[a-z]$/i.test(e.key)) {
      const letter = e.key.toLowerCase()
      const order = [...countries.keys()].map((i) => (active + 1 + i) % countries.length)
      const hit = order.find((i) => countries[i].name.toLowerCase().startsWith(letter))
      if (hit !== undefined) setActive(hit)
    } else return
    e.preventDefault()
  }

  return (
    <div className={`cc-select ${open ? 'is-open' : ''}`} ref={root}>
      <button
        ref={button}
        type="button"
        className="cc-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Country code: ${selected.name} ${selected.code}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
      >
        <span className="cc-flag" aria-hidden="true">
          {selected.flag}
        </span>
        <span className="cc-code">{selected.code}</span>
        <svg className="cc-caret" width="10" height="7" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 1.5l5 5 5-5" />
        </svg>
      </button>

      {open && (
        <ul className="cc-menu" role="listbox" ref={list} aria-label="Select country code">
          {countries.map((c, i) => (
            <li
              key={c.code}
              role="option"
              aria-selected={c.code === value}
              data-index={i}
              className={`cc-option ${c.code === value ? 'is-selected' : ''} ${i === active ? 'is-active' : ''}`}
              onPointerEnter={() => setActive(i)}
              // The button keeps focus, so the pick is taken on press, before any blur.
              onPointerDown={(e) => {
                e.preventDefault()
                pick(c)
              }}
            >
              <span className="cc-flag" aria-hidden="true">
                {c.flag}
              </span>
              <span className="cc-name">{c.name}</span>
              <span className="cc-code">{c.code}</span>
              <span className="cc-check">
                {c.code === value && (
                  <svg width="12" height="10" viewBox="0 0 14 11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1.5 5.5l3.5 3.5 7.5-7.5" />
                  </svg>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
