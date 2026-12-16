import { useState } from 'react';
import { FILTER_TABS, ORDERS } from '../data/dashboardData.js';
import { ChevronDownIcon, SearchIcon } from '../components/Icons.jsx';

const GRAMS_PER_POUND = 453.592;

const CATEGORY_LABELS = {
  chops: 'Chops',
  payout: 'Buy Gold',
  'chops-paid': 'Chops paid',
};

const CATEGORY_CLASSES = {
  chops: 'category-pill--chops',
  payout: 'category-pill--payout',
  'chops-paid': 'category-pill--paid',
};

const MODAL_THEME_CLASSES = {
  chops: 'modal-card--chops',
  payout: 'modal-card--payout',
  'chops-paid': 'modal-card--paid',
};

const RECORD_TYPES = [
  { key: 'chops', label: 'Chops' },
  { key: 'payout', label: 'Buy Gold' },
  { key: 'chops-paid', label: 'Chops paid' },
];

const WORKER_DIRECTORY = [
  'Issac Bowman',
  'Adem Barnes',
  'Kwame Mensah',
  'Ama Boateng',
  'Kofi Owusu',
  'Abena Adjei',
  'Yaw Appiah',
  'Efua Darko',
  'Kojo Baffour',
  'Akosua Frimpong',
  'Nana Asante',
  'Esi Tetteh',
  'Fiifi Quansah',
  'Maame Serwaa',
];

const INITIAL_RECORDS = ORDERS.map((item, idx) => ({
  ...item,
  weightLbs: 18 + idx * 7,
}));

