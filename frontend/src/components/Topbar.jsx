import { BellIcon } from './Icons.jsx';

export default function Topbar({ title = 'Dashboard' }) {
  return (
    <header className="topbar">
      <h1 className="topbar-title">{title}</h1>

      <div className="topbar-right">
        <div className="rate-capsule" aria-label="Live price">
          <span className="live-dot" aria-hidden="true" />
          <span className="rate-label">Live price:</span>
          <span className="rate-value">GHS 1030.00/Ib</span>
        </div>

        <button className="icon-circle-btn" aria-label="Notifications">
          <BellIcon />
        </button>

        <div className="user-profile">
          <div className="avatar avatar-zaina" aria-hidden="true">ZR</div>
          <div className="user-meta">
            <span className="user-name">Zaina Riddle</span>
            <span className="user-role">Admin</span>
          </div>
        </div>
      </div>
    </header>
  );
}
