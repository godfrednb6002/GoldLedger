import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Records from './pages/Records.jsx';
import Workers from './pages/Workers.jsx';
import Settings from './pages/Settings.jsx';
import Auth from './pages/Auth.jsx';
import Accounts from './pages/Accounts.jsx';
import { clearDemoSession, loadDemoSession } from './data/authStore.js';

const ROUTES = {
  '/login': 'Sign in | GoldLedger',
  '/signup': 'Create account | GoldLedger',
  '/pending-approval': 'Approval pending | GoldLedger',
  '/dashboard': 'Dashboard | GoldLedger',
  '/records': 'Records | GoldLedger',
  '/workers': 'Workers | GoldLedger',
  '/settings': 'Settings | GoldLedger',
  '/accounts': 'Account approvals | GoldLedger',
};

const NAV_PATHS = {
  overview: '/dashboard',
  records: '/records',
  workers: '/workers',
  accounts: '/accounts',
  settings: '/settings',
};

export default function App() {
  const [currentUser, setCurrentUser] = useState(loadDemoSession);
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);
  const [searchQuery, setSearchQuery] = useState('');

  const navigate = (path, replace = false) => {
    if (replace) {
      window.history.replaceState(null, '', path);
    } else {
      window.history.pushState(null, '', path);
    }
    setCurrentPath(path);
  };

  useEffect(() => {
    const handlePopState = () => setCurrentPath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const authPaths = ['/login', '/signup', '/pending-approval'];
    const protectedPaths = ['/dashboard', '/records', '/workers', '/settings', '/accounts'];

    if (!ROUTES[currentPath]) {
      navigate(currentUser ? '/dashboard' : '/login', true);
      return;
    }
    if (!currentUser && protectedPaths.includes(currentPath)) {
      navigate('/login', true);
      return;
    }
    if (currentUser && authPaths.includes(currentPath)) {
      navigate('/dashboard', true);
      return;
    }
    if (currentPath === '/accounts' && currentUser.role !== 'admin') {
      navigate('/dashboard', true);
      return;
    }

    document.title = ROUTES[currentPath];
  }, [currentPath, currentUser]);

  const handleAuthenticated = (user) => {
    setCurrentUser(user);
    navigate('/dashboard');
  };

  if (!currentUser) {
    const authMode = currentPath === '/signup'
      ? 'signup'
      : currentPath === '/pending-approval'
      ? 'pending'
      : 'login';
    return (
      <Auth
        mode={authMode}
        onNavigate={navigate}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const activeNav = Object.keys(NAV_PATHS).find(
    (navItem) => NAV_PATHS[navItem] === currentPath
  ) || 'overview';
  const pageTitle = currentPath === '/accounts'
    ? 'Accounts'
    : currentPath === '/records'
    ? 'Records'
    : currentPath === '/workers'
    ? 'Workers'
    : currentPath === '/settings'
    ? 'Settings'
    : 'Dashboard';

  return (
    <div className="app-shell">
      <Sidebar
        activeNav={activeNav}
        isAdmin={currentUser.role === 'admin'}
        onSelectNav={(navItem) => {
          if (navItem === 'logout') {
            clearDemoSession();
            setCurrentUser(null);
            navigate('/login');
            return;
          }
          navigate(NAV_PATHS[navItem] || '/dashboard');
        }}
      />

      <div className="main-area">
        <Topbar title={pageTitle} user={currentUser} />
        {activeNav === 'accounts' && currentUser.role === 'admin' ? (
          <Accounts />
        ) : activeNav === 'records' ? (
          <Records />
        ) : activeNav === 'workers' ? (
          <Workers />
        ) : activeNav === 'settings' ? (
          <Settings isAdmin={currentUser.role === 'admin'} />
        ) : (
          <Dashboard searchQuery={searchQuery} onSearchChange={setSearchQuery} />
        )}
      </div>
    </div>
  );
}
