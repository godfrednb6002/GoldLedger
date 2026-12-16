import { useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Records from './pages/Records.jsx';
import Workers from './pages/Workers.jsx';

export default function App() {
  const [activeNav, setActiveNav] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');

  const pageTitle =
    activeNav === 'records'
      ? 'Records'
      : activeNav === 'workers'
      ? 'Workers'
      : 'Dashboard';

  return (
    <div className="app-shell">
      <Sidebar activeNav={activeNav} onSelectNav={setActiveNav} />

      <div className="main-area">
        <Topbar title={pageTitle} />
        {activeNav === 'records' ? (
          <Records />
        ) : activeNav === 'workers' ? (
          <Workers />
        ) : (
          <Dashboard searchQuery={searchQuery} onSearchChange={setSearchQuery} />
        )}
      </div>
    </div>
  );
}