export default function Records() {
  const [records, setRecords] = useState(INITIAL_RECORDS);
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [weightUnit, setWeightUnit] = useState('lbs');
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [selectedType, setSelectedType] = useState(null);
  const [workerName, setWorkerName] = useState('');
  const [workerPickerMode, setWorkerPickerMode] = useState(null); // null | 'search' | 'browse'
  const [workerSearch, setWorkerSearch] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [tipsInput, setTipsInput] = useState('');
  const [amountTakenInput, setAmountTakenInput] = useState('');

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredRecords = records.filter((record) => {
    const matchesCategory = activeFilter === 'all' || record.category === activeFilter;
    const matchesQuery =
      normalizedQuery === '' ||
      record.id.toLowerCase().includes(normalizedQuery) ||
      record.worker.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

  const activeWorkerQuery =
    workerPickerMode === 'browse'
      ? workerSearch.trim().toLowerCase()
      : workerName.trim().toLowerCase();

  const matchingWorkers = WORKER_DIRECTORY.filter((name) =>
    name.toLowerCase().includes(activeWorkerQuery)
  );

  const workerNotFound =
    workerName.trim().length > 0 &&
    !WORKER_DIRECTORY.some((name) =>
      name.toLowerCase().includes(workerName.trim().toLowerCase())
    );

  const formatWeight = (lbs) => {
    if (weightUnit === 'g') {
      return `${Math.round(lbs * GRAMS_PER_POUND).toLocaleString()} g`;
    }
    return `${lbs.toLocaleString()} lbs`;
  };

  const handleSelectType = (typeKey) => {
    setSelectedType(typeKey);
    setTypeMenuOpen(false);
  };

  const closeModal = () => {
    setSelectedType(null);
    setWorkerName('');
    setWorkerPickerMode(null);
    setWorkerSearch('');
    setWeightInput('');
    setTipsInput('');
    setAmountTakenInput('');
  };

  const handleWorkerInputChange = (value) => {
    setWorkerName(value);
    setWorkerPickerMode(value.trim() ? 'search' : null);
  };

  const handleSelectWorker = (name) => {
    setWorkerName(name);
    setWorkerPickerMode(null);
    setWorkerSearch('');
  };

  const handleAddRecord = (e) => {
    e.preventDefault();
    if (!workerName.trim() || !selectedType) return;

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
      category: selectedType,
    };

    setRecords((prev) => [newRecord, ...prev]);
    closeModal();
  };

  const PRICE_PER_POUND = 1030;
  const numericWeight = parseFloat(weightInput) || 0;
  const weightInLbs =
    weightUnit === 'g' ? numericWeight / GRAMS_PER_POUND : numericWeight;
  const goldValue = weightInLbs * PRICE_PER_POUND;
  const chopOwedBefore = workerName.trim() ? 420 : 0;
  const chopPaidBack = Math.min(goldValue, chopOwedBefore);
  const chopStillOwed = Math.max(0, chopOwedBefore - chopPaidBack);
  const amountToBePaid = Math.max(0, goldValue - chopPaidBack);
  const parsedAmountTaken = parseFloat(amountTakenInput);
  const hasPartialTake =
    !Number.isNaN(parsedAmountTaken) &&
    parsedAmountTaken >= 0 &&
    parsedAmountTaken < amountToBePaid &&
    amountToBePaid > 0;
  const amountAllowedByWorker = hasPartialTake
    ? amountToBePaid - parsedAmountTaken
    : 0;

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

              const PRICE_PER_POUND = 1030;
  const numericWeight = parseFloat(weightInput) || 0;
  const weightInLbs =
    weightUnit === 'g' ? numericWeight / GRAMS_PER_POUND : numericWeight;
  const goldValue = weightInLbs * PRICE_PER_POUND;
  const chopOwedBefore = workerName.trim() ? 420 : 0;
  const chopPaidBack = Math.min(goldValue, chopOwedBefore);
  const chopStillOwed = Math.max(0, chopOwedBefore - chopPaidBack);
  const amountToBePaid = Math.max(0, goldValue - chopPaidBack);
  const parsedAmountTaken = parseFloat(amountTakenInput);
  const hasPartialTake =
    !Number.isNaN(parsedAmountTaken) &&
    parsedAmountTaken >= 0 &&
    parsedAmountTaken < amountToBePaid &&
    amountToBePaid > 0;
  const amountAllowedByWorker = hasPartialTake
    ? amountToBePaid - parsedAmountTaken
    : 0;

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

            <div className="new-record-dropdown">
              <button
                className="primary-pill-btn new-record-btn"
                onClick={() => setTypeMenuOpen((prev) => !prev)}
                aria-expanded={typeMenuOpen}
                aria-haspopup="menu"
              >
                <span>+ New Record</span>
                <ChevronDownIcon />
              </button>

              {typeMenuOpen && (
                <div className="type-dropdown-menu" role="menu">
                  {RECORD_TYPES.map((type) => (
                    <button
                      key={type.key}
                      className="type-dropdown-item"
                      role="menuitem"
                      onClick={() => handleSelectType(type.key)}
                    >
                      <span
                        className={`status-pill ${CATEGORY_CLASSES[type.key]}`}
                      >
                        {type.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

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

      {selectedType && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`New ${CATEGORY_LABELS[selectedType]} Record`}
          onClick={closeModal}
        >
          <div
            className={`modal-card ${MODAL_THEME_CLASSES[selectedType] || ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title-group">
                <h3 className="modal-title">New Record</h3>
                <span className={`status-pill ${CATEGORY_CLASSES[selectedType]}`}>
                  {CATEGORY_LABELS[selectedType]}
                </span>
              </div>
              <button
                className="icon-circle-btn"
                onClick={closeModal}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <form className="modal-form" onSubmit={handleAddRecord}>
              <div className="modal-field modal-field--worker">
                <div className="modal-field-top">
                  <span>Worker&apos;s Name</span>
                  <button
                    type="button"
                    className="select-worker-btn"
                    onClick={() =>
                      setWorkerPickerMode((prev) =>
                        prev === 'browse' ? null : 'browse'
                      )
                    }
                  >
                    Select worker
                  </button>
                </div>

                <div className="worker-input-wrap">
                  <SearchIcon />
                  <input
                    type="text"
                    placeholder="Type or select worker's name"
                    value={workerName}
                    onChange={(e) => handleWorkerInputChange(e.target.value)}
                    required
                    autoFocus
                  />
                </div>

                {workerNotFound && (
                  <span className="worker-not-found-hint">
                    Worker not found in directory
                  </span>
                )}

                {workerPickerMode && (
                  <div className="worker-picker-popover" role="listbox">
                    {workerPickerMode === 'browse' && (
                      <div className="worker-picker-header">
                        <span className="worker-picker-title">Select Worker</span>
                        <div className="worker-picker-search">
                          <SearchIcon />
                          <input
                            type="text"
                            placeholder="Search worker..."
                            value={workerSearch}
                            onChange={(e) => setWorkerSearch(e.target.value)}
                            autoFocus
                          />
                        </div>
                      </div>
                    )}

                    <div className="worker-picker-list">
                      {matchingWorkers.length === 0 ? (
                        <div className="worker-picker-empty">No matching workers</div>
                      ) : (
                        matchingWorkers.map((name) => {
                          const initials = name
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((p) => p[0])
                            .join('');
                          return (
                            <button
                              type="button"
                              key={name}
                              className="worker-picker-item"
                              onClick={() => handleSelectWorker(name)}
                            >
                              <span className="worker-picker-avatar">{initials}</span>
                              <span>{name}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <label className="modal-field">
                <span>Weight ({weightUnit})</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={`Enter weight in ${weightUnit}`}
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  required
                />
              </label>

              <label className="modal-field">
                <span>Tips (GHS)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={tipsInput}
                  onChange={(e) => setTipsInput(e.target.value)}
                  required
                />
              </label>

              {selectedType === 'payout' && (
                <label className="modal-field">
                  <span>Amount Taken by Worker (GHS, optional)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder={amountToBePaid.toFixed(2)}
                    value={amountTakenInput}
                    onChange={(e) => setAmountTakenInput(e.target.value)}
                  />
                </label>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-pill-btn"
                  onClick={closeModal}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-pill-btn">
                  Save Record
                </button>
              </div>
            </form>
          </div>

          {selectedType === 'payout' && (
            <aside className="buy-gold-summary" aria-label="Buy Gold Summary">
              <h4 className="summary-title">Summary</h4>
              <div className="summary-rows">
                <div className="summary-row">
                  <span>Weight:</span>
                  <span>{weightInLbs.toFixed(2)} lbs</span>
                </div>
                <div className="summary-row">
                  <span>Price per pound:</span>
                  <span>GHS {PRICE_PER_POUND.toFixed(2)}</span>
                </div>
                <div className="summary-row">
                  <span>Gold value:</span>
                  <span>GHS {goldValue.toFixed(2)}</span>
                </div>
                <div className="summary-row">
                  <span>Chop owed before:</span>
                  <span>GHS {chopOwedBefore.toFixed(2)}</span>
                </div>
                <div className="summary-row">
                  <span>Chop paid back:</span>
                  <span>GHS {chopPaidBack.toFixed(2)}</span>
                </div>
                <div className="summary-row">
                  <span>Chop still owed:</span>
                  <span>GHS {chopStillOwed.toFixed(2)}</span>
                </div>
              </div>

              <div className="summary-divider" />

              <div className="summary-rows">
                <div className="summary-row summary-row--highlight">
                  <span>Amount to be paid:</span>
                  <span>GHS {amountToBePaid.toFixed(2)}</span>
                </div>
                {hasPartialTake && (
                  <div className="summary-row summary-row--allowed">
                    <span>Amount allowed by worker:</span>
                    <span>GHS {amountAllowedByWorker.toFixed(2)}</span>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </main>
  );
}
