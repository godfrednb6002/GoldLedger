import { useState } from 'react';
import { TOP_WORKERS } from '../data/dashboardData.js';
import { SearchIcon } from '../components/Icons.jsx';

const GRAMS_PER_POUND = 453.592;

const INITIAL_WORKERS = [
  ...TOP_WORKERS.map((w, idx) => ({
    ...w,
    chopOwned: 420 - idx * 65,
    recordsCount: 24 - idx * 3,
    status: 'Active',
  })),
  {
    id: 'ama-boateng',
    initials: 'AB',
    avatarClass: 'avatar-adem',
    name: 'Ama Boateng',
    weightLbs: 148,
    chopOwned: 215,
    recordsCount: 15,
    status: 'Active',
  },
  {
    id: 'kofi-owusu',
    initials: 'KO',
    avatarClass: 'avatar-issac',
    name: 'Kofi Owusu',
    weightLbs: 132,
    chopOwned: 180,
    recordsCount: 12,
    status: 'On Leave',
  },
];

export default function Workers() {
  const [workers, setWorkers] = useState(INITIAL_WORKERS);
  const [searchQuery, setSearchQuery] = useState('');
  const [weightUnit, setWeightUnit] = useState('lbs');
  const [showForm, setShowForm] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [chopInput, setChopInput] = useState('');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredWorkers = workers.filter(
    (w) =>
      normalizedQuery === '' ||
      w.name.toLowerCase().includes(normalizedQuery)
  );

  const formatWeight = (lbs) => {
    if (weightUnit === 'g') {
      return `${Math.round(lbs * GRAMS_PER_POUND).toLocaleString()} g`;
    }
    return `${lbs.toLocaleString()} lbs`;
  };

  const handleAddWorker = (e) => {
    e.preventDefault();
    if (!nameInput.trim()) return;

    const parts = nameInput.trim().split(/\s+/);
    const initials = parts
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
    const numericWeight = parseFloat(weightInput) || 0;
    const weightLbs =
      weightUnit === 'g' ? numericWeight / GRAMS_PER_POUND : numericWeight;
    const numericChop = parseFloat(chopInput) || 0;

    const newWorker = {
      id: `${nameInput.trim().toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
      initials,
      avatarClass: 'avatar-adem',
      name: nameInput.trim(),
      weightLbs: Math.round(weightLbs * 100) / 100,
      chopOwned: numericChop,
      recordsCount: 1,
      status: 'Active',
    };

    setWorkers((prev) => [newWorker, ...prev]);
    setNameInput('');
    setWeightInput('');
    setChopInput('');
    setShowForm(false);
  };

  return (
    <main className="dashboard-content">
      <section className="panel records-page-panel" aria-label="Workers Directory">
        <div className="panel-header records-toolbar">
          <h2 className="panel-title">Workers ({filteredWorkers.length})</h2>

          <div className="records-controls">
            <div className="records-search-wrap">
              <SearchIcon />
              <input
                type="text"
                className="records-search-input"
                placeholder="Search workers..."
                aria-label="Search workers"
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
              {showForm ? 'Cancel' : '+ Add Worker'}
            </button>
          </div>
        </div>

        {showForm && (
          <form className="record-form" onSubmit={handleAddWorker}>
            <input
              type="text"
              placeholder="Worker's Name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              required
            />
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder={`Total Weight (${weightUnit})`}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
            />
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Chop Owned (GHS)"
              value={chopInput}
              onChange={(e) => setChopInput(e.target.value)}
            />
            <button type="submit" className="primary-pill-btn">
              Save Worker
            </button>
          </form>
        )}

        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th>Worker</th>
                <th>Total Weight ({weightUnit})</th>
                <th>Chop Owned</th>
                <th>Records</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredWorkers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty-state">
                    No matching workers found.
                  </td>
                </tr>
              ) : (
                filteredWorkers.map((worker) => (
                  <tr key={worker.id}>
                    <td>
                      <div className="customer-info">
                        <div className={`avatar ${worker.avatarClass}`} aria-hidden="true">
                          {worker.initials}
                        </div>
                        <span>{worker.name}</span>
                      </div>
                    </td>
                    <td>{formatWeight(worker.weightLbs)}</td>
                    <td>
                      <span className="status-pill status-pill--transit">
                        GHS {worker.chopOwned.toFixed(2)}
                      </span>
                    </td>
                    <td>{worker.recordsCount}</td>
                    <td>
                      <span
                        className={`status-pill ${
                          worker.status === 'Active'
                            ? 'category-pill--paid'
                            : 'category-pill--payout'
                        }`}
                      >
                        {worker.status}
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
