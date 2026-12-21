// The countries a candidate can log in from, with the length and shape of a mobile number there. The same
// list, order and rules as the candidate portal's src/pages/LoginPage.jsx (COUNTRIES): keep the two alike.
// India gets its passcode by SMS; the others get it on WhatsApp.

import { getItem, setItem } from './storage'

export interface Country {
  /** "+91" */
  code: string
  flag: string
  name: string
  digits: number
  pattern: RegExp
}

export const COUNTRIES: Country[] = [
  { code: '+91', flag: '🇮🇳', name: 'India', digits: 10, pattern: /^[6-9]\d{9}$/ },
  { code: '+973', flag: '🇧🇭', name: 'Bahrain', digits: 8, pattern: /^\d{8}$/ },
  { code: '+965', flag: '🇰🇼', name: 'Kuwait', digits: 8, pattern: /^\d{8}$/ },
  { code: '+968', flag: '🇴🇲', name: 'Oman', digits: 8, pattern: /^\d{8}$/ },
  { code: '+974', flag: '🇶🇦', name: 'Qatar', digits: 8, pattern: /^\d{8}$/ },
  { code: '+966', flag: '🇸🇦', name: 'Saudi Arabia', digits: 9, pattern: /^\d{9}$/ },
  { code: '+971', flag: '🇦🇪', name: 'United Arab Emirates', digits: 9, pattern: /^\d{9}$/ },
]

export const DEFAULT_COUNTRY = COUNTRIES[0]

export const countryByCode = (code: string): Country => COUNTRIES.find((c) => c.code === code) ?? DEFAULT_COUNTRY

/** "+971" from "971", "+971" or "", India's when there is none. */
export const plusCode = (code: string) => {
  const d = code.replace(/\D/g, '')
  return d ? `+${d}` : DEFAULT_COUNTRY.code
}

/** What the login scripts take as countryCode: the digits without "+", "91". */
export const dialDigits = (country: Country) => country.code.replace('+', '')

// The same storage key as the portal, so the choice reads the same way in both.
const STORAGE_KEY = 'selectedCountryCode'

export function loadCountryCode(): string {
  const stored = getItem('local', STORAGE_KEY)
  return COUNTRIES.some((c) => c.code === stored) ? (stored as string) : DEFAULT_COUNTRY.code
}

export function saveCountryCode(code: string) {
  setItem('local', STORAGE_KEY, code)
}
