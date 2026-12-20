import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { api } from "../api";
import type { Student } from "../api";
import { OTP_LENGTH, OTP_RESEND_SECONDS, SUPPORT_EMAIL } from "../config";
import { track } from "../lib/analytics";
import {
  COUNTRIES,
  countryByCode,
  dialDigits,
  loadCountryCode,
  saveCountryCode,
} from "../lib/countries";
import { digits, errorMessage, maskMobile } from "../lib/format";
import { t } from "../strings";
import { CountryCodeSelect } from "./CountryCodeSelect";
import { useToast } from "./Toast";

// Country code and mobile number, then one-time passcode boxes: the portal's "Login / Register" block, with
// the same countries and number rules. A number that is not registered yet is registered by the same two steps.
export function LoginPanel({
  title = t.login.title,
  onDone,
}: {
  title?: string;
  onDone: (s: Student) => void;
}) {
  const toast = useToast();
  const [stage, setStage] = useState<"mobile" | "otp">("mobile");
  const [countryCode, setCountryCode] = useState(loadCountryCode);
  const [mobile, setMobile] = useState("");
  const [mobileError, setMobileError] = useState("");
  const [otp, setOtp] = useState<string[]>(() =>
    Array<string>(OTP_LENGTH).fill(""),
  );
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [resends, setResends] = useState(0);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const mobileRef = useRef<HTMLInputElement>(null);
  const country = countryByCode(countryCode);
  const isValid = (v: string) => country.pattern.test(v);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function sendOtp(e?: FormEvent) {
    e?.preventDefault();
    if (!isValid(mobile)) return toast(t.login.mobileToast);
    setBusy(true);
    if (stage === "mobile") track("login_started");
    try {
      const res = await api.requestOtp(mobile, dialDigits(country));
      setKey(res.key);
      setOtp(Array<string>(OTP_LENGTH).fill(""));
      setStage("otp");
      setWait(OTP_RESEND_SECONDS);
      toast(res.message ?? t.login.otpSent);
      setTimeout(() => otpRefs.current[0]?.focus(), 0);
    } catch (err) {
      toast(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function login(e: FormEvent) {
    e.preventDefault();
    const passcode = otp.join("");
    if (passcode.length !== OTP_LENGTH) {
      toast(t.login.otpIncomplete(OTP_LENGTH));
      otpRefs.current[otp.findIndex((d) => !d)]?.focus();
      return;
    }
    setBusy(true);
    try {
      const student = await api.verifyOtp(
        mobile,
        dialDigits(country),
        passcode,
        key,
      );
      track("login_completed");
      onDone(student);
    } catch (err) {
      toast(errorMessage(err));
      setBusy(false);
      otpRefs.current[OTP_LENGTH - 1]?.focus();
    }
  }

  // Typing, pasting and SMS autofill can all deliver several digits at once: spread them over the boxes.
  function onOtpInput(index: number, raw: string) {
    const typed = digits(raw, OTP_LENGTH);
    setOtp((current) => {
      const next = [...current];
      if (typed.length <= 1) next[index] = typed;
      else
        typed
          .split("")
          .forEach((d, i) => index + i < OTP_LENGTH && (next[index + i] = d));
      return next;
    });
    if (typed)
      otpRefs.current[Math.min(OTP_LENGTH - 1, index + typed.length)]?.focus();
  }

  // A shorter number length trims what was typed; the number is checked again for the new country.
  function onCountryChange(code: string) {
    saveCountryCode(code);
    setCountryCode(code);
    const next = countryByCode(code);
    const trimmed = digits(mobile, next.digits);
    setMobile(trimmed);
    setMobileError(
      trimmed && !next.pattern.test(trimmed) ? t.login.mobileInvalid : "",
    );
    mobileRef.current?.focus();
  }

  function onOtpKeyDown(index: number, e: KeyboardEvent) {
    if (e.key === "Backspace" && !otp[index] && index > 0)
      otpRefs.current[index - 1]?.focus();
  }

  if (stage === "mobile") {
    return (
      <form className="loginSection" onSubmit={sendOtp} noValidate>
        <h2>{title}</h2>
        <p>{t.login.body}</p>
        {/* The country list opens below the whole field, so it sits outside the group, which clips. */}
        <div className="phone">
          <div className="input-group">
            <CountryCodeSelect
              countries={COUNTRIES}
              value={countryCode}
              onChange={onCountryChange}
            />
            <input
              ref={mobileRef}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder={t.login.mobilePlaceholder}
              aria-label={t.login.mobilePlaceholder}
              maxLength={country.digits}
              autoFocus
              value={mobile}
              onChange={(e) => {
                const v = digits(e.target.value, country.digits);
                setMobile(v);
                setMobileError(
                  v.length === country.digits && !isValid(v)
                    ? t.login.mobileInvalid
                    : "",
                );
              }}
              onBlur={() =>
                setMobileError(
                  !mobile || isValid(mobile) ? "" : t.login.mobileInvalid,
                )
              }
            />
          </div>
        </div>
        <button type="submit" className="continue-btn" disabled={busy}>
          {country.code === "+91" ? t.login.otpOnPhone : t.login.otpOnWhatsApp}
          {busy && (
            <span>
              <div className="loader" />
            </span>
          )}
        </button>
        <div className="mobileErrorHolder" role="alert">
          <p>{mobileError}</p>
        </div>
      </form>
    );
  }

  return (
    <form className="loginSection" onSubmit={login} noValidate>
      <h2>
        {t.login.otpTitle}{" "}
        <span>{t.login.otpAs(maskMobile(country.code, mobile))}</span>
      </h2>
      <p>{t.login.otpBody}</p>
      <div className="input-group otp">
        {otp.map((digit, i) => (
          <input
            key={i}
            ref={(el) => {
              otpRefs.current[i] = el;
            }}
            className="otpEntry"
            type="tel"
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            autoFocus={i === 0}
            aria-label={t.login.otpDigit(i + 1)}
            value={digit}
            onChange={(e) => onOtpInput(i, e.target.value)}
            onKeyDown={(e) => onOtpKeyDown(i, e)}
          />
        ))}
      </div>
      <button type="submit" className="continue-btn" disabled={busy}>
        {t.login.loginNow}
        {busy && (
          <span>
            <div className="loader" />
          </span>
        )}
      </button>
      <div className="otp-links">
        {wait > 0 ? (
          <span>{t.login.resendIn(wait)}</span>
        ) : (
          <button
            type="button"
            className="text-btn"
            disabled={busy}
            onClick={() => {
              setResends((n) => n + 1);
              void sendOtp();
            }}
          >
            {t.login.resend}
          </button>
        )}
        <button
          type="button"
          className="text-btn"
          onClick={() => setStage("mobile")}
        >
          {t.login.changeNumber}
        </button>
        {resends >= 2 && (
          <a href={`mailto:${SUPPORT_EMAIL}`}>{t.login.notReceived}</a>
        )}
      </div>
    </form>
  );
}
