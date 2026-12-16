import KpiGrid from '../components/KpiGrid.jsx';
import ActivityChart from '../components/ActivityChart.jsx';
import TopCustomers from '../components/TopCustomers.jsx';
import OrdersPanel from '../components/OrdersPanel.jsx';

export default function Dashboard({ searchQuery }) {
  return (
    <main className="dashboard-content">
      <KpiGrid />

      <div className="lower-grid">
        <div className="left-column">
          <ActivityChart />
          <TopCustomers />
        </div>

        <OrdersPanel searchQuery={searchQuery} />
      </div>
    </main>
  );
}
