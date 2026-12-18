import { useEffect, useState } from 'react';
import { getLatestRecordDate, hasRecentActivity } from '../data/recordStore.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import { SearchIcon } from '../components/Icons.jsx';

const GRAMS_PER_POUND = 453.592;
const INACTIVITY_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;
const STATUS_OPTIONS = ['Active', 'On Leave', 'Stopped Working', 'Not Active'];
export default function Workers() {
  const {
    workers,
    records,
    settings,
    user,
    createWorker,
    updateWorkerName,
    updateWorkerStatus,
    deleteWorker,
  } = useWorkspaceData();
  const [statusCheckTime, setStatusCheckTime] = useState(() => new Date());
  const [selectedWorker, setSelectedWorker] = useState(null);
  const [selectedName, setSelectedName] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [originalWorkerStatus, setOriginalWorkerStatus] = useState('');
  const [workerDetailsError, setWorkerDetailsError] = useState('');
  const [isSavingWorker, setIsSavingWorker] = useState(false);
  const [isDeletingWorker, setIsDeletingWorker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [weightUnit, setWeightUnit] = useState('g');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [chopInput, setChopInput] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvError, setCsvError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (settings?.weightUnit) setWeightUnit(settings.weightUnit);
  }, [settings?.weightUnit]);

  useEffect(() => {
    const now = statusCheckTime.getTime();
    const nextInactivityTime = workers.reduce((nextTime, worker) => {
      if (worker.statusOverridden) return nextTime;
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
  }, [records, statusCheckTime, workers]);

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
    if (worker.statusOverridden) return worker.status;
    const lastRecord = getLatestRecordDate(worker.name, records);
    const lastActivity = lastRecord || (worker.createdAt ? new Date(worker.createdAt) : null);
    if (!lastActivity) return worker.status || 'Active';
    return hasRecentActivity(lastActivity)
      ? 'Active'
      : 'Not Active';
  };

  const openWorkerDetails = (worker) => {
    const status = getWorkerStatus(worker);
    setSelectedWorker(worker);
    setSelectedName(worker.name);
    setSelectedStatus(status);
    setOriginalWorkerStatus(status);
    setWorkerDetailsError('');
  };

  const saveWorkerDetails = async (event) => {
    event.preventDefault();
    const name = selectedName.trim();
    if (!name) {
      setWorkerDetailsError('Worker name cannot be empty.');
      return;
    }

    setIsSavingWorker(true);
    setWorkerDetailsError('');
    try {
      if (name !== selectedWorker.name) {
        await updateWorkerName(selectedWorker.id, name);
      }
      if (selectedStatus !== originalWorkerStatus) {
        await updateWorkerStatus(selectedWorker.id, selectedStatus);
      }
      setSelectedWorker(null);
    } catch (error) {
      setWorkerDetailsError(`Could not update worker details: ${error.message}`);
    } finally {
      setIsSavingWorker(false);
    }
  };

  const handleDeleteWorker = async () => {
    if (!window.confirm(
      `Remove ${selectedWorker.name} from the workers directory? Existing records will remain in history.`
    )) return;

    setIsDeletingWorker(true);
    setWorkerDetailsError('');
    try {
      await deleteWorker(selectedWorker.id);
      setSelectedWorker(null);
    } catch (error) {
      setWorkerDetailsError(`Could not delete worker: ${error.message}`);
    } finally {
      setIsDeletingWorker(false);
    }
  };

  const handleAddWorker = async (e) => {
    e.preventDefault();
    if (!nameInput.trim()) return;

    setFormError('');
    const numericWeight = parseFloat(weightInput) || 0;
    const initialWeightLbs = weightUnit === 'g'
      ? numericWeight / GRAMS_PER_POUND
      : numericWeight;
    try {
      await createWorker({
        name: nameInput.trim(),
        initialWeightLbs: Math.round(initialWeightLbs * 10000) / 10000,
        initialChopBalance: Math.round((parseFloat(chopInput) || 0) * 100) / 100,
      });
      setNameInput('');
      setWeightInput('');
      setChopInput('');
      setShowAddModal(false);
    } catch (error) {
      setFormError(`Could not add worker: ${error.message}`);
    }
  };

  const handleCsvImport = (e) => {
    const fileInput = e.currentTarget;
    const file = fileInput.files?.[0];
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

      const imported = dataRows.filter((cols) => cols[0]);

      if (imported.length === 0) {
        setCsvError('No workers found. Expected columns: Name, Weight, Chop Owned.');
        return;
      }

      void (async () => {
        try {
          for (const cols of imported) {
            const numericWeight = parseFloat(cols[1]) || 0;
            const initialWeightLbs = weightUnit === 'g'
              ? numericWeight / GRAMS_PER_POUND
              : numericWeight;
            await createWorker({
              name: cols[0],
              initialWeightLbs: Math.round(initialWeightLbs * 10000) / 10000,
              initialChopBalance: Math.round((parseFloat(cols[2]) || 0) * 100) / 100,
            });
          }
          setCsvFileName('');
          setShowImportModal(false);
          fileInput.value = '';
        } catch (error) {
          setCsvError(`Could not import workers: ${error.message}`);
        }
      })();
    };
    reader.onerror = () => setCsvError('Could not read the CSV file.');
    reader.readAsText(file);
  };

  return (
    <main className="dashboard-content">
      <section className="panel records-page-panel" aria-label="Workers Directory">
        {formError && <p className="auth-notice" role="alert">{formError}</p>}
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
            aria-label={`Worker details for ${selectedWorker.name}`}
            onClick={() => setSelectedWorker(null)}
          >
            <div className="modal-card" onClick={(event) => event.stopPropagation()}>
              <div className="modal-header">
                <h3 className="modal-title">Worker Details</h3>
                <button
                  className="icon-circle-btn"
                  onClick={() => setSelectedWorker(null)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
              <form className="modal-form" onSubmit={saveWorkerDetails}>
                {workerDetailsError && (
                  <p className="auth-notice" role="alert">{workerDetailsError}</p>
                )}
                <label className="modal-field">
                  <span>Worker name</span>
                  <input
                    type="text"
                    value={selectedName}
                    onChange={(event) => setSelectedName(event.target.value)}
                    maxLength={120}
                    required
                  />
                </label>
                <label className="modal-field">
                  <span>Status</span>
                  <select
                    value={selectedStatus}
                    onChange={(event) => setSelectedStatus(event.target.value)}
                  >
                    {STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>{status}</option>
                    ))}
                  </select>
                </label>
                <div className="worker-detail-summary">
                  <span>Total weight: {formatWeight(selectedWorker.weightLbs)}</span>
                  <span>Chop balance: GHS {selectedWorker.chopOwned.toFixed(2)}</span>
                  <span>Records: {selectedWorker.recordsCount}</span>
                </div>
                <div className="modal-actions">
                  {user.role === 'admin' && (
                    <button
                      type="button"
                      className="danger-pill-btn"
                      onClick={() => void handleDeleteWorker()}
                      disabled={isDeletingWorker || isSavingWorker}
                    >
                      {isDeletingWorker ? 'Deleting...' : 'Delete worker'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    onClick={() => setSelectedWorker(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="primary-pill-btn"
                    disabled={isSavingWorker || isDeletingWorker}
                  >
                    {isSavingWorker ? 'Saving...' : 'Save details'}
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
                      onClick={() => openWorkerDetails(worker)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openWorkerDetails(worker);
                        }
                      }}
                      tabIndex={0}
                      aria-label={`View and edit details for ${worker.name}`}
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
