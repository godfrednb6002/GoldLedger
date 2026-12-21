import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import LoadingScreen from './components/LoadingScreen.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Records from './pages/Records.jsx';
import Workers from './pages/Workers.jsx';
import Settings from './pages/Settings.jsx';
import Auth from './pages/Auth.jsx';
import Accounts from './pages/Accounts.jsx';
import Analysis from './pages/Analysis.jsx';
import { authClient } from './data/auth.js';
import { loadCurrentUser, logoutAdminPasswordProof } from './data/api.js';
import {
  cacheWorkspaceUser,
  clearCachedWorkspaceUser,
  loadCachedWorkspaceUser,
  WorkspaceDataProvider,
} from './data/WorkspaceDataContext.jsx';

const ROUTES = {
  '/login': 'Sign in | GoldLedger',
  '/signup': 'Create account | GoldLedger',
  '/pending-approval': 'Approval pending | GoldLedger',
  '/dashboard': 'Dashboard | GoldLedger',
  '/records': 'Records | GoldLedger',
  '/workers': 'Workers | GoldLedger',
  '/analysis': 'Analysis | GoldLedger',
  '/settings': 'Settings | GoldLedger',
  '/accounts': 'Account approvals | GoldLedger',
};

const NAV_PATHS = {
  overview: '/dashboard',
  records: '/records',
  workers: '/workers',
  analysis: '/analysis',
  accounts: '/accounts',
  settings: '/settings',
};

const isConnectionFailure = (error) =>
  !navigator.onLine || error instanceof TypeError || error.status >= 500;

const DEV_BYPASS_AUTH =
  import.meta.env.DEV && import.meta.env.VITE_DEV_BYPASS_AUTH === 'true';
const DEV_USER = {
  id: 'local-dev-user',
  name: 'Local Dev',
  email: 'dev@local.test',
  role: 'admin',
  status: 'approved',
};

export default function App() {
  const [currentUser, setCurrentUser] = useState(() => (DEV_BYPASS_AUTH ? DEV_USER : null));
  const [currentPath, setCurrentPath] = useState(() => window.location.pathname);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoadingAuth, setIsLoadingAuth] = useState(!DEV_BYPASS_AUTH);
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
    if (currentUser?.status === 'approved') return undefined;

    const updateConnectivityTheme = () => {
      document.documentElement.dataset.connectivity = navigator.onLine ? 'online' : 'offline';
    };
    updateConnectivityTheme();
    window.addEventListener('online', updateConnectivityTheme);
    window.addEventListener('offline', updateConnectivityTheme);
    return () => {
      window.removeEventListener('online', updateConnectivityTheme);
      window.removeEventListener('offline', updateConnectivityTheme);
    };
  }, [currentUser?.status]);

  useEffect(() => {
    if (DEV_BYPASS_AUTH) return undefined;

    let active = true;
    const restoreSession = async () => {
      const cachedUser = await loadCachedWorkspaceUser().catch(() => null);
      try {
        const { data, error } = await authClient.getSession();
        let user = null;
        if (!error && data?.session) {
          try {
            user = await loadCurrentUser();
          } catch (sessionError) {
            if (isConnectionFailure(sessionError) && cachedUser) user = cachedUser;
            else throw sessionError;
          }
        } else {
          try {
            user = await loadCurrentUser();
          } catch (sessionError) {
            if (isConnectionFailure(sessionError)) {
              if (cachedUser) user = cachedUser;
              else throw sessionError;
            } else if (sessionError.status !== 401 || error) throw error || sessionError;
          }
        }
        if (user) {
          if (active) {
            await cacheWorkspaceUser(user).catch((cacheError) => {
              if (!active) return;
              setAuthError(`Offline sign-in could not be saved: ${cacheError.message}`);
            });
            if (!active) return;
            setCurrentUser(user);
            sessionStorage.setItem('goldledger-pending-email', user.email);
            sessionStorage.setItem('goldledger-account-status', user.status);
          }
        }
      } catch (error) {
        if (active && isConnectionFailure(error) && cachedUser) {
          setCurrentUser(cachedUser);
          sessionStorage.setItem('goldledger-pending-email', cachedUser.email);
          sessionStorage.setItem('goldledger-account-status', cachedUser.status);
        } else if (active && isConnectionFailure(error)) {
          // The API is unreachable and there is no offline copy. Let the user
          // reach the sign-in screen instead of blocking the whole app.
          setCurrentUser(null);
        } else if (active) {
          setAuthError(`Could not restore your session: ${error.message}`);
        }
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
    void cacheWorkspaceUser(user).catch((error) => {
      setAuthError(`Offline sign-in could not be saved: ${error.message}`);
    });
    setCurrentUser(user);
    sessionStorage.setItem('goldledger-pending-email', user.email);
    sessionStorage.removeItem('goldledger-pending-verification');
    sessionStorage.setItem('goldledger-account-status', user.status);
    navigate(user.status === 'approved' ? '/dashboard' : '/pending-approval');
  };

  const handleLogout = async () => {
    try {
      await logoutAdminPasswordProof();
      const { error } = await authClient.signOut();
      if (error) throw error;
      sessionStorage.removeItem('goldledger-pending-email');
      sessionStorage.removeItem('goldledger-pending-verification');
      sessionStorage.removeItem('goldledger-account-status');
      await clearCachedWorkspaceUser();
      setCurrentUser(null);
      setAuthError('');
      navigate('/login');
    } catch (error) {
      setAuthError(`Could not sign out: ${error.message}`);
    }
  };

  if (isLoadingAuth) {
    return <LoadingScreen label="Checking your account" />;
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
    <WorkspaceDataProvider user={currentUser} onUserUpdate={setCurrentUser}>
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
            <Records isAdmin={currentUser.role === 'admin'} />
          ) : activeNav === 'workers' ? (
            <Workers />
          ) : activeNav === 'analysis' ? (
            <Analysis />
          ) : activeNav === 'settings' ? (
            <Settings isAdmin={currentUser.role === 'admin'} />
          ) : (
            <Dashboard searchQuery={searchQuery} onSearchChange={setSearchQuery} />
          )}
        </div>
      </div>
    </WorkspaceDataProvider>
  );
}
