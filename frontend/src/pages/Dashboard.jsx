import { useState } from 'react';
import KpiGrid from '../components/KpiGrid.jsx';
import ActivityChart from '../components/ActivityChart.jsx';
import TopCustomers from '../components/TopCustomers.jsx';
import OrdersPanel from '../components/OrdersPanel.jsx';

export default function Dashboard({ searchQuery, onSearchChange }) {
  const [weightUnit, setWeightUnit] = useState('lbs');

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
