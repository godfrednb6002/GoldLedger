import KpiGrid from '../components/KpiGrid.jsx';
import ActivityChart from '../components/ActivityChart.jsx';
import TopCustomers from '../components/TopCustomers.jsx';
import OrdersPanel from '../components/OrdersPanel.jsx';

export default function Dashboard({ searchQuery }) {
  return (
    <main className="dashboard-content">
      <KpiGrid />
      <ActivityChart />

      <div className="bottom-row">
        <TopCustomers />
        <OrdersPanel searchQuery={searchQuery} />
      </div>
    </main>
  );
}
