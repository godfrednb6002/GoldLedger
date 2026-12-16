import { BellIcon, SearchIcon } from './Icons.jsx';

export default function Topbar({ searchQuery, onSearchChange }) {
  return (
    <header className="topbar">
      <div className="search-box">
        <SearchIcon />
        <input
          type="text"
          placeholder="Search"
          aria-label="Search orders and records"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="topbar-right">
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
