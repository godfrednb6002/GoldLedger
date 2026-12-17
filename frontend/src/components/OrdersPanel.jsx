import { useState } from 'react';
import { FILTER_TABS, ORDERS } from '../data/dashboardData.js';
import { SearchIcon } from './Icons.jsx';

export default function OrdersPanel({ searchQuery, onSearchChange }) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchOpen, setSearchOpen] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredOrders = ORDERS.filter((order) => {
    const matchesCategory = activeFilter === 'all' || order.category === activeFilter;
    const matchesQuery =
      normalizedQuery === '' ||
      order.id.toLowerCase().includes(normalizedQuery) ||
      order.worker.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

  return (
    <section className="panel orders-panel" aria-label="Most recent records">
      <div className="panel-header">
        <h2 className="panel-title">Most recent records</h2>

        <div className="orders-search">
          {searchOpen && (
            <input
              type="text"
              className="orders-search-input"
              placeholder="Search records..."
              aria-label="Search records"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoFocus
            />
          )}
          <button
            className="icon-circle-btn"
            aria-label="Toggle record search"
            onClick={() => {
              if (searchOpen && searchQuery) {
                onSearchChange('');
              }
              setSearchOpen((prev) => !prev);
            }}
          >
            <SearchIcon />
          </button>
        </div>
      </div>

      <div className="filter-tabs" role="tablist" aria-label="Record filters">
        {FILTER_TABS.map((tab) => {
          const isActive = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              className={`filter-tab ${isActive ? 'active' : ''}`}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveFilter(tab.key)}
            >
              <span>{tab.label}</span>
              <span className="tab-badge">{tab.count}</span>
            </button>
          );
        })}
      </div>

      <div className="orders-table-wrap">
        <table className="orders-table">
          <thead>
            <tr>
              <th>Record ID</th>
              <th>Worker&apos;s Name</th>
              <th>Amount paid (GHS)</th>
              <th>Tips (GHS)</th>
              <th>Total (GHS)</th>
              <th>Date &amp; Time</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={6} className="empty-state">
                  No matching records found.
                </td>
              </tr>
            ) : (
              filteredOrders.map((order) => {
                const amountPaidValue = Number(order.amountPaid ?? 0);
                const hasTips = order.tips !== null && order.tips !== undefined;
                const tipsValue = hasTips ? Number(order.tips) : null;
                const totalValue = amountPaidValue + (tipsValue ?? 0);
                return (
                  <tr key={order.id}>
                    <td>{order.id}</td>
                    <td>{order.worker}</td>
                    <td>GHS {amountPaidValue.toFixed(2)}</td>
                    <td>
                      {tipsValue === null ? (
                        '/'
                      ) : (
                        <span className="status-pill status-pill--transit">
                          GHS {tipsValue.toFixed(2)}
                        </span>
                      )}
                    </td>
                    <td>GHS {totalValue.toFixed(2)}</td>
                    <td>{order.dateTime || order.time || '/'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
