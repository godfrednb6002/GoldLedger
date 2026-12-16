import { TOP_CUSTOMERS } from '../data/dashboardData.js';
import { ArrowUpRightIcon } from './Icons.jsx';

export default function TopCustomers() {
  return (
    <section className="panel customers-panel" aria-label="Top Customers">
      <div className="panel-header">
        <h2 className="panel-title">Top Customers</h2>
      </div>

      <div className="customers-grid">
        {TOP_CUSTOMERS.map((customer) => (
          <article className="customer-card" key={customer.id}>
            <div className="customer-info">
              <div className={`avatar ${customer.avatarClass}`} aria-hidden="true">
                {customer.initials}
              </div>
              <div>
                <div className="customer-name">{customer.name}</div>
                <div className="customer-company">{customer.company}</div>
              </div>
            </div>
            <div className="customer-footer">
              <div className="customer-orders">
                <span className="customer-count">{customer.orders}</span>
                <span className="customer-unit">Orders</span>
              </div>
              <button className="arrow-btn" aria-label={`View ${customer.name} details`}>
                <ArrowUpRightIcon />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
