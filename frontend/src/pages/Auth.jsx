import { useEffect, useRef, useState } from 'react';
import { authClient } from '../data/auth.js';
import { loadCurrentUser, verifyAdminPassword } from '../data/api.js';

const CONFIGURED_ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();

const PLACEHOLDER_EXAMPLES = {
  fullName: ['Enter your full name', 'Alex Morgan', 'Jordan Mensah', 'Ama Owusu'],
  email: ['Enter your email', 'alex.morgan@example.com', 'jordan@company.com', 'you@goldledger.com'],
  password: ['Enter your password'],
  confirmPassword: ['Confirm your password'],
  otp: ['Enter verification code', '482910', '105736', '839204'],
};

function useTypewriterPlaceholders(keys, pausedMap) {
  const [display, setDisplay] = useState({});
  const pausedRef = useRef(pausedMap);
  pausedRef.current = pausedMap;
  const keySig = keys.join('|');

  useEffect(() => {
    const activeKeys = keySig ? keySig.split('|') : [];
    setDisplay(Object.fromEntries(activeKeys.map((key) => [key, ''])));
    if (activeKeys.length === 0) return;

    let cancelled = false;
    let timer;
    let phraseIndex = 0;
    let phase = 'typing'; // typing | hold | deleting | gap
    let phaseStartedAt = performance.now();

    const typeMs = 1100;
    const deleteMs = 550;
    const gapMs = 350;
    const holdMs = () => (phraseIndex % 4 === 0 ? 1400 : 1700);

    const currentPhrase = (key) => {
      const phrases = PLACEHOLDER_EXAMPLES[key] || [''];
      return phrases[phraseIndex % phrases.length];
    };

    const render = (progress) => {
      setDisplay((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const key of activeKeys) {
          if (pausedRef.current[key]) {
            if (next[key] !== '') {
              next[key] = '';
              changed = true;
            }
            continue;
          }
          const phrase = currentPhrase(key);
          const count = Math.round(progress * phrase.length);
          const value = phrase.slice(0, count);
          if (next[key] !== value) {
            next[key] = value;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };

    const tick = () => {
      if (cancelled) return;
      const now = performance.now();
      const elapsed = now - phaseStartedAt;

      if (phase === 'typing') {
        const p = Math.min(1, elapsed / typeMs);
        render(p);
        if (p >= 1) {
          phase = 'hold';
          phaseStartedAt = now;
        }
        timer = setTimeout(tick, 32);
        return;
      }

      if (phase === 'hold') {
        render(1);
        if (elapsed >= holdMs()) {
          phase = 'deleting';
          phaseStartedAt = now;
        }
        timer = setTimeout(tick, 32);
        return;
      }

      if (phase === 'deleting') {
        const p = Math.max(0, 1 - elapsed / deleteMs);
        render(p);
        if (p <= 0) {
          phase = 'gap';
          phaseStartedAt = now;
        }
        timer = setTimeout(tick, 32);
        return;
      }

      // gap
      render(0);
      if (elapsed >= gapMs) {
        phraseIndex = (phraseIndex + 1) % 4;
        phase = 'typing';
        phaseStartedAt = now;
      }
      timer = setTimeout(tick, 32);
    };

    timer = setTimeout(tick, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [keySig]);

  return display;
}

export default function Auth({ mode, onNavigate, onAuthenticated, onLogout }) {
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginMethod, setLoginMethod] = useState('password');
  const [emailOtpRequestedFor, setEmailOtpRequestedFor] = useState('');
  const [fieldValues, setFieldValues] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    otp: '',
  });
  const isSignUp = mode === 'signup';
  const currentEmail = fieldValues.email.trim().toLowerCase();
  const isAdminEmail =
    Boolean(CONFIGURED_ADMIN_EMAIL) &&
    currentEmail === CONFIGURED_ADMIN_EMAIL;
  const requiresTwoStep = !isSignUp && isAdminEmail;
  const effectiveLoginMethod = requiresTwoStep
    ? emailOtpRequestedFor === currentEmail ? 'otp' : 'password'
    : loginMethod;
  const pendingEmail = sessionStorage.getItem('goldledger-pending-email') || '';
  const needsEmailVerification =
    sessionStorage.getItem('goldledger-pending-verification') === 'true';

  const placeholderKeys = needsEmailVerification && mode === 'pending'
    ? ['otp']
    : isSignUp
    ? ['fullName', 'email', 'password', 'confirmPassword']
    : effectiveLoginMethod === 'otp'
    ? emailOtpRequestedFor ? ['otp'] : ['email']
    : ['email', 'password'];

  const placeholders = useTypewriterPlaceholders(placeholderKeys, {
    fullName: fieldValues.fullName.length > 0,
    email: fieldValues.email.length > 0,
    password: fieldValues.password.length > 0,
    confirmPassword: fieldValues.confirmPassword.length > 0,
    otp: fieldValues.otp.length > 0,
  });

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setFieldValues((prev) => (prev[name] === value ? prev : { ...prev, [name]: value }));
  };

  const switchMode = (nextPath) => {
    setNotice('');
    setFieldValues({ fullName: '', email: '', password: '', confirmPassword: '', otp: '' });
    if (nextPath === '/login') {
      sessionStorage.removeItem('goldledger-pending-email');
      sessionStorage.removeItem('goldledger-pending-verification');
      sessionStorage.removeItem('goldledger-account-status');
    }
    setLoginMethod('password');
    setEmailOtpRequestedFor('');
    onNavigate(nextPath);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    if (isSignUp && formData.get('password') !== formData.get('confirmPassword')) {
      setNotice('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setNotice('');
    try {
      if (isSignUp) {
        const email = String(formData.get('email')).trim().toLowerCase();
        const { error } = await authClient.signUp.email({
          name: String(formData.get('fullName')).trim(),
          email,
          password: String(formData.get('password')),
          callbackURL: `${window.location.origin}/pending-approval`,
        });
        if (error) throw error;
        sessionStorage.setItem('goldledger-pending-email', email);
        sessionStorage.setItem('goldledger-pending-verification', 'true');
        onNavigate('/pending-approval');
        return;
      }

      const email = String(formData.get('email')).trim().toLowerCase();
      const emailRequiresTwoStep = Boolean(CONFIGURED_ADMIN_EMAIL) && email === CONFIGURED_ADMIN_EMAIL;
      if (emailRequiresTwoStep) {
        if (emailOtpRequestedFor !== email) {
          const password = String(formData.get('password'));
          await verifyAdminPassword(email, password);
          const { error } = await authClient.emailOtp.sendVerificationOtp({
            email,
            type: 'sign-in',
          });
          if (error) throw error;
          setEmailOtpRequestedFor(email);
          setFieldValues((previous) => ({ ...previous, email, otp: '' }));
          setNotice('Password verified. Enter the sign-in code sent to your email.');
          return;
        }

        const { error } = await authClient.signIn.emailOtp({
          email: emailOtpRequestedFor,
          otp: String(formData.get('otp')).trim(),
        });
        if (error) throw error;
        onAuthenticated(await loadCurrentUser());
        return;
      }

      if (!isSignUp && loginMethod === 'otp') {
        if (!emailOtpRequestedFor) {
          const { error } = await authClient.emailOtp.sendVerificationOtp({
            email,
            type: 'sign-in',
          });
          if (error) throw error;
          setEmailOtpRequestedFor(email);
          setFieldValues((previous) => ({ ...previous, email, otp: '' }));
          setNotice('If this email can sign in, a code will arrive shortly.');
          return;
        }

        const { error } = await authClient.signIn.emailOtp({
          email: emailOtpRequestedFor,
          otp: String(formData.get('otp')).trim(),
        });
        if (error) throw error;
        onAuthenticated(await loadCurrentUser());
        return;
      }

      const password = String(formData.get('password'));
      const { error } = await authClient.signIn.email({ email, password });
      if (error) throw error;
      onAuthenticated(await loadCurrentUser());
    } catch (error) {
      setNotice(`Could not complete the request: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyEmail = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setIsSubmitting(true);
    setNotice('');
    try {
      const { error } = await authClient.emailOtp.verifyEmail({
        email: pendingEmail,
        otp: String(formData.get('otp')).trim(),
      });
      if (error) throw error;
      sessionStorage.removeItem('goldledger-pending-verification');
      const user = await loadCurrentUser();
      sessionStorage.removeItem('goldledger-pending-email');
      onAuthenticated(user);
    } catch (error) {
      setNotice(`Could not verify the email: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setIsSubmitting(true);
    setNotice('');
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: pendingEmail,
        type: 'email-verification',
      });
      if (error) throw error;
      setNotice('A new verification code was sent to your email.');
    } catch (error) {
      setNotice(`Could not send a new code: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendSignInOtp = async () => {
    setIsSubmitting(true);
    setNotice('');
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: emailOtpRequestedFor,
        type: 'sign-in',
      });
      if (error) throw error;
      setNotice('If this email can sign in, a new code will arrive shortly.');
    } catch (error) {
      setNotice(`Could not send a new code: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetSignInOtp = () => {
    setEmailOtpRequestedFor('');
    setFieldValues((previous) => ({ ...previous, otp: '' }));
    setNotice('');
  };

  if (mode === 'pending') {
    const pendingVariant = needsEmailVerification ? 'verify' : 'approval';
    return (
      <main className={`auth-page auth-page--pending auth-page--pending-${pendingVariant}`}>
        <div className="auth-bg" aria-hidden="true">
          <span className="auth-bg-ring auth-bg-ring--a" />
          <span className="auth-bg-ring auth-bg-ring--b" />
          <span className="auth-bg-ring auth-bg-ring--c" />
          <span className="auth-bg-scan" />
          <span className="auth-bg-node auth-bg-node--1" />
          <span className="auth-bg-node auth-bg-node--2" />
          <span className="auth-bg-node auth-bg-node--3" />
        </div>
        <section className="auth-pending-card" aria-labelledby="pending-title">
          <div className="auth-brand auth-pending-brand">
            <span className="auth-brand-mark" aria-hidden="true">G</span>
            <span>GoldLedger</span>
          </div>
          {needsEmailVerification ? (
            <>
              <span className="auth-eyebrow">VERIFY YOUR EMAIL</span>
              <h1 id="pending-title">Check your inbox</h1>
              <p>
                Enter the verification code sent to <strong>{pendingEmail}</strong>.
                Your account will then be submitted for administrator approval.
              </p>
              <form className="auth-form" onSubmit={handleVerifyEmail}>
                <label className="auth-field">
                  <span>Verification code</span>
                  <input
                    type="text"
                    name="otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder={placeholders.otp || ' '}
                    value={fieldValues.otp}
                    onChange={handleFieldChange}
                    required
                  />
                </label>
                {notice && <p className="auth-notice" role="status">{notice}</p>}
                <button className="auth-submit-btn" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Verifying...' : 'Verify email'}
                </button>
              </form>
              <button
                className="auth-text-link"
                type="button"
                disabled={isSubmitting}
                onClick={handleResendVerification}
              >
                Resend verification code
              </button>
            </>
          ) : (
            <>
              <span className="auth-eyebrow">ACCOUNT REVIEW</span>
              <h1 id="pending-title">
                Your account {sessionStorage.getItem('goldledger-account-status') === 'rejected'
                  ? 'was not approved'
                  : 'is pending approval'}
              </h1>
              <p>
                The account for <strong>{pendingEmail}</strong> cannot access GoldLedger
                until an administrator approves it.
              </p>
              <p>Please contact your GoldLedger administrator to request approval.</p>
              <button className="auth-submit-btn" type="button" onClick={onLogout}>
                Sign out
              </button>
            </>
          )}
        </section>
      </main>
    );
  }

  const pageVariant = isSignUp ? 'signup' : 'login';

  return (
    <main className={`auth-page auth-page--${pageVariant}`}>
      <div className="auth-bg" aria-hidden="true">
        <div className={`auth-scene auth-scene--login ${pageVariant === 'login' ? 'is-active' : ''}`}>
          <span className="auth-bg-orb auth-bg-orb--a" />
          <span className="auth-bg-orb auth-bg-orb--b" />
          <span className="auth-bg-orb auth-bg-orb--c" />
          <span className="auth-bg-grid" />
          <span className="auth-bg-beam auth-bg-beam--a" />
          <span className="auth-bg-beam auth-bg-beam--b" />
          <span className="auth-bg-spark auth-bg-spark--1" />
          <span className="auth-bg-spark auth-bg-spark--2" />
          <span className="auth-bg-spark auth-bg-spark--3" />
          <span className="auth-bg-spark auth-bg-spark--4" />
          <span className="auth-bg-spark auth-bg-spark--5" />
          <span className="auth-bg-spark auth-bg-spark--6" />
        </div>
        <div className={`auth-scene auth-scene--signup ${pageVariant === 'signup' ? 'is-active' : ''}`}>
          <span className="auth-bg-orb auth-bg-orb--a" />
          <span className="auth-bg-orb auth-bg-orb--b" />
          <span className="auth-bg-orb auth-bg-orb--c" />
          <span className="auth-bg-grid" />
          <span className="auth-bg-beam auth-bg-beam--a" />
          <span className="auth-bg-beam auth-bg-beam--b" />
          <span className="auth-bg-spark auth-bg-spark--1" />
          <span className="auth-bg-spark auth-bg-spark--2" />
          <span className="auth-bg-spark auth-bg-spark--3" />
          <span className="auth-bg-spark auth-bg-spark--4" />
          <span className="auth-bg-spark auth-bg-spark--5" />
          <span className="auth-bg-spark auth-bg-spark--6" />
        </div>
      </div>
      <section className="auth-layout" aria-label="GoldLedger account access">
        <aside className="auth-brand-panel">
          <div className="auth-brand">
            <span className="auth-brand-mark" aria-hidden="true">G</span>
            <span>GoldLedger</span>
          </div>
          <div className="auth-brand-copy">
            <span className="auth-eyebrow">YOUR BUSINESS, IN BALANCE</span>
            <h1>Every record.<br />A clearer picture.</h1>
            <p>Keep your gold business organized with one simple place for workers, records, and daily activity.</p>
          </div>
          <div className="auth-brand-foot">
            <span className="auth-brand-dot" aria-hidden="true" />
            Simple records. Better decisions.
          </div>
        </aside>

        <section className="auth-form-panel">
          <div className="auth-mobile-brand">
            <span className="auth-brand-mark" aria-hidden="true">G</span>
            <span>GoldLedger</span>
          </div>
          <div className="auth-form-content">
            <div className="auth-form-header" key={pageVariant}>
              <span className="auth-eyebrow">{isSignUp ? 'GET STARTED' : 'WELCOME BACK'}</span>
              <h2>{isSignUp ? 'Create your account' : 'Sign in to your account'}</h2>
              <p className="auth-subtitle">
                {isSignUp
                  ? 'Set up your workspace to keep everything in one place.'
                  : 'Enter your details to continue to GoldLedger.'}
              </p>
            </div>

            <form className="auth-form" onSubmit={handleSubmit}>
              <div className={`auth-field-collapse ${isSignUp ? 'is-open' : ''}`} aria-hidden={!isSignUp}>
                <div className="auth-field-collapse-inner">
                  <label className="auth-field">
                    <span>Full name</span>
                    <input
                      type="text"
                      name="fullName"
                      placeholder={placeholders.fullName || ' '}
                      value={fieldValues.fullName}
                      onChange={handleFieldChange}
                      autoComplete="name"
                      required={isSignUp}
                      tabIndex={isSignUp ? 0 : -1}
                    />
                  </label>
                </div>
              </div>

              <label className="auth-field">
                <span>Email address</span>
                <input
                  type="email"
                  name="email"
                  placeholder={placeholders.email || ' '}
                  value={fieldValues.email}
                  onChange={handleFieldChange}
                  autoComplete="email"
                  readOnly={Boolean(emailOtpRequestedFor)}
                  required
                />
              </label>
              {effectiveLoginMethod === 'otp' ? (
                emailOtpRequestedFor && (
                  <label className="auth-field">
                    <span>Sign-in code</span>
                    <input
                      type="text"
                      name="otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder={placeholders.otp || ' '}
                      value={fieldValues.otp}
                      onChange={handleFieldChange}
                      required
                    />
                  </label>
                )
              ) : (
                <label className="auth-field">
                  <span>Password</span>
                  <input
                    type="password"
                    name="password"
                    placeholder={placeholders.password || ' '}
                    value={fieldValues.password}
                    onChange={handleFieldChange}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    minLength={8}
                    required
                  />
                </label>
              )}

              <div className={`auth-field-collapse ${isSignUp ? 'is-open' : ''}`} aria-hidden={!isSignUp}>
                <div className="auth-field-collapse-inner">
                  <label className="auth-field">
                    <span>Confirm password</span>
                    <input
                      type="password"
                      name="confirmPassword"
                      placeholder={placeholders.confirmPassword || ' '}
                      value={fieldValues.confirmPassword}
                      onChange={handleFieldChange}
                      autoComplete="new-password"
                      minLength={8}
                      required={isSignUp}
                      tabIndex={isSignUp ? 0 : -1}
                    />
                  </label>
                </div>
              </div>

              <div className={`auth-field-collapse auth-field-collapse--small ${!isSignUp && effectiveLoginMethod === 'password' ? 'is-open' : ''}`} aria-hidden={isSignUp || effectiveLoginMethod !== 'password'}>
                <div className="auth-field-collapse-inner auth-field-collapse-inner--end">
                  <button
                    className="auth-text-link auth-forgot-link"
                    type="button"
                    tabIndex={!isSignUp && effectiveLoginMethod === 'password' ? 0 : -1}
                    onClick={() => setNotice('Password recovery is not configured yet.')}
                  >
                    Forgot password?
                  </button>
                </div>
              </div>

              {notice && (
                <p className="auth-notice" role="status">{notice}</p>
              )}

              <button
                className="auth-submit-btn"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? 'Please wait...'
                  : isSignUp
                  ? 'Create account'
                  : effectiveLoginMethod === 'otp'
                  ? emailOtpRequestedFor ? 'Verify and sign in' : 'Send sign-in code'
                  : 'Sign in'}
              </button>
            </form>

            {!isSignUp && requiresTwoStep && emailOtpRequestedFor && (
              <div className="auth-switch">
                <button
                  type="button"
                  className="auth-text-link"
                  disabled={isSubmitting}
                  onClick={handleResendSignInOtp}
                >
                  Resend sign-in code
                </button>
                {' · '}
                <button
                  type="button"
                  className="auth-text-link"
                  disabled={isSubmitting}
                  onClick={resetSignInOtp}
                >
                  Change email address
                </button>
              </div>
            )}

            {!isSignUp && !requiresTwoStep && (
              <div className="auth-switch">
                {effectiveLoginMethod === 'otp' && emailOtpRequestedFor && (
                  <button
                    type="button"
                    className="auth-text-link"
                    disabled={isSubmitting}
                    onClick={handleResendSignInOtp}
                  >
                    Resend sign-in code
                  </button>
                )}
                {effectiveLoginMethod === 'otp' && emailOtpRequestedFor && ' · '}
                <button
                  type="button"
                  className="auth-text-link"
                  disabled={isSubmitting}
                  onClick={() => {
                    if (effectiveLoginMethod === 'otp') {
                      resetSignInOtp();
                      setLoginMethod('password');
                    } else {
                      setLoginMethod('otp');
                      setNotice('');
                    }
                  }}
                >
                  {effectiveLoginMethod === 'otp' ? 'Use your password instead' : 'Sign in with an email code'}
                </button>
              </div>
            )}

            <p className="auth-switch">
              {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
              <button
                type="button"
                className="auth-text-link"
                onClick={() => switchMode(isSignUp ? '/login' : '/signup')}
              >
                {isSignUp ? 'Sign in' : 'Sign up'}
              </button>
            </p>

            <p className="auth-demo-note">
              Sign-up requires email verification. New accounts need administrator
              approval before they can use GoldLedger.
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
