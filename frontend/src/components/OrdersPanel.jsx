import { useState } from 'react';
import { FILTER_TABS, ORDERS } from '../data/dashboardData.js';
import { SearchIcon } from './Icons.jsx';

export default function OrdersPanel({ searchQuery, onSearchChange }) {
  const [activeFilter, setActiveFilter] = useState('chops');
  const [searchOpen, setSearchOpen] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredOrders = ORDERS.filter((order) => {
    const matchesCategory = activeFilter === 'all' || order.category === activeFilter;
    const matchesQuery =
      normalizedQuery === '' ||
      order.id.toLowerCase().includes(normalizedQuery) ||
      order.address.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

  return (
    <section className="panel orders-panel" aria-label="Orders">
      <div className="panel-header">
        <h2 className="panel-title">Orders</h2>

        <div className="orders-search">
          {searchOpen && (
            <input
              type="text"
              className="orders-search-input"
              placeholder="Search orders..."
              aria-label="Search orders"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoFocus
            />
          )}
          <button
            className="icon-circle-btn"
            aria-label="Toggle order search"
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

      <div className="filter-tabs" role="tablist" aria-label="Order status filters">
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
              <th>Order ID</th>
              <th>Delivery address</th>
              <th>Expires</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={4} className="empty-state">
                  No matching orders found.
                </td>
              </tr>
            ) : (
              filteredOrders.map((order) => (
                <tr key={order.id}>
                  <td>{order.id}</td>
                  <td>{order.address}</td>
                  <td>{order.expires}</td>
                  <td>
                    <span
                      className={`status-pill ${
                        order.status === 'In transit'
                          ? 'status-pill--transit'
                          : 'status-pill--picked'
                      }`}
                    >
                      {order.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
