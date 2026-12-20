import { Fragment, useEffect, useState } from 'react';
import { FILTER_TABS } from '../data/dashboardData.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import { fetchGoldPricePerPound } from '../data/goldPrice.js';
import { ChevronDownIcon, SearchIcon } from '../components/Icons.jsx';

const GRAMS_PER_POUND = 453.592;
const DEFAULT_PRICE_PER_POUND = 1030;
const RECORDS_PER_PAGE = 10;

const CATEGORY_LABELS = {
  chops: 'Chops given out',
  payout: 'Buy Gold',
  'chops-paid': 'Chops paid back',
  other: 'Other',
};

const CATEGORY_CLASSES = {
  chops: 'category-pill--chops',
  payout: 'category-pill--payout',
  'chops-paid': 'category-pill--paid',
  other: 'category-pill--other',
};

const MODAL_THEME_CLASSES = {
  chops: 'modal-card--chops',
  payout: 'modal-card--payout',
  'chops-paid': 'modal-card--paid',
  other: 'modal-card--other',
};

const RECORD_TYPES = [
  { key: 'chops', label: 'Chops given out' },
  { key: 'chops-paid', label: 'Chops paid back' },
  { key: 'payout', label: 'Buy gold' },
  { key: 'other', label: 'Other' },
];

const parseGhsAmount = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return 0;
  const numeric = parseFloat(value.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(numeric) ? numeric : 0;
};

