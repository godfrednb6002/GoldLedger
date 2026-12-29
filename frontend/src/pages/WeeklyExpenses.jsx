import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { apiRequest } from '../data/api.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import {
  addDaysToDateKey,
  applyPendingClear,
  applyRowFieldChange,
  buildFallbackEntriesForRange,
  buildSourceRowsFromApi,
  clearRefineryInputsForDates,
  computeLedger,
  computeWeightFromRecords,
  createEmptyRefineryRow,
  findLastRefineryVisitBefore,
  formatCycleRange,
  formatDateKeyShort,
  formatEditableValue,
  formatLedgerNumber,
  formatWeekRange,
  getCycleDateKeys,
  getCycleRefineryRows,
  getDayLabelForDateKey,
  getPreviousWeekKeys,
  getRefineryForDate,
  getWeekKeyForDate,
  loadLedgerState,
  localDateKey,
  parseDateKey,
  parseLedgerNumber,
  sanitizeNumericInput,
  saveLedgerState,
  scheduleAutoClear,
  updateRefineryDay,
} from '../data/weeklyLedger.js';
import {
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  RedoIcon,
  UndoIcon,
} from '../components/Icons.jsx';

const HISTORY_LIMIT = 50;
const COALESCE_WINDOW_MS = 700;

const createInitialHistory = () => ({
  past: [],
  present: loadLedgerState(),
  future: [],
  lastKey: null,
  lastTime: 0,
});

function ledgerHistoryReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const nextPresent = action.updater(state.present);
      if (nextPresent === state.present) return state;
      const shouldCoalesce =
        Boolean(action.coalesceKey) &&
        state.lastKey === action.coalesceKey &&
        action.now - state.lastTime < COALESCE_WINDOW_MS;
      return {
        past: shouldCoalesce
          ? state.past
          : [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: nextPresent,
        future: [],
        lastKey: action.coalesceKey ?? null,
        lastTime: action.now,
      };
    }
    case 'undo': {
      if (!state.past.length) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future].slice(0, HISTORY_LIMIT),
        lastKey: null,
        lastTime: 0,
      };
    }
    case 'redo': {
      if (!state.future.length) return state;
      const [next, ...remaining] = state.future;
      return {
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: next,
        future: remaining,
        lastKey: null,
        lastTime: 0,
      };
    }
    default:
      return state;
  }
}

/**
 * Numeric input that shows the raw value while focused (so typing and
 * backspacing stay natural) and a thousand-separated value at rest.
 */
function NumberField({
  value,
  onChange,
  className = '',
  ariaLabel,
  disabled = false,
  placeholder = '—',
  title,
}) {
  const [focused, setFocused] = useState(false);
  const displayValue = focused ? String(value ?? '') : formatEditableValue(value);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={`weekly-input ${className}`.trim()}
      value={displayValue}
      aria-label={ariaLabel}
      placeholder={placeholder}
      disabled={disabled}
      title={title}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        const parsed = parseLedgerNumber(value);
        onChange(parsed === null ? '' : String(parsed));
      }}
      onChange={(event) => onChange(sanitizeNumericInput(event.target.value))}
    />
  );
}

const calculatedCellClass = (value, extra = '') =>
  `weekly-calculated-cell ${extra} ${value !== null && value < 0 ? 'weekly-negative' : ''}`
    .replace(/\s+/g, ' ')
    .trim();

const hiddenAmount = () => <span className="weekly-hidden-value">••••••</span>;

const formatFetched = (value, maximumFractionDigits = 2, hidden = false) => {
  if (value === null) {
    return <span className="weekly-empty-value">—</span>;
  }
  return hidden ? hiddenAmount() : formatLedgerNumber(value, maximumFractionDigits);
};

const formatOrDash = (value, maximumFractionDigits = 2, hidden = false) => {
  if (value === null) return '—';
  return hidden ? hiddenAmount() : formatLedgerNumber(value, maximumFractionDigits);
};

