import { useEffect, useState } from 'react';
import KpiGrid from '../components/KpiGrid.jsx';
import ActivityChart from '../components/ActivityChart.jsx';
import TopCustomers from '../components/TopCustomers.jsx';
import OrdersPanel from '../components/OrdersPanel.jsx';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

export default function Dashboard({ searchQuery, onSearchChange }) {
  const { settings } = useWorkspaceData();
  const [weightUnit, setWeightUnit] = useState('lbs');

  useEffect(() => {
    if (settings?.weightUnit) setWeightUnit(settings.weightUnit);
  }, [settings?.weightUnit]);

  return (
    <main className="dashboard-content">
      <KpiGrid weightUnit={weightUnit} onWeightUnitChange={setWeightUnit} />

      <div className="lower-grid">
        <div className="left-column">
          <ActivityChart />
          <TopCustomers weightUnit={weightUnit} />
        </div>

        <OrdersPanel searchQuery={searchQuery} onSearchChange={onSearchChange} />
      </div>
    </main>
  );
}