const getRecordDate = (record) => {
  const source = record.happenedAt || record.dateTime || record.time;
  const date = source ? new Date(source) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

const getDayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const getDayLabel = (key) => {
  const todayKey = getDayKey(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === todayKey) return `Today (${key})`;
  if (key === getDayKey(yesterday)) return `Yesterday (${key})`;
  return key;
};

export default function Records({ isAdmin }) {
  const { records, workers, settings, createRecord, deleteRecord } = useWorkspaceData();
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [weightUnit, setWeightUnit] = useState('g');
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [selectedType, setSelectedType] = useState(null);
  const [workerName, setWorkerName] = useState('');
  const [workerPickerMode, setWorkerPickerMode] = useState(null); // null | 'search' | 'browse'
  const [workerSearch, setWorkerSearch] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [purposeInput, setPurposeInput] = useState('');
  const [amountAllowedInput, setAmountAllowedInput] = useState('');
  const [payChop, setPayChop] = useState(false);
  const [chopDeductionInput, setChopDeductionInput] = useState('');
  const [pricePerGramInput, setPricePerGramInput] = useState(String(DEFAULT_PRICE_PER_POUND));
  const [livePriceStatus, setLivePriceStatus] = useState('idle'); // idle | loading | ready | error
  const [showTotal, setShowTotal] = useState(true);
  const [page, setPage] = useState(1);
  const [expandedDays, setExpandedDays] = useState(() => ({
    [getDayKey(new Date())]: true,
  }));
  const [formError, setFormError] = useState('');
  const [isSavingRecord, setIsSavingRecord] = useState(false);

  useEffect(() => {
    if (settings?.weightUnit) setWeightUnit(settings.weightUnit);
    if (settings?.pricePerPound !== undefined) {
      setPricePerGramInput(String(settings.pricePerPound));
    }
  }, [settings?.weightUnit, settings?.pricePerPound]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchesCategoryFilter = (record, filter) => {
    if (filter === 'all') return true;
    if (filter === 'chops-paid') {
      return record.category === 'chops-paid' || Number(record.chopPaidBack || 0) > 0;
    }
    return record.category === filter;
  };

  const filterTabs = FILTER_TABS.map((tab) => ({
    ...tab,
    count: tab.key === 'all'
      ? records.length
      : records.filter((record) => matchesCategoryFilter(record, tab.key)).length,
  }));
  const filteredRecords = records.filter((record) => {
    const matchesCategory = matchesCategoryFilter(record, activeFilter);
    const matchesQuery =
      normalizedQuery === '' ||
      record.id.toLowerCase().includes(normalizedQuery) ||
      record.worker.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
  });

  const sortedRecords = [...filteredRecords].sort((a, b) => {
    const aDate = getRecordDate(a);
    const bDate = getRecordDate(b);
    if (!aDate && !bDate) return 0;
    if (!aDate) return 1;
    if (!bDate) return -1;
    return bDate.getTime() - aDate.getTime();
  });
  const totalPages = Math.max(1, Math.ceil(sortedRecords.length / RECORDS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * RECORDS_PER_PAGE;
  const endIndex = Math.min(startIndex + RECORDS_PER_PAGE, sortedRecords.length);
  const pageRecords = sortedRecords.slice(startIndex, endIndex);

  useEffect(() => {
    setPage(1);
  }, [activeFilter, searchQuery]);

  useEffect(() => {
    setPage((prev) => Math.min(prev, totalPages));
  }, [totalPages]);

  const recordsByDay = pageRecords.reduce((groups, record) => {
    const date = getRecordDate(record);
    const key = date ? getDayKey(date) : 'unknown';
    if (!groups[key]) groups[key] = [];
    groups[key].push(record);
    return groups;
  }, {});
  const sortedDayKeys = Object.keys(recordsByDay).sort((a, b) => {
    if (a === 'unknown') return 1;
    if (b === 'unknown') return -1;
    return b.localeCompare(a);
  });
  const toggleDay = (key) =>
    setExpandedDays((prev) => ({ ...prev, [key]: !prev[key] }));
  const columnCount = (showTotal ? 8 : 7) + (isAdmin ? 1 : 0);

  const activeWorkerQuery =
    workerPickerMode === 'browse'
      ? workerSearch.trim().toLowerCase()
      : workerName.trim().toLowerCase();

  const matchingWorkers = workers
    .map((worker) => worker.name)
    .filter((name) => name.toLowerCase().includes(activeWorkerQuery));
  const workerNotFound =
    workerName.trim().length > 0 &&
    !matchingWorkers.some((name) => name.toLowerCase() === workerName.trim().toLowerCase());

  const formatWeight = (lbs) => {
    if (typeof lbs !== 'number' || !Number.isFinite(lbs)) return '-';
    if (weightUnit === 'g') {
      return `${Math.round(lbs * GRAMS_PER_POUND).toLocaleString()} g`;
    }
    return `${lbs.toLocaleString()} lbs`;
  };

  const formatMoney = (value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
    return `GHS ${value.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const handleSelectType = (typeKey) => {
    setSelectedType(typeKey);
    setTypeMenuOpen(false);
    setAmountInput('');
    setPurposeInput('');
  };

  const handleUseLivePrice = async () => {
    setLivePriceStatus('loading');
    try {
      const livePerPound = await fetchGoldPricePerPound();
      setPricePerGramInput((livePerPound / GRAMS_PER_POUND).toFixed(2));
      setLivePriceStatus('ready');
    } catch {
      setLivePriceStatus('error');
    }
  };

  const closeModal = () => {
    setSelectedType(null);
    setWorkerName('');
    setWorkerPickerMode(null);
    setWorkerSearch('');
    setWeightInput('');
    setAmountInput('');
    setPurposeInput('');
    setAmountAllowedInput('');
    setPayChop(false);
    setChopDeductionInput('');
    setPricePerGramInput(String(settings?.pricePerPound ?? DEFAULT_PRICE_PER_POUND));
    setLivePriceStatus('idle');
  };

  const handleWorkerInputChange = (value) => {
    setWorkerName(value);
    setWorkerPickerMode(value.trim() ? 'search' : null);
    setPayChop(false);
    setChopDeductionInput('');
  };

  const handleSelectWorker = (name) => {
    setWorkerName(name);
    setWorkerPickerMode(null);
    setWorkerSearch('');
    setPayChop(false);
    setChopDeductionInput('');
  };

  const trimmedWorkerName = workerName.trim();
  const selectedWorkerName = trimmedWorkerName || null;

  const chopOwedBefore = selectedWorkerName
    ? Math.max(
        0,
        records.reduce((total, record) => {
          if (record.worker.toLowerCase() !== selectedWorkerName.toLowerCase()) return total;
          const amount = parseGhsAmount(record.amountPaid ?? record.tips);
          if (record.category === 'chops') return total + amount;
          if (record.category === 'chops-paid') return total - amount;
          if (record.category === 'payout') return total - Number(record.chopPaidBack || 0);
          return total;
        }, 0)
      )
    : 0;
  const canPayChop = chopOwedBefore > 0;
  const effectivePayChop = payChop && canPayChop;

  const pricePerGram = parseFloat(pricePerGramInput) || 0;
  const numericWeight = parseFloat(weightInput) || 0;
  const weightInLbs =
    weightUnit === 'g' ? numericWeight / GRAMS_PER_POUND : numericWeight;
  const weightInGrams = weightUnit === 'g' ? numericWeight : numericWeight * GRAMS_PER_POUND;
  // Gold value = (weight in grams / 8) * (price of gold per gram)
  const goldValue = (weightInGrams / 8) * pricePerGram;
  const pricePerPound = pricePerGram * GRAMS_PER_POUND;
  const parsedChopDeduction = parseFloat(chopDeductionInput);
  const chopDeductionAmount =
    effectivePayChop && !Number.isNaN(parsedChopDeduction) && parsedChopDeduction > 0
      ? parsedChopDeduction
      : 0;
  const chopPaidBack = Math.min(goldValue, chopDeductionAmount, chopOwedBefore);
  const chopStillOwed = Math.max(0, chopOwedBefore - chopPaidBack);
  const parsedAmountAllowed = parseFloat(amountAllowedInput);
  const hasAmountAllowed =
    !Number.isNaN(parsedAmountAllowed) && parsedAmountAllowed > 0;
  const amountAllowedByWorker = hasAmountAllowed ? parsedAmountAllowed : 0;
  const amountToBePaid = Math.max(
    0,
    goldValue - chopPaidBack - amountAllowedByWorker
  );

  const handleAddRecord = async (e) => {
    e.preventDefault();
    if (!workerName.trim() || !selectedType) return;

    const numericWeightValue = parseFloat(weightInput) || 0;
    const weightLbs =
      weightUnit === 'g' ? numericWeightValue / GRAMS_PER_POUND : numericWeightValue;
    const numericAmount = parseFloat(amountInput) || 0;
    const numericAmountAllowed = parseFloat(amountAllowedInput) || 0;
    const trimmedPurpose = purposeInput.trim();
    if (selectedType === 'payout' && effectivePayChop && chopPaidBack <= 0) {
      setFormError('Enter the chop amount to pay back.');
      return;
    }
    const amounts = selectedType === 'payout'
      ? {
          amount_paid: Math.round(Math.max(0, amountToBePaid) * 100) / 100,
          ...(numericAmountAllowed > 0
            ? { amount_allowed: Math.round(numericAmountAllowed * 100) / 100 }
            : {}),
          ...(chopPaidBack > 0
            ? { chop_paid_back: Math.round(chopPaidBack * 100) / 100 }
            : {}),
        }
      : selectedType === 'other'
      ? {
          other_amount: Math.round(numericAmount * 100) / 100,
        }
      : {
          [selectedType === 'chops' ? 'chops_given' : 'chops_repaid']:
            Math.round(numericAmount * 100) / 100,
        };

    setFormError('');
    setIsSavingRecord(true);
    try {
      await createRecord({
        workerName: workerName.trim(),
        category: selectedType,
        ...(selectedType === 'payout'
          ? {
              weightLbs: Math.round(weightLbs * 10000) / 10000,
              pricePerPound,
            }
          : {}),
        ...(selectedType === 'other' ? { purpose: trimmedPurpose } : {}),
        amounts,
      });
      closeModal();
    } catch (error) {
      setFormError(`Could not save record: ${error.message}`);
    } finally {
      setIsSavingRecord(false);
    }
  };

  const handleDeleteRecord = async (record) => {
    if (!window.confirm(`Permanently delete record ${record.displayId || record.id}?`)) return;
    try {
      await deleteRecord(record.id);
    } catch (error) {
      setFormError(`Could not delete record: ${error.message}`);
    }
  };

  return (
    <main className="dashboard-content">
      <section className="panel records-page-panel" aria-label="Records Management">
        {formError && <p className="auth-notice" role="alert">{formError}</p>}
        <div className="panel-header records-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Record filters">
            {filterTabs.map((tab) => {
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

            <label className="hide-total-toggle">
              <input
                type="checkbox"
                checked={!showTotal}
                onChange={(e) => setShowTotal(!e.target.checked)}
              />
              <span>Hide total</span>
            </label>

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

        <hr className="records-table-divider" />

        <div className="orders-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th>Record ID</th>
                <th>Worker&apos;s Name</th>
                <th>Weight ({weightUnit})</th>
                <th>Category</th>
                <th>Amount paid (GHS)</th>
                <th>Tips (GHS)</th>
                {showTotal && <th>Total (GHS)</th>}
                <th>Date &amp; Time</th>
                {isAdmin && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {sortedDayKeys.length === 0 ? (
                <tr>
                  <td colSpan={columnCount} className="empty-state">
                    No matching records found.
                  </td>
                </tr>
              ) : (
                sortedDayKeys.map((dayKey) => {
                  const isExpanded = Boolean(expandedDays[dayKey]);
                  return (
                    <Fragment key={dayKey}>
                      <tr className="records-day-row">
                        <td colSpan={columnCount}>
                          <button
                            type="button"
                            className="records-day-toggle"
                            onClick={() => toggleDay(dayKey)}
                            aria-expanded={isExpanded}
                          >
                            <span className={isExpanded ? '' : 'is-collapsed'}>
                              <ChevronDownIcon />
                            </span>
                            <span>{getDayLabel(dayKey)}</span>
                            <span className="records-day-count">
                              {recordsByDay[dayKey].length} record
                              {recordsByDay[dayKey].length === 1 ? '' : 's'}
                            </span>
                          </button>
                        </td>
                      </tr>
                      {isExpanded && recordsByDay[dayKey].map((record) => {
                        const amountPaidValue = Number(record.amountPaid ?? 0);
                        const hasTips = record.tips !== null && record.tips !== undefined;
                        const tipsValue = hasTips ? Number(record.tips) : null;
                        const totalValue = amountPaidValue + (tipsValue ?? 0);
                        return (
                          <tr key={record.id}>
                            <td>{record.displayId || record.id}</td>
                            <td>{record.worker}</td>
                            <td>{formatWeight(record.weightLbs)}</td>
                            <td>
                              <div className="record-category-stack">
                                <span
                                  className={`status-pill ${
                                    CATEGORY_CLASSES[record.category] || 'status-pill--picked'
                                  }`}
                                  title={record.category === 'other' && record.purpose ? record.purpose : undefined}
                                >
                                  {CATEGORY_LABELS[record.category] || record.category}
                                  {record.category === 'other' && record.purpose ? `: ${record.purpose}` : ''}
                                </span>
                                {Number(record.chopPaidBack || 0) > 0 && record.category === 'payout' && (
                                  <span className="status-pill category-pill--paid">
                                    Chop paid back
                                  </span>
                                )}
                              </div>
                            </td>
                            <td>
                              <div>{formatMoney(amountPaidValue)}</div>
                              {Number(record.chopPaidBack || 0) > 0 && (
                                <div className="record-subtext">
                                  Chop paid: {formatMoney(Number(record.chopPaidBack || 0))}
                                </div>
                              )}
                            </td>
                            <td>
                              {tipsValue === null ? (
                                '-'
                              ) : (
                                <span className="status-pill status-pill--transit">
                                  {formatMoney(tipsValue)}
                                </span>
                              )}
                            </td>
                            {showTotal && <td>{formatMoney(totalValue)}</td>}
                            <td>{record.dateTime || record.time || '-'}</td>
                            {isAdmin && (
                              <td>
                                <button
                                  type="button"
                                  className="secondary-pill-btn"
                                  onClick={() => void handleDeleteRecord(record)}
                                >
                                  Delete
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {sortedRecords.length > 0 && (
          <div className="records-pagination">
            <span className="records-pagination-info">
              Showing {startIndex + 1}-{endIndex} of {sortedRecords.length}
            </span>
            <div className="records-pagination-actions">
              <button
                type="button"
                className="secondary-pill-btn"
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
              >
                Prev
              </button>
              <span className="records-pagination-page">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                className="secondary-pill-btn"
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        )}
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
                    Worker not in your saved workers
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
                        <div className="worker-picker-empty">No workers yet. Enter a name manually.</div>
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

              {selectedType === 'payout' && (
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
              )}

              {selectedType === 'chops' && (
                <div className="modal-field">
                  <span>Amount taken (GHS)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    required
                  />
                  <div className="quick-amounts" aria-label="Quick amount buttons">
                    {[10, 20, 30, 40, 50, 100].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="quick-amount-btn"
                        onClick={() =>
                          setAmountInput((prev) => String((parseFloat(prev) || 0) + amt))
                        }
                      >
                        +{amt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedType === 'chops-paid' && (
                <div className="modal-field">
                  <span>Amount paid (GHS)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    required
                  />
                  <div className="quick-amounts" aria-label="Quick amount buttons">
                    {[10, 20, 30, 40, 50, 100].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="quick-amount-btn"
                        onClick={() =>
                          setAmountInput((prev) => String((parseFloat(prev) || 0) + amt))
                        }
                      >
                        +{amt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedType === 'other' && (
                <>
                  <label className="modal-field">
                    <span>Purpose (eg: mercury (quantity) purchases)</span>
                    <input
                      type="text"
                      placeholder="Enter purpose"
                      value={purposeInput}
                      onChange={(e) => setPurposeInput(e.target.value)}
                      required
                    />
                  </label>

                  <div className="modal-field">
                    <span>Amount (GHS)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      required
                    />
                  </div>
                </>
              )}

              {selectedType === 'payout' && (
                <>
                  <label className="modal-field">
                    <span>Price per gram (GHS)</span>
                    <div className="price-field-row">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={pricePerGramInput}
                        onChange={(e) => {
                          setPricePerGramInput(e.target.value);
                          setLivePriceStatus('idle');
                        }}
                        required
                      />
                      <button
                        type="button"
                        className="secondary-pill-btn use-live-price-btn"
                        onClick={handleUseLivePrice}
                        disabled={livePriceStatus === 'loading'}
                      >
                        {livePriceStatus === 'loading' ? 'Fetching...' : 'Use live price'}
                      </button>
                    </div>
                    {livePriceStatus === 'ready' && (
                      <span className="field-hint field-hint--success">Live price applied.</span>
                    )}
                    {livePriceStatus === 'error' && (
                      <span className="field-hint field-hint--error">Could not fetch live price.</span>
                    )}
                  </label>

                  <label className="modal-field">
                    <span>Amount Allowed (GHS, optional)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={amountAllowedInput}
                      onChange={(e) => setAmountAllowedInput(e.target.value)}
                    />
                  </label>

                  <label className={`modal-checkbox-row ${!canPayChop ? 'is-disabled' : ''}`}>
                    <input
                      type="checkbox"
                      checked={effectivePayChop}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPayChop(checked);
                        setChopDeductionInput(
                          checked ? chopOwedBefore.toFixed(2) : ''
                        );
                      }}
                      disabled={!canPayChop}
                    />
                    <span>Pay chop</span>
                  </label>

                  {effectivePayChop && (
                    <div className="modal-field">
                      <div className="modal-field-top">
                        <span>Amount to deduct (GHS)</span>
                        <button
                          type="button"
                          className="select-worker-btn"
                          onClick={() => setChopDeductionInput(chopOwedBefore.toFixed(2))}
                        >
                          Pay all
                        </button>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={chopDeductionInput}
                        onChange={(e) => setChopDeductionInput(e.target.value)}
                        required
                      />
                    </div>
                  )}
                </>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-pill-btn"
                  onClick={closeModal}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-pill-btn" disabled={isSavingRecord}>
                  {isSavingRecord ? 'Saving...' : 'Save Record'}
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
                  <span>{formatWeight(weightInLbs)}</span>
                </div>
                <div className="summary-row">
                  <span>Price per gram:</span>
                  <span>GHS {pricePerGram.toFixed(2)}</span>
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
                {hasAmountAllowed && (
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
