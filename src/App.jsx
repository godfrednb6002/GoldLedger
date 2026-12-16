import { useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import Dashboard from './pages/Dashboard.jsx';

export default function App() {
  const [activeNav, setActiveNav] = useState('orders');
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <div className="app-shell">
      <Sidebar activeNav={activeNav} onSelectNav={setActiveNav} />

      <div className="main-area">
        <Topbar searchQuery={searchQuery} onSearchChange={setSearchQuery} />
        <Dashboard searchQuery={searchQuery} />
      </div>
    </div>
  );
}
