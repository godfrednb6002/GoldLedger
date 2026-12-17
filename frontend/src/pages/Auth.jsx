import { useState } from 'react';
import {
  authenticateDemoUser,
  registerDemoUser,
  saveDemoSession,
} from '../data/authStore.js';

export default function Auth({ mode, onNavigate, onAuthenticated }) {
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSignUp = mode === 'signup';
  const pendingEmail = sessionStorage.getItem('goldledger-pending-email') || '';

  const switchMode = (nextPath) => {
    setNotice('');
    if (nextPath === '/login') {
      sessionStorage.removeItem('goldledger-pending-email');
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
        const user = await registerDemoUser({
          name: formData.get('fullName'),
          email: formData.get('email'),
          password: formData.get('password'),
        });
        if (user.status === 'pending') {
          sessionStorage.setItem('goldledger-pending-email', user.email);
          onNavigate('/pending-approval');
          return;
        }
        saveDemoSession(user);
        onAuthenticated(user);
        return;
      }

      const user = await authenticateDemoUser(
        formData.get('email'),
        formData.get('password')
      );
      if (!user) {
        setNotice('Email or password is incorrect.');
      } else if (user.status === 'pending') {
        sessionStorage.setItem('goldledger-pending-email', user.email);
        onNavigate('/pending-approval');
      } else {
        saveDemoSession(user);
        onAuthenticated(user);
      }
    } catch (error) {
      setNotice(`Could not complete the request: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (mode === 'pending') {
    return (
      <main className="auth-page">
        <section className="auth-pending-card" aria-labelledby="pending-title">
          <div className="auth-brand auth-pending-brand">
            <span className="auth-brand-mark" aria-hidden="true">G</span>
            <span>GoldLedger</span>
          </div>
          <span className="auth-eyebrow">ACCOUNT REVIEW</span>
          <h1 id="pending-title">Your account is pending approval</h1>
          <p>
            The account for <strong>{pendingEmail}</strong> cannot sign in until an
            administrator approves it.
          </p>
          <p>Please contact your GoldLedger administrator to request approval.</p>
          <button
            className="auth-submit-btn"
            type="button"
            onClick={() => switchMode('/login')}
          >
            Back to sign in
          </button>
          <p className="auth-demo-note">
            This local demo stores account data in this browser only.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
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
            <span className="auth-eyebrow">{isSignUp ? 'GET STARTED' : 'WELCOME BACK'}</span>
            <h2>{isSignUp ? 'Create your account' : 'Sign in to your account'}</h2>
            <p className="auth-subtitle">
              {isSignUp
                ? 'Set up your workspace to keep everything in one place.'
                : 'Enter your details to continue to GoldLedger.'}
            </p>

            <form className="auth-form" onSubmit={handleSubmit}>
              {isSignUp && (
                <label className="auth-field">
                  <span>Full name</span>
                  <input
                    type="text"
                    name="fullName"
                    placeholder="Your name"
                    autoComplete="name"
                    required
                  />
                </label>
              )}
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
              {isSignUp && (
                <label className="auth-field">
                  <span>Confirm password</span>
                  <input
                    type="password"
                    name="confirmPassword"
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                </label>
              )}

              {!isSignUp && (
                <button
                  className="auth-text-link auth-forgot-link"
                  type="button"
                  onClick={() => setNotice('Password recovery is not available in this local demo.')}
                >
                  Forgot password?
                </button>
              )}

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
              Local demo only. admin@gmail.com is the admin account; all other sign-ups
              require approval. Do not use real passwords.
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
