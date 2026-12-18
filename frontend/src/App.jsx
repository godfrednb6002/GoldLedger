import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Records from './pages/Records.jsx';
import Workers from './pages/Workers.jsx';
import Settings from './pages/Settings.jsx';
import Auth from './pages/Auth.jsx';
import Accounts from './pages/Accounts.jsx';
import { authClient } from './data/auth.js';
import { loadCurrentUser, logoutEnvAdmin } from './data/api.js';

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
  const [currentUser, setCurrentUser] = useState(null);
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState('');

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
    let active = true;
    const restoreSession = async () => {
      try {
        const { data, error } = await authClient.getSession();
        let user = null;
        if (!error && data?.session) {
          user = await loadCurrentUser();
        } else {
          try {
            user = await loadCurrentUser();
          } catch (sessionError) {
            if (sessionError.status !== 401 || error) throw error || sessionError;
          }
        }
        if (user) {
          if (active) {
            setCurrentUser(user);
            sessionStorage.setItem('goldledger-pending-email', user.email);
            sessionStorage.setItem('goldledger-account-status', user.status);
          }
        }
      } catch (error) {
        if (active) setAuthError(`Could not restore your session: ${error.message}`);
      } finally {
        if (active) setIsLoadingAuth(false);
      }
    };

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const authPaths = ['/login', '/signup', '/pending-approval'];
    const protectedPaths = ['/dashboard', '/records', '/workers', '/settings', '/accounts'];

    if (isLoadingAuth || authError) return;
    if (!ROUTES[currentPath]) {
      navigate(currentUser ? '/dashboard' : '/login', true);
      return;
    }
    if (currentUser && currentUser.status !== 'approved' && currentPath !== '/pending-approval') {
      navigate('/pending-approval', true);
      return;
    }
    if (!currentUser && protectedPaths.includes(currentPath)) {
      navigate('/login', true);
      return;
    }
    if (currentUser?.status === 'approved' && authPaths.includes(currentPath)) {
      navigate('/dashboard', true);
      return;
    }
    if (currentPath === '/accounts' && currentUser?.role !== 'admin') {
      navigate('/dashboard', true);
      return;
    }

    document.title = ROUTES[currentPath];
  }, [currentPath, currentUser, isLoadingAuth, authError]);

  const handleAuthenticated = (user) => {
    setCurrentUser(user);
    sessionStorage.setItem('goldledger-pending-email', user.email);
    sessionStorage.removeItem('goldledger-pending-verification');
    sessionStorage.setItem('goldledger-account-status', user.status);
    navigate(user.status === 'approved' ? '/dashboard' : '/pending-approval');
  };

  const handleLogout = async () => {
    try {
      await logoutEnvAdmin();
      const { error } = await authClient.signOut();
      if (error) throw error;
      sessionStorage.removeItem('goldledger-pending-email');
      sessionStorage.removeItem('goldledger-pending-verification');
      sessionStorage.removeItem('goldledger-account-status');
      setCurrentUser(null);
      setAuthError('');
      navigate('/login');
    } catch (error) {
      setAuthError(`Could not sign out: ${error.message}`);
    }
  };

  if (isLoadingAuth) {
    return <main className="auth-page"><p role="status">Checking your account...</p></main>;
  }

  if (authError) {
    return (
      <main className="auth-page">
        <section className="auth-pending-card">
          <h1>Account connection failed</h1>
          <p role="alert">{authError}</p>
          <button className="auth-submit-btn" type="button" onClick={() => window.location.reload()}>
            Retry
          </button>
        </section>
      </main>
    );
  }

  if (!currentUser || currentUser.status !== 'approved') {
    const authMode = currentPath === '/signup'
      ? 'signup'
      : currentPath === '/pending-approval' || currentUser
      ? 'pending'
      : 'login';
    return (
      <Auth
        mode={authMode}
        onNavigate={navigate}
        onAuthenticated={handleAuthenticated}
        onLogout={handleLogout}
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
            void handleLogout();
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