export default function WeeklyExpenses() {
  const { records, settings, hiddenValues, toggleHiddenValue } = useWorkspaceData();
  const [history, dispatchHistory] = useReducer(
    ledgerHistoryReducer,
    undefined,
    createInitialHistory
  );
  const ledger = history.present;
  const [todayKey, setTodayKey] = useState(() => localDateKey(new Date()));
  const [dbData, setDbData] = useState({
    rangeStart: null,
    dayCount: 0,
    openingChopOwed: 0,
    pricePerGram: null,
    entries: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [clearPrompt, setClearPrompt] = useState(null);
  const [selectedWeekKey, setSelectedWeekKey] = useState(null);
  const [isPreviousWeeksOpen, setIsPreviousWeeksOpen] = useState(false);
  const previousWeeksMenuRef = useRef(null);
  const loadedRangeRef = useRef(null);
  const weightFetchRef = useRef(new Set());

  const cycleStart = ledger.cycleStart;
  const cycleDateKeys = useMemo(
    () => getCycleDateKeys(cycleStart, todayKey),
    [cycleStart, todayKey]
  );
  const currentWeekKey = useMemo(
    () => getWeekKeyForDate(parseDateKey(todayKey)),
    [todayKey]
  );
  const isCurrentTableView = selectedWeekKey === null;
  const viewStartKey = selectedWeekKey ?? cycleStart;
  const viewDateKeys = useMemo(
    () =>
      selectedWeekKey
        ? Array.from({ length: 7 }, (_, index) =>
            addDaysToDateKey(selectedWeekKey, index)
          )
        : cycleDateKeys,
    [selectedWeekKey, cycleDateKeys]
  );
  const viewRangeLabel = useMemo(
    () =>
      selectedWeekKey
        ? formatWeekRange(selectedWeekKey)
        : formatCycleRange(
            cycleStart,
            cycleDateKeys[cycleDateKeys.length - 1] ?? cycleStart
          ),
    [selectedWeekKey, cycleStart, cycleDateKeys]
  );
  const previousWeekKeys = useMemo(
    () => getPreviousWeekKeys(currentWeekKey),
    [currentWeekKey]
  );
  const fallbackPricePerGram = parseLedgerNumber(settings?.pricePerPound) ?? 0;
  const capitalHidden = Boolean(hiddenValues?.capital);
  const expensesHidden = Boolean(hiddenValues?.weeklyExpenses);

  // Persist editable local fields (capital + refinery inputs per day).
  useEffect(() => {
    saveLedgerState(ledger);
  }, [ledger]);

  // Close the previous-weeks menu when clicking outside or pressing Escape.
  useEffect(() => {
    if (!isPreviousWeeksOpen) return undefined;
    const handlePointerDown = (event) => {
      if (
        previousWeeksMenuRef.current &&
        !previousWeeksMenuRef.current.contains(event.target)
      ) {
        setIsPreviousWeeksOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsPreviousWeeksOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPreviousWeeksOpen]);

  // Keep the row highlight / date labels aligned with the current local day.
  useEffect(() => {
    const syncToday = () => {
      const nextKey = localDateKey(new Date());
      setTodayKey((previous) => (previous === nextKey ? previous : nextKey));
    };
    const interval = window.setInterval(syncToday, 30000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  // Fetch the visible range's database totals. Re-run whenever records/settings
  // change, a new day extends the cycle, or a previous week is selected; Sunday
  // rollover never clears the active table.
  useEffect(() => {
    let active = true;
    const requestKey = `${viewStartKey}:${viewDateKeys.length}`;
    const isNewRange = loadedRangeRef.current !== requestKey;
    if (isNewRange) setIsLoading(true);
    setIsFetching(true);

    const loadCycleData = async () => {
      try {
        const result = await apiRequest(
          `/api/weekly-expenses/${viewStartKey}?days=${viewDateKeys.length}`
        );
        if (!active) return;
        setDbData({
          rangeStart: viewStartKey,
          dayCount: viewDateKeys.length,
          openingChopOwed: parseLedgerNumber(result?.openingChopOwed) ?? 0,
          pricePerGram: parseLedgerNumber(result?.pricePerGram) ?? fallbackPricePerGram,
          entries: Array.isArray(result?.entries) ? result.entries : [],
        });
        loadedRangeRef.current = requestKey;
        setError('');
      } catch (loadError) {
        if (!active) return;
        // Keep the ledger useful offline by deriving the same daily totals from
        // the cached workspace records.
        const fallback = buildFallbackEntriesForRange(
          records,
          viewStartKey,
          viewDateKeys.length,
          fallbackPricePerGram
        );
        setDbData({
          rangeStart: viewStartKey,
          dayCount: viewDateKeys.length,
          ...fallback,
        });
        loadedRangeRef.current = requestKey;
        setError(`Showing cached workspace data. Live database sync is unavailable (${loadError.message}).`);
      } finally {
        if (active) {
          setIsLoading(false);
          setIsFetching(false);
        }
      }
    };

    void loadCycleData();
    return () => {
      active = false;
    };
  }, [
    viewStartKey,
    viewDateKeys.length,
    reloadToken,
    records,
    settings,
    fallbackPricePerGram,
  ]);

  const refineryRows = useMemo(
    () => getCycleRefineryRows(ledger, viewDateKeys),
    [ledger, viewDateKeys]
  );

  const activeDbData = useMemo(
    () =>
      dbData.rangeStart === viewStartKey && dbData.dayCount === viewDateKeys.length
        ? dbData
        : {
            rangeStart: viewStartKey,
            dayCount: viewDateKeys.length,
            openingChopOwed: 0,
            pricePerGram: fallbackPricePerGram,
            entries: [],
          },
    [dbData, viewStartKey, viewDateKeys.length, fallbackPricePerGram]
  );

  const sourceRows = useMemo(
    () => buildSourceRowsFromApi(activeDbData, refineryRows, fallbackPricePerGram),
    [activeDbData, refineryRows, fallbackPricePerGram]
  );

  const computed = useMemo(
    () =>
      computeLedger(ledger.capital, sourceRows, {
        openingChopOwed: activeDbData.openingChopOwed,
        dayLabels: viewDateKeys.map(getDayLabelForDateKey),
      }),
    [ledger.capital, sourceRows, activeDbData.openingChopOwed, viewDateKeys]
  );

  const editLedger = (updater, coalesceKey = null) => {
    dispatchHistory({
      type: 'edit',
      updater,
      coalesceKey,
      now: Date.now(),
    });
  };

  // Apply a confirmed automatic clear on the day after the refinery visit.
  useEffect(() => {
    if (!ledger.pendingClear) return;
    if (todayKey < ledger.pendingClear.executeOn) return;
    editLedger((previous) => applyPendingClear(previous));
  }, [todayKey, ledger.pendingClear]);

  const updateCapital = (value) => {
    editLedger(
      (previous) =>
        String(previous.capital ?? '') === String(value ?? '')
          ? previous
          : { ...previous, capital: value },
      'capital'
    );
  };

  const applyFetchedWeight = (dateKey, weightValue) => {
    const roundedWeight = Math.round(Number(weightValue) * 10000) / 10000;
    const formattedWeight = Number.isFinite(roundedWeight) ? String(roundedWeight) : '0';
    editLedger((previous) => {
      const currentRow = getRefineryForDate(previous, dateKey);
      if (currentRow.refineryVisit !== 'YES') return previous;
      if (currentRow.weightTaken === formattedWeight) return previous;
      return updateRefineryDay(previous, dateKey, {
        ...currentRow,
        weightTaken: formattedWeight,
      });
    });
  };

  const fetchRefineryWeight = async (dateKey, stateSnapshot) => {
    const lastVisitDate = findLastRefineryVisitBefore(stateSnapshot, dateKey);
    try {
      const params = new URLSearchParams();
      params.set('through', dateKey);
      if (lastVisitDate) params.set('after', lastVisitDate);
      const result = await apiRequest(
        `/api/weekly-expenses/refinery-weight?${params.toString()}`
      );
      applyFetchedWeight(dateKey, parseLedgerNumber(result?.weightGrams) ?? 0);
    } catch {
      const fallbackWeight = computeWeightFromRecords(
        records,
        lastVisitDate,
        dateKey
      );
      applyFetchedWeight(dateKey, fallbackWeight);
    }
  };

  // Populate any existing YES rows that still need their weight fetched.
  useEffect(() => {
    for (const dateKey of cycleDateKeys) {
      const row = getRefineryForDate(ledger, dateKey);
      if (row.refineryVisit !== 'YES' || row.weightTaken !== '') continue;
      const lastVisitDate = findLastRefineryVisitBefore(ledger, dateKey);
      const fetchKey = `${dateKey}:${lastVisitDate ?? ''}`;
      if (weightFetchRef.current.has(fetchKey)) continue;
      weightFetchRef.current.add(fetchKey);
      void fetchRefineryWeight(dateKey, ledger);
    }
  }, [cycleDateKeys, ledger, records]);

  const updateRefinery = (dateKey, field, value) => {
    const coalesceKey = field === 'refineryVisit' ? null : `refinery-${dateKey}-${field}`;
    editLedger((previous) => {
      const currentRow = getRefineryForDate(previous, dateKey);
      if (String(currentRow[field] ?? '') === String(value ?? '')) return previous;
      const nextRow = applyRowFieldChange(currentRow, field, value);
      return updateRefineryDay(previous, dateKey, nextRow);
    }, coalesceKey);
  };

  const handleRefineryVisitChange = (dateKey, value) => {
    if (!isCurrentTableView) return;
    const previousRow = getRefineryForDate(ledger, dateKey);
    updateRefinery(dateKey, 'refineryVisit', value);
    if (value === 'YES' && previousRow.refineryVisit !== 'YES') {
      const lastVisitDate = findLastRefineryVisitBefore(ledger, dateKey);
      weightFetchRef.current.add(`${dateKey}:${lastVisitDate ?? ''}`);
      setClearPrompt({ dateKey });
      void fetchRefineryWeight(dateKey, ledger);
    } else if (value !== 'YES' && clearPrompt?.dateKey === dateKey) {
      setClearPrompt(null);
    }
  };

  const confirmAutoClear = () => {
    if (!clearPrompt?.dateKey) return;
    const visitDate = clearPrompt.dateKey;
    editLedger((previous) => scheduleAutoClear(previous, visitDate, todayKey));
    setClearPrompt(null);
  };

  const undoLedger = () => dispatchHistory({ type: 'undo' });
  const redoLedger = () => dispatchHistory({ type: 'redo' });
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const refreshFromDatabase = () => {
    setReloadToken((token) => token + 1);
  };

  const clearCycleInputs = () => {
    editLedger((previous) => clearRefineryInputsForDates(previous, cycleDateKeys));
  };

  const goToWeek = (nextWeekKey) => {
    setSelectedWeekKey(nextWeekKey);
    setIsPreviousWeeksOpen(false);
  };

  const goToCurrentTable = () => {
    setSelectedWeekKey(null);
    setIsPreviousWeeksOpen(false);
  };

  const { totalRow, lastActiveRow, grandTotal } = computed;
  const typePreviewExecuteOn = clearPrompt
    ? addDaysToDateKey(clearPrompt.dateKey, 1) <= todayKey
      ? addDaysToDateKey(todayKey, 1)
      : addDaysToDateKey(clearPrompt.dateKey, 1)
    : null;
  const pendingClearText =
    isCurrentTableView && ledger.pendingClear
      ? ` · auto-clear ${formatDateKeyShort(ledger.pendingClear.executeOn)} from ${formatDateKeyShort(ledger.pendingClear.visitDate)}`
      : '';

  const statusText = error
    ? 'Offline cache in use'
    : isLoading
    ? isCurrentTableView
      ? 'Loading this table from database...'
      : 'Loading selected week from database...'
    : isFetching
    ? 'Refreshing from database...'
    : isCurrentTableView
    ? `Live from database · ends ${todayKey === cycleDateKeys[cycleDateKeys.length - 1] ? 'today' : viewRangeLabel}${pendingClearText}`
    : 'Viewing previous week · read-only';

  return (
    <main className="dashboard-content">
      <section className="panel weekly-expenses-panel" aria-label="Weekly Expenses">
        <div className="weekly-banner">
          <div className="weekly-banner-copy">
            <h2 className="weekly-banner-title">WEEKLY EXPENSES</h2>
            <span className="weekly-status">
              {viewRangeLabel} · {statusText}
            </span>
          </div>

          <div className="weekly-banner-actions">
            <div className="weekly-capital-field">
              <span>CAPITAL</span>
              {capitalHidden ? (
                <span
                  className="weekly-input weekly-capital-input weekly-capital-masked"
                  aria-label="Capital hidden"
                >
                  ••••••
                </span>
              ) : (
                <NumberField
                  value={ledger.capital}
                  onChange={updateCapital}
                  className="weekly-capital-input"
                  ariaLabel="Capital"
                  placeholder="0"
                />
              )}
              <button
                type="button"
                className="weekly-icon-btn"
                aria-label={capitalHidden ? 'Show capital' : 'Hide capital'}
                title={capitalHidden ? 'Show capital' : 'Hide capital'}
                aria-pressed={capitalHidden}
                onClick={() => toggleHiddenValue('capital')}
              >
                {capitalHidden ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>

            <div className="weekly-action-group">
              <button
                type="button"
                className="weekly-action-btn weekly-action-btn--ghost"
                onClick={undoLedger}
                disabled={!canUndo}
                aria-label="Undo last edit"
                title="Undo last edit"
              >
                <UndoIcon />
                Undo
              </button>
              <button
                type="button"
                className="weekly-action-btn weekly-action-btn--ghost"
                onClick={redoLedger}
                disabled={!canRedo}
                aria-label="Redo last edit"
                title="Redo last edit"
              >
                <RedoIcon />
                Redo
              </button>
              <button
                type="button"
                className="weekly-action-btn"
                onClick={() => toggleHiddenValue('weeklyExpenses')}
                aria-label={expensesHidden ? 'Show weekly expenses' : 'Hide weekly expenses'}
                title={expensesHidden ? 'Show weekly expenses' : 'Hide weekly expenses'}
                aria-pressed={expensesHidden}
              >
                {expensesHidden ? <EyeOffIcon /> : <EyeIcon />}
                {expensesHidden ? 'Show Expenses' : 'Hide Expenses'}
              </button>
              <button
                type="button"
                className="weekly-action-btn"
                onClick={refreshFromDatabase}
                disabled={isFetching}
              >
                {isFetching ? 'Refreshing...' : 'Refresh Data'}
              </button>
              <button
                type="button"
                className="weekly-action-btn weekly-action-btn--ghost"
                onClick={clearCycleInputs}
                disabled={!isCurrentTableView}
                title="Clears Refinery Visit, Weight Taken, and Refinery Return for this table"
              >
                Clear Inputs
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p className="weekly-sync-notice" role="status">
            {error}
          </p>
        )}

        <div className="weekly-table-toolbar">
          {!isCurrentTableView && (
            <button
              type="button"
              className="weekly-week-nav-btn"
              onClick={goToCurrentTable}
              title="Return to the current table"
            >
              Back to Current Table
            </button>
          )}
          <div className="weekly-weeks-menu" ref={previousWeeksMenuRef}>
            <button
              type="button"
              className="weekly-week-nav-btn weekly-weeks-toggle"
              aria-expanded={isPreviousWeeksOpen}
              aria-controls="weekly-previous-weeks-panel"
              onClick={() => setIsPreviousWeeksOpen((open) => !open)}
            >
              Previous Weeks
              <span
                className={`weekly-weeks-chevron ${isPreviousWeeksOpen ? 'is-open' : ''}`.trim()}
                aria-hidden="true"
              >
                <ChevronDownIcon />
              </span>
            </button>
            {isPreviousWeeksOpen && (
              <div
                id="weekly-previous-weeks-panel"
                className="weekly-weeks-panel"
                role="region"
                aria-label="Previous weeks"
              >
                <ul className="weekly-weeks-list">
                  {previousWeekKeys.map((previousWeekKey) => {
                    const isViewing = previousWeekKey === selectedWeekKey;
                    return (
                      <li key={previousWeekKey}>
                        <button
                          type="button"
                          className={`weekly-week-option ${isViewing ? 'is-active' : ''}`.trim()}
                          aria-current={isViewing ? 'true' : undefined}
                          onClick={() => goToWeek(previousWeekKey)}
                        >
                          <span>{formatWeekRange(previousWeekKey)}</span>
                          {isViewing && <span className="weekly-week-option-tag">Viewing</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div
          className="weekly-table-wrap"
          role="region"
          aria-label="Weekly gold ledger and expenses table"
          tabIndex={0}
        >
          <table className="weekly-table">
            <colgroup>
              {Array.from({ length: 11 }, (_, index) => (
                <col key={index} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="weekly-day-cell">Day</th>
                <th scope="col">Total Weight (g)</th>
                <th scope="col">Total Amount Paid</th>
                <th scope="col">Total Chop Owed</th>
                <th scope="col">Total Tips</th>
                <th scope="col">Total Others</th>
                <th scope="col">Overall Total</th>
                <th scope="col">Balance</th>
                <th scope="col" className="weekly-th-center">Refinery Visit</th>
                <th scope="col">Weight Taken</th>
                <th scope="col">Refinery Return</th>
              </tr>
            </thead>
            <tbody>
              {computed.rows.map((row) => {
                const dateKey = viewDateKeys[row.index];
                const rawRefinery = refineryRows[row.index] ?? createEmptyRefineryRow();
                const refineryActive = row.refineryVisit === 'YES';
                const refineryFieldTitle = !isCurrentTableView
                  ? 'Viewing a previous week — return to the current table to edit'
                  : refineryActive
                  ? undefined
                  : 'Set Refinery Visit to YES to enable';
                const isToday = isCurrentTableView && dateKey === todayKey;

                return (
                  <tr
                    key={dateKey}
                    className={[
                      row.isActive ? '' : 'weekly-row-inactive',
                      isToday ? 'weekly-row--today' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <th scope="row" className="weekly-day-cell">
                      <span className="weekly-day-label">{row.day}</span>
                      <span className="weekly-day-date">{formatDateKeyShort(dateKey)}</span>
                      {isToday && <span className="weekly-today-badge">TODAY</span>}
                    </th>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.weight, 4)}
                    </td>

                    <td className={calculatedCellClass(row.amountPaid, 'weekly-paid-cell')}>
                      {row.amountPaid === null
                        ? ''
                        : expensesHidden
                        ? hiddenAmount()
                        : formatLedgerNumber(row.amountPaid)}
                    </td>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.chopOwed, 2, expensesHidden)}
                    </td>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.tips, 2, expensesHidden)}
                    </td>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.others, 2, expensesHidden)}
                    </td>

                    <td className={calculatedCellClass(row.overallTotal)}>
                      {expensesHidden
                        ? hiddenAmount()
                        : formatLedgerNumber(row.overallTotal)}
                    </td>

                    <td className={calculatedCellClass(row.amd, 'weekly-amd-cell')}>
                      {row.amd === null
                        ? ''
                        : expensesHidden
                        ? hiddenAmount()
                        : formatLedgerNumber(row.amd)}
                    </td>

                    <td className="weekly-select-cell">
                      <select
                        className={`weekly-select ${refineryActive ? 'weekly-select--yes' : ''}`.trim()}
                        value={row.refineryVisit}
                        disabled={!isCurrentTableView}
                        title={!isCurrentTableView ? refineryFieldTitle : undefined}
                        aria-label={`${row.day} ${formatDateKeyShort(dateKey)} Refinery Visit`}
                        onChange={(event) =>
                          handleRefineryVisitChange(dateKey, event.target.value)
                        }
                      >
                        <option value="">—</option>
                        <option value="NO">NO</option>
                        <option value="YES">YES</option>
                      </select>
                    </td>

                    <td
                      className={`weekly-edit-cell ${refineryActive ? '' : 'weekly-refinery-cell--inactive'}`.trim()}
                    >
                      <NumberField
                        value={rawRefinery.weightTaken}
                        onChange={(value) => updateRefinery(dateKey, 'weightTaken', value)}
                        ariaLabel={`${row.day} ${formatDateKeyShort(dateKey)} Weight Taken`}
                        disabled={!isCurrentTableView || !refineryActive}
                        title={refineryFieldTitle}
                      />
                    </td>

                    <td
                      className={`weekly-edit-cell ${refineryActive ? '' : 'weekly-refinery-cell--inactive'}`.trim()}
                    >
                      <NumberField
                        value={rawRefinery.refineryReturn}
                        onChange={(value) => updateRefinery(dateKey, 'refineryReturn', value)}
                        ariaLabel={`${row.day} ${formatDateKeyShort(dateKey)} Refinery Return`}
                        disabled={!isCurrentTableView || !refineryActive}
                        title={refineryFieldTitle}
                      />
                    </td>
                  </tr>
                );
              })}

              <tr className="weekly-total-row">
                <th scope="row" className="weekly-day-cell">TOTAL</th>
                <td className="weekly-total-number">{formatOrDash(totalRow.weight, 4)}</td>
                <td className="weekly-total-number">
                  {formatOrDash(totalRow.amountPaid, 2, expensesHidden)}
                </td>
                <td className="weekly-total-number">
                  {formatOrDash(totalRow.chopOwed, 2, expensesHidden)}
                </td>
                <td className="weekly-total-number">
                  {formatOrDash(totalRow.tips, 2, expensesHidden)}
                </td>
                <td className="weekly-total-number">
                  {formatOrDash(totalRow.others, 2, expensesHidden)}
                </td>
                <td className="weekly-total-number">
                  {formatOrDash(totalRow.overallTotal, 2, expensesHidden)}
                </td>
                <td
                  className={`weekly-total-number weekly-total-amd ${
                    totalRow.amd !== null && totalRow.amd < 0 ? 'weekly-negative' : ''
                  }`.trim()}
                >
                  {formatOrDash(totalRow.amd, 2, expensesHidden)}
                </td>
                <td className="weekly-total-placeholder">—</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.weightTaken)}</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.refineryReturn)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="weekly-footer">
          <p className="weekly-footer-note">
            <span className="weekly-footer-swatch" aria-hidden="true" />
            Shaded cells are auto-calculated. Total Chop Owed carries the running balance from
            the previous row. Weight, tips, and others sync from records &amp; settings.
          </p>

          <div
            className="weekly-grand-total"
            role="group"
            aria-label="Weekly grand total reconciliation"
          >
            <div className="weekly-grand-total-copy">
              <span className="weekly-grand-total-label">TOTAL</span>
              <span className="weekly-grand-total-caption">
                {lastActiveRow ? `${lastActiveRow.day} reconciliation` : 'Last-day reconciliation'}
                {' · '}Overall Total + Balance + Chop Owed + Tips
              </span>
            </div>
            <strong className={grandTotal < 0 && !expensesHidden ? 'weekly-negative' : ''}>
              {expensesHidden ? hiddenAmount() : formatLedgerNumber(grandTotal)}
            </strong>
          </div>
        </div>
      </section>

      {clearPrompt && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setClearPrompt(null);
          }}
        >
          <div
            className="modal-card weekly-clear-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="weekly-clear-title"
          >
            <div className="modal-header">
              <div className="modal-title-group">
                <h3 className="modal-title" id="weekly-clear-title">
                  Clear this table automatically?
                </h3>
              </div>
            </div>
            <p className="weekly-clear-copy">
              Refinery visit is set to <strong>YES</strong> for{' '}
              <strong>
                {parseDateKey(clearPrompt.dateKey).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
              </strong>
              . The current table will clear automatically on{' '}
              <strong>{formatDateKeyShort(typePreviewExecuteOn)}</strong>, and the new table
              will start from that refinery visit row. Earlier rows will be removed from the
              table; your records stay safe.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-pill-btn"
                onClick={() => setClearPrompt(null)}
              >
                Keep Table
              </button>
              <button
                type="button"
                className="primary-pill-btn"
                onClick={confirmAutoClear}
              >
                Clear Automatically
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
