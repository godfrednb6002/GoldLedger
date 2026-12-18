import { useState } from 'react';
import { authClient } from '../data/auth.js';
import { loadCurrentUser } from '../data/api.js';

export default function Auth({ mode, onNavigate, onAuthenticated, onLogout }) {
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSignUp = mode === 'signup';
  const pendingEmail = sessionStorage.getItem('goldledger-pending-email') || '';
  const needsEmailVerification =
    sessionStorage.getItem('goldledger-pending-verification') === 'true';

  const switchMode = (nextPath) => {
    setNotice('');
    if (nextPath === '/login') {
      sessionStorage.removeItem('goldledger-pending-email');
      sessionStorage.removeItem('goldledger-pending-verification');
      sessionStorage.removeItem('goldledger-account-status');
    }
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
        await authClient.signUp.email({
          name: String(formData.get('fullName')).trim(),
          email,
          password: String(formData.get('password')),
          callbackURL: `${window.location.origin}/pending-approval`,
        });
        sessionStorage.setItem('goldledger-pending-email', email);
        sessionStorage.setItem('goldledger-pending-verification', 'true');
        onNavigate('/pending-approval');
        return;
      }

      await authClient.signIn.email({
        email: String(formData.get('email')).trim().toLowerCase(),
        password: String(formData.get('password')),
      });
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
      await authClient.emailOtp.verifyEmail({
        email: pendingEmail,
        otp: String(formData.get('otp')).trim(),
      });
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
      await authClient.emailOtp.sendVerificationOtp({
        email: pendingEmail,
        type: 'email-verification',
      });
      setNotice('A new verification code was sent to your email.');
    } catch (error) {
      setNotice(`Could not send a new code: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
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
                      placeholder="Your name"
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
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </label>
              <label className="auth-field">
                <span>Password</span>
                <input
                  type="password"
                  name="password"
                  placeholder="At least 8 characters"
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  minLength={8}
                  required
                />
              </label>

              <div className={`auth-field-collapse ${isSignUp ? 'is-open' : ''}`} aria-hidden={!isSignUp}>
                <div className="auth-field-collapse-inner">
                  <label className="auth-field">
                    <span>Confirm password</span>
                    <input
                      type="password"
                      name="confirmPassword"
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      minLength={8}
                      required={isSignUp}
                      tabIndex={isSignUp ? 0 : -1}
                    />
                  </label>
                </div>
              </div>

              <div className={`auth-field-collapse auth-field-collapse--small ${!isSignUp ? 'is-open' : ''}`} aria-hidden={isSignUp}>
                <div className="auth-field-collapse-inner auth-field-collapse-inner--end">
                  <button
                    className="auth-text-link auth-forgot-link"
                    type="button"
                    tabIndex={!isSignUp ? 0 : -1}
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
                  : 'Sign in'}
              </button>
            </form>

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
