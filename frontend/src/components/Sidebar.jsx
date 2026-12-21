import { useEffect, useRef, useState } from 'react';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import SyncStatusPanel from './SyncStatusPanel.jsx';

const NAV_ITEMS = [
  {
    key: 'overview',
    label: 'Overview',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    key: 'records',
    label: 'Records',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    ),
  },
  {
    key: 'workers',
    label: 'Workers',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    key: 'accounts',
    label: 'Accounts',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="4" />
        <path d="M3 21v-2a6 6 0 0 1 12 0v2" />
        <path d="M16 11a4 4 0 0 0 0-6" />
        <path d="M18 15a5 5 0 0 1 3 4v2" />
      </svg>
    ),
  },
];

export default function Sidebar({ activeNav, isAdmin, onSelectNav }) {
  const [expanded, setExpanded] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const hoverTimerRef = useRef(null);
  const { settings, connectivity, mutations } = useWorkspaceData();
  const shopName = settings?.shopName || 'GoldLedger';

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  const handleMouseEnter = () => {
    hoverTimerRef.current = setTimeout(() => {
      setExpanded(true);
    }, 2000);
  };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setExpanded(false);
  };

  return (
    <aside
      className={`sidebar ${expanded ? 'sidebar--expanded' : ''}`}
      aria-label="Primary Navigation"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="sidebar-top">
        <button
          className="brand-logo"
          onClick={() => onSelectNav('overview')}
          aria-label={`${shopName} Dashboard`}
        >
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="14" cy="14" r="13" fill="var(--accent)" />
            <circle cx="10" cy="10" r="2" fill="#0D0D0D" />
            <circle cx="17.5" cy="9.5" r="1.5" fill="#0D0D0D" />
            <circle cx="12" cy="17.5" r="1.8" fill="#0D0D0D" />
            <circle cx="18.5" cy="16.5" r="1.2" fill="#0D0D0D" />
          </svg>
          {expanded && <span className="brand-name">{shopName}</span>}
        </button>

        <nav className="nav-group">
          {NAV_ITEMS.filter((item) => item.key !== 'accounts' || isAdmin).map((item) => (
            <button
              key={item.key}
              className={`nav-btn nav-btn--${item.key} ${activeNav === item.key ? 'active' : ''}`}
              onClick={() => onSelectNav(item.key)}
              title={item.label}
              aria-label={item.label}
            >
              {item.icon}
              {expanded && <span className="nav-label">{item.label}</span>}
            </button>
          ))}
          <button
            className={`nav-btn ${activeNav === 'analysis' ? 'active' : ''}`}
            onClick={() => onSelectNav('analysis')}
            title="Analysis"
            aria-label="Analysis"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 3v18h18" />
              <path d="M18.7 8l-5.1 5.2-2.8-2.7L7 14.3" />
            </svg>
            {expanded && <span className="nav-label">Analysis</span>}
          </button>
          <button
            className={`nav-btn sync-nav-btn ${syncOpen ? 'active' : ''}`}
            onClick={() => setSyncOpen((open) => !open)}
            title="Synchronization status"
            aria-label="Synchronization status"
            aria-expanded={syncOpen}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 7v5h-5" />
              <path d="M4 17v-5h5" />
              <path d="M5.6 9a7 7 0 0 1 11.6-2L20 12" />
              <path d="M18.4 15a7 7 0 0 1-11.6 2L4 12" />
            </svg>
            <span className={`sync-nav-dot sync-nav-dot--${connectivity}`} aria-hidden="true" />
            {mutations.length > 0 && <span className="sync-nav-count">{mutations.length}</span>}
            {expanded && <span className="nav-label">Sync</span>}
          </button>
        </nav>
      </div>

      <div className="sidebar-bottom">
        <button
          className={`nav-btn ${activeNav === 'settings' ? 'active' : ''}`}
          onClick={() => onSelectNav('settings')}
          title="Settings"
          aria-label="Settings"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          {expanded && <span className="nav-label">Settings</span>}
        </button>

        <button
          className="nav-btn"
          onClick={() => onSelectNav('logout')}
          title="Log out"
          aria-label="Log out"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          {expanded && <span className="nav-label">Log out</span>}
        </button>
      </div>
      {syncOpen && <SyncStatusPanel onClose={() => setSyncOpen(false)} />}
    </aside>
  );
}
