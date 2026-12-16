import { TOP_CUSTOMERS } from '../data/dashboardData.js';
import { ArrowUpRightIcon } from './Icons.jsx';

const GRAMS_PER_POUND = 453.592;

export default function TopCustomers({ weightUnit }) {
  return (
    <section className="panel customers-panel" aria-label="Top Customers">
      <div className="panel-header">
        <h2 className="panel-title">Top Customers</h2>
      </div>

      <div className="customers-grid">
        {TOP_CUSTOMERS.map((customer) => {
          const weightValue =
            weightUnit === 'g'
              ? Math.round(customer.weightLbs * GRAMS_PER_POUND).toLocaleString()
              : customer.weightLbs.toLocaleString();

          return (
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
                  <span className="customer-count">{weightValue}</span>
                  <span className="customer-unit">{weightUnit}</span>
                </div>
                <button className="arrow-btn" aria-label={`View ${customer.name} details`}>
                  <ArrowUpRightIcon />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
