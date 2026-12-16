import { useState } from 'react';
import { FILTER_TABS, ORDERS } from '../data/dashboardData.js';
import { SearchIcon } from '../components/Icons.jsx';

const GRAMS_PER_POUND = 453.592;

const CATEGORY_LABELS = {
  chops: 'Chops',
  payout: 'Pay Out',
  'chops-paid': 'Chops paid',
};

const CATEGORY_CLASSES = {
  chops: 'category-pill--chops',
  payout: 'category-pill--payout',
  'chops-paid': 'category-pill--paid',
};

const INITIAL_RECORDS = ORDERS.map((item, idx) => ({
  ...item,
  weightLbs: 18 + idx * 7,
}));

export default function Records() {
  const [records, setRecords] = useState(INITIAL_RECORDS);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [weightUnit, setWeightUnit] = useState('lbs');
  const [showForm, setShowForm] = useState(false);
  const [workerName, setWorkerName] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [tipsInput, setTipsInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('chops');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredRecords = records.filter((record) => {
    const matchesCategory = activeFilter === 'all' || record.category === activeFilter;
    const matchesQuery =
      normalizedQuery === '' ||
      record.id.toLowerCase().includes(normalizedQuery) ||
      record.worker.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

  const formatWeight = (lbs) => {
    if (weightUnit === 'g') {
      return `${Math.round(lbs * GRAMS_PER_POUND).toLocaleString()} g`;
    }
    return `${lbs.toLocaleString()} lbs`;
  };

  const handleAddRecord = (e) => {
    e.preventDefault();
    if (!workerName.trim()) return;

    const numericWeight = parseFloat(weightInput) || 0;
    const weightLbs =
      weightUnit === 'g' ? numericWeight / GRAMS_PER_POUND : numericWeight;
    const numericTips = parseFloat(tipsInput) || 0;
    const nextId = `#${10600 + records.length}`;
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const newRecord = {
      id: nextId,
      worker: workerName.trim(),
      weightLbs: Math.round(weightLbs * 100) / 100,
      time: timeStr,
      tips: `GHS ${numericTips.toFixed(2)}`,
      category: categoryInput,
    };

    setRecords((prev) => [newRecord, ...prev]);
    setWorkerName('');
    setWeightInput('');
    setTipsInput('');
    setCategoryInput('chops');
    setShowForm(false);
  };

  return (
    <main className="dashboard-content">
      <section className="panel records-page-panel" aria-label="Records Management">
        <div className="panel-header records-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Record filters">
            {FILTER_TABS.map((tab) => {
              const isActive = activeFilter === tab.key;
              const count =
                tab.key === 'all'
                  ? records.length
                  : records.filter((r) => r.category === tab.key).length;

              return (
                <button
                  key={tab.key}
                  className={`filter-tab ${isActive ? 'active' : ''}`}
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveFilter(tab.key)}
                >
                  <span>{tab.label}</span>
                  <span className="tab-badge">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="records-controls">
            <div className="records-search-wrap">
              <SearchIcon />
              <input
                type="text"
                className="records-search-input"
                placeholder="Search ID or worker..."
                aria-label="Search records"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <select
              className="unit-select"
              aria-label="Weight unit"
              value={weightUnit}
              onChange={(e) => setWeightUnit(e.target.value)}
            >
              <option value="lbs">lbs</option>
              <option value="g">g</option>
            </select>

            <button
              className="primary-pill-btn"
              onClick={() => setShowForm((prev) => !prev)}
            >
              {showForm ? 'Cancel' : '+ New Record'}
            </button>
          </div>
        </div>

        {showForm && (
          <form className="record-form" onSubmit={handleAddRecord}>
            <input
              type="text"
              placeholder="Worker's Name"
              value={workerName}
              onChange={(e) => setWorkerName(e.target.value)}
              required
            />
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder={`Weight (${weightUnit})`}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              required
            />
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Tips (GHS)"
              value={tipsInput}
              onChange={(e) => setTipsInput(e.target.value)}
              required
            />
            <select
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value)}
              aria-label="Record category"
            >
              <option value="chops">Chops</option>
              <option value="payout">Pay Out</option>
              <option value="chops-paid">Chops paid</option>
            </select>
            <button type="submit" className="primary-pill-btn">
              Save Record
            </button>
          </form>
        )}

        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th>Record ID</th>
                <th>Worker&apos;s Name</th>
                <th>Weight ({weightUnit})</th>
                <th>Time</th>
                <th>Category</th>
                <th>Tips</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="empty-state">
                    No matching records found.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((record) => (
                  <tr key={record.id}>
                    <td>{record.id}</td>
                    <td>{record.worker}</td>
                    <td>{formatWeight(record.weightLbs)}</td>
                    <td>{record.time}</td>
                    <td>
                      <span
                        className={`status-pill ${
                          CATEGORY_CLASSES[record.category] || 'status-pill--picked'
                        }`}
                      >
                        {CATEGORY_LABELS[record.category] || record.category}
                      </span>
                    </td>
                    <td>
                      <span className="status-pill status-pill--transit">
                        {record.tips}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
