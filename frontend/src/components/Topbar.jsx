export default function Topbar({ title = 'Dashboard', user }) {
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <header className="topbar">
      <h1 className="topbar-title">{title}</h1>

      <div className="topbar-right">
        <div className="rate-capsule" aria-label="Live price">
          <span className="live-dot" aria-hidden="true" />
          <span className="rate-label">Live price:</span>
          <span className="rate-value">GHS 1030.00/Ib</span>
        </div>

        <div className="user-profile">
          <div className="avatar avatar-zaina" aria-hidden="true">{initials}</div>
          <div className="user-meta">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{user.role === 'admin' ? 'Admin' : 'User'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
