import { useEffect, useState } from 'react';
import { TOP_WORKERS } from '../data/dashboardData.js';
import { getLatestRecordDate, hasRecentActivity, loadRecords } from '../data/recordStore.js';
import { SearchIcon } from '../components/Icons.jsx';

const GRAMS_PER_POUND = 453.592;
const INACTIVITY_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;
const STATUS_OPTIONS = ['Active', 'On Leave', 'Stopped Working', 'Not Active'];
const STATUS_STORAGE_KEY = 'goldledger-worker-statuses';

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

const loadWorkerStatuses = () => {
  const savedStatuses = localStorage.getItem(STATUS_STORAGE_KEY);
  if (savedStatuses === null) return {};

  const statuses = JSON.parse(savedStatuses);
  if (!statuses || Array.isArray(statuses) || typeof statuses !== 'object') {
    throw new Error('Saved worker statuses must be an object.');
  }
  if (Object.values(statuses).some((status) => !STATUS_OPTIONS.includes(status))) {
    throw new Error('Saved worker statuses contain an unsupported status.');
  }
  return statuses;
};

export default function Workers() {
  const [workers, setWorkers] = useState(INITIAL_WORKERS);
  const [records] = useState(loadRecords);
  const [workerStatuses, setWorkerStatuses] = useState(loadWorkerStatuses);
  const [statusCheckTime, setStatusCheckTime] = useState(() => new Date());
  const [selectedWorker, setSelectedWorker] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [weightUnit, setWeightUnit] = useState('lbs');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [chopInput, setChopInput] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvError, setCsvError] = useState('');

  useEffect(() => {
    const now = statusCheckTime.getTime();
    const nextInactivityTime = workers.reduce((nextTime, worker) => {
      if (workerStatuses[worker.id]) return nextTime;
      const lastRecord = getLatestRecordDate(worker.name, records);
      const lastActivity = lastRecord || (worker.createdAt ? new Date(worker.createdAt) : null);
      if (!lastActivity) return nextTime;

      const inactivityTime = lastActivity.getTime() + INACTIVITY_PERIOD_MS;
      if (inactivityTime <= now) return nextTime;
      return nextTime === null ? inactivityTime : Math.min(nextTime, inactivityTime);
    }, null);

    if (nextInactivityTime === null) return undefined;
    const timeout = window.setTimeout(
      () => setStatusCheckTime(new Date()),
      Math.min(nextInactivityTime - now, 2147483647)
    );
    return () => window.clearTimeout(timeout);
  }, [records, statusCheckTime, workerStatuses, workers]);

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

  const getWorkerStatus = (worker) => {
    const manualStatus = workerStatuses[worker.id];
    if (manualStatus) return manualStatus;
    const lastRecord = getLatestRecordDate(worker.name, records);
    const lastActivity = lastRecord || (worker.createdAt ? new Date(worker.createdAt) : null);
    if (!lastActivity) return worker.status || 'Active';
    return hasRecentActivity(lastActivity)
      ? 'Active'
      : 'Not Active';
  };

  const openStatusEditor = (worker) => {
    setSelectedWorker(worker);
    setSelectedStatus(getWorkerStatus(worker));
  };

  const saveWorkerStatus = (event) => {
    event.preventDefault();
    const nextStatuses = { ...workerStatuses, [selectedWorker.id]: selectedStatus };
    localStorage.setItem(STATUS_STORAGE_KEY, JSON.stringify(nextStatuses));
    setWorkerStatuses(nextStatuses);
    setSelectedWorker(null);
  };

  const createWorker = (name, weightValue, chopValue) => {
    const trimmedName = name.trim();
    const parts = trimmedName.split(/\s+/);
    const initials = parts
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join('');
    const numericWeight = parseFloat(weightValue) || 0;
    const weightLbs =
      weightUnit === 'g' ? numericWeight / GRAMS_PER_POUND : numericWeight;
    const numericChop = parseFloat(chopValue) || 0;

    return {
      id: `${trimmedName.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`,
      initials,
      avatarClass: 'avatar-adem',
      name: trimmedName,
      weightLbs: Math.round(weightLbs * 100) / 100,
      chopOwned: numericChop,
      recordsCount: 1,
      createdAt: new Date().toISOString(),
      status: 'Active',
    };
  };

  const handleAddWorker = (e) => {
    e.preventDefault();
    if (!nameInput.trim()) return;

    setWorkers((prev) => [createWorker(nameInput, weightInput, chopInput), ...prev]);
    setNameInput('');
    setWeightInput('');
    setChopInput('');
    setShowAddModal(false);
  };

  const handleCsvImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFileName(file.name);
    setCsvError('');

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = String(event.target?.result || '').trim();
      if (!text) {
        setCsvError('The CSV file is empty.');
        return;
      }

      const rows = text.split(/\r?\n/).map((line) => line.split(',').map((cell) => cell.trim()));
      const dataRows = rows[0].some((cell) => /name/i.test(cell)) ? rows.slice(1) : rows;

      const imported = dataRows
        .filter((cols) => cols[0])
        .map((cols) => createWorker(cols[0], cols[1], cols[2]));

      if (imported.length === 0) {
        setCsvError('No workers found. Expected columns: Name, Weight, Chop Owned.');
        return;
      }

      setWorkers((prev) => [...imported, ...prev]);
      setCsvFileName('');
      setShowImportModal(false);
      e.target.value = '';
    };
    reader.onerror = () => setCsvError('Could not read the CSV file.');
    reader.readAsText(file);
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
              className="secondary-pill-btn"
              onClick={() => setShowImportModal(true)}
            >
              Import CSV
            </button>

            <button
              className="primary-pill-btn"
              onClick={() => setShowAddModal(true)}
            >
              + Add Worker
            </button>
          </div>
        </div>

        {showAddModal && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Add Worker"
            onClick={() => setShowAddModal(false)}
          >
            <div
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h3 className="modal-title">Add Worker</h3>
                <button
                  className="icon-circle-btn"
                  onClick={() => setShowAddModal(false)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <form className="modal-form" onSubmit={handleAddWorker}>
                <label className="modal-field">
                  <span>Worker&apos;s Name</span>
                  <input
                    type="text"
                    placeholder="Enter name"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    required
                    autoFocus
                  />
                </label>

                <label className="modal-field">
                  <span>Total Weight ({weightUnit})</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                  />
                </label>

                <label className="modal-field">
                  <span>Chop Owned (GHS)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={chopInput}
                    onChange={(e) => setChopInput(e.target.value)}
                  />
                </label>

                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    onClick={() => setShowAddModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-pill-btn">
                    Save Worker
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showImportModal && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Import Workers CSV"
            onClick={() => setShowImportModal(false)}
          >
            <div
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <h3 className="modal-title">Import Workers (CSV)</h3>
                <button
                  className="icon-circle-btn"
                  onClick={() => setShowImportModal(false)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <div className="modal-form">
                <p className="csv-hint">
                  CSV format: Name, Total Weight, Chop Owned. The first row can be a header.
                </p>

                <label className="modal-field">
                  <span>CSV file</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvImport}
                  />
                </label>

                {csvFileName && (
                  <span className="field-hint">{csvFileName}</span>
                )}
                {csvError && (
                  <span className="field-hint field-hint--error">{csvError}</span>
                )}

                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    onClick={() => setShowImportModal(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {selectedWorker && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`Edit ${selectedWorker.name} status`}
            onClick={() => setSelectedWorker(null)}
          >
            <div className="modal-card" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <h3 className="modal-title">Worker Status</h3>
                <button
                  className="icon-circle-btn"
                  onClick={() => setSelectedWorker(null)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
              <form className="modal-form" onSubmit={saveWorkerStatus}>
                <label className="modal-field">
                  <span>{selectedWorker.name}</span>
                  <select
                    value={selectedStatus}
                    onChange={(event) => setSelectedStatus(event.target.value)}
                  >
                    {STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </label>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    onClick={() => setSelectedWorker(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-pill-btn">
                    Save Status
                  </button>
                </div>
              </form>
            </div>
          </div>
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
                filteredWorkers.map((worker) => {
                  const status = getWorkerStatus(worker);
                  return (
                    <tr
                      key={worker.id}
                      className="worker-row"
                      onClick={() => openStatusEditor(worker)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openStatusEditor(worker);
                        }
                      }}
                      tabIndex={0}
                      aria-label={`Edit status for ${worker.name}`}
                    >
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
                          className={`status-pill worker-status--${status
                            .toLowerCase()
                            .replace(/\s+/g, '-')}`}
                        >
                          {status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
