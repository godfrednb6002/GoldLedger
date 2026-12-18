export default function LoadingScreen({ label = 'Loading your workspace' }) {
  return (
    <main className="loading-screen" role="status" aria-live="polite">
      <div className="loading-screen-glow" aria-hidden="true" />
      <div className="loading-screen-content">
        <div className="auth-brand loading-screen-brand">
          <span className="auth-brand-mark" aria-hidden="true">G</span>
          <span>GoldLedger</span>
        </div>
        <p className="loading-screen-label">{label}</p>
        <div className="loading-bar" aria-hidden="true">
          <span className="loading-bar-fill" />
        </div>
        <p className="loading-screen-hint">Preparing your records</p>
      </div>
    </main>
  );
}
