import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { apiRequest } from '../data/api.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import {
  applyRowFieldChange,
  buildFallbackEntriesFromRecords,
  buildSourceRowsFromApi,
  computeLedger,
  createEmptyRefineryRow,
  createEmptyRefineryRows,
  formatEditableValue,
  formatLedgerNumber,
  formatWeekRange,
  getDayIndexForDate,
  getPreviousWeekKeys,
  getWeekKeyForDate,
  getWeekRefineryRows,
  loadLedgerState,
  localDateKey,
  parseDateKey,
  parseLedgerNumber,
  sanitizeNumericInput,
  saveLedgerState,
  updateWeekRefinery,
} from '../data/weeklyLedger.js';
import { ChevronDownIcon, EyeIcon, EyeOffIcon, RedoIcon, UndoIcon } from '../components/Icons.jsx';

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
  const [dbData, setDbData] = useState({ weekKey: null, pricePerGram: null, entries: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedWeekKey, setSelectedWeekKey] = useState(null);
  const [isPreviousWeeksOpen, setIsPreviousWeeksOpen] = useState(false);
  const previousWeeksMenuRef = useRef(null);
  const loadedWeekRef = useRef(null);

  const todayDate = useMemo(() => parseDateKey(todayKey), [todayKey]);
  const currentWeekKey = useMemo(() => getWeekKeyForDate(todayDate), [todayDate]);
  const weekKey = selectedWeekKey ?? currentWeekKey;
  const isCurrentWeek = weekKey === currentWeekKey;
  const todayIndex = getDayIndexForDate(todayDate);
  const weekRangeLabel = useMemo(() => formatWeekRange(weekKey), [weekKey]);
  const previousWeekKeys = useMemo(
    () => getPreviousWeekKeys(currentWeekKey),
    [currentWeekKey]
  );
  const fallbackPricePerGram = parseLedgerNumber(settings?.pricePerPound) ?? 0;
  const capitalHidden = Boolean(hiddenValues?.capital);
  const expensesHidden = Boolean(hiddenValues?.weeklyExpenses);

  // Persist editable local fields (capital + refinery inputs per week).
  useEffect(() => {
    saveLedgerState(ledger);
  }, [ledger]);

  // Close the previous-weeks menu when clicking outside or pressing Escape.
  useEffect(() => {
    if (!isPreviousWeeksOpen) return undefined;
    const handlePointerDown = (event) => {
      if (previousWeeksMenuRef.current && !previousWeeksMenuRef.current.contains(event.target)) {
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

  // Keep the row highlight / week start aligned with the current local day.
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

  // Fetch this week's database totals. The workspace context keeps records and
  // settings fresh (including pending offline edits), so re-run whenever those
  // change to keep the day rows up to date.
  useEffect(() => {
    let active = true;
    const isNewWeek = loadedWeekRef.current !== weekKey;
    if (isNewWeek) setIsLoading(true);
    setIsFetching(true);

    const loadWeeklyData = async () => {
      try {
        const result = await apiRequest(`/api/weekly-expenses/${weekKey}?throughDay=6`);
        if (!active) return;
        setDbData({
          weekKey,
          pricePerGram: parseLedgerNumber(result?.pricePerGram) ?? fallbackPricePerGram,
          entries: Array.isArray(result?.entries) ? result.entries : [],
        });
        loadedWeekRef.current = weekKey;
        setError('');
      } catch (loadError) {
        if (!active) return;
        // Keep the ledger useful offline by deriving the same daily totals from
        // the cached workspace records.
        const fallback = buildFallbackEntriesFromRecords(
          records,
          weekKey,
          fallbackPricePerGram
        );
        setDbData({ weekKey, ...fallback });
        loadedWeekRef.current = weekKey;
        setError(`Showing cached workspace data. Live database sync is unavailable (${loadError.message}).`);
      } finally {
        if (active) {
          setIsLoading(false);
          setIsFetching(false);
        }
      }
    };

    void loadWeeklyData();
    return () => {
      active = false;
    };
  }, [weekKey, reloadToken, records, settings, fallbackPricePerGram]);

  const refineryRows = useMemo(
    () => getWeekRefineryRows(ledger, weekKey),
    [ledger, weekKey]
  );

  const activeDbData = useMemo(
    () =>
      dbData.weekKey === weekKey
        ? dbData
        : { weekKey, pricePerGram: fallbackPricePerGram, entries: [] },
    [dbData, weekKey, fallbackPricePerGram]
  );

  const sourceRows = useMemo(
    () => buildSourceRowsFromApi(activeDbData, refineryRows, fallbackPricePerGram),
    [activeDbData, refineryRows, fallbackPricePerGram]
  );

  const computed = useMemo(
    () => computeLedger(ledger.capital, sourceRows),
    [ledger.capital, sourceRows]
  );

  const editLedger = (updater, coalesceKey = null) => {
    dispatchHistory({
      type: 'edit',
      updater,
      coalesceKey,
      now: Date.now(),
    });
  };

  const updateCapital = (value) => {
    editLedger(
      (previous) =>
        String(previous.capital ?? '') === String(value ?? '')
          ? previous
          : { ...previous, capital: value },
      'capital'
    );
  };

  const updateRefinery = (rowIndex, field, value) => {
    const coalesceKey = field === 'refineryVisit' ? null : `refinery-${rowIndex}-${field}`;
    editLedger((previous) => {
      const currentRows = getWeekRefineryRows(previous, weekKey);
      const currentRow = currentRows[rowIndex] ?? createEmptyRefineryRow();
      if (String(currentRow[field] ?? '') === String(value ?? '')) return previous;
      const nextRows = currentRows.map((row, index) =>
        index === rowIndex ? applyRowFieldChange(row, field, value) : row
      );
      return updateWeekRefinery(previous, weekKey, nextRows);
    }, coalesceKey);
  };

  const undoLedger = () => dispatchHistory({ type: 'undo' });
  const redoLedger = () => dispatchHistory({ type: 'redo' });
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const refreshFromDatabase = () => {
    setReloadToken((token) => token + 1);
  };

  const clearWeekInputs = () => {
    editLedger((previous) =>
      updateWeekRefinery(previous, weekKey, createEmptyRefineryRows())
    );
  };

  const goToWeek = (nextWeekKey) => {
    setSelectedWeekKey(nextWeekKey === currentWeekKey ? null : nextWeekKey);
    setIsPreviousWeeksOpen(false);
  };

  const { totalRow, lastActiveRow, grandTotal } = computed;

  const statusText = error
    ? 'Offline cache in use'
    : isLoading
    ? isCurrentWeek
      ? 'Loading this week from database...'
      : 'Loading selected week from database...'
    : isFetching
    ? 'Refreshing from database...'
    : isCurrentWeek
    ? 'Live from database · refinery inputs save locally'
    : 'Viewing previous week · refinery inputs save locally';

  return (
    <main className="dashboard-content">
      <section className="panel weekly-expenses-panel" aria-label="Weekly Expenses">
        <div className="weekly-banner">
          <div className="weekly-banner-copy">
            <h2 className="weekly-banner-title">WEEKLY EXPENSES</h2>
            <span className="weekly-status">
              {weekRangeLabel} · {statusText}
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
                onClick={clearWeekInputs}
                title="Clears Refinery Visit, Weight Taken, and Refinery Return for this week"
              >
                Clear Week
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
          {!isCurrentWeek && (
            <button
              type="button"
              className="weekly-week-nav-btn"
              onClick={() => goToWeek(currentWeekKey)}
              title="Return to the current week"
            >
              Back to Current Week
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
                    const isViewing = previousWeekKey === weekKey;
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
                const rawRefinery = refineryRows[row.index] ?? createEmptyRefineryRow();
                const refineryActive = row.refineryVisit === 'YES';
                const refineryFieldTitle = refineryActive
                  ? undefined
                  : 'Set Refinery Visit to YES to enable';
                const isToday = isCurrentWeek && row.index === todayIndex;

                return (
                  <tr
                    key={row.day}
                    className={[
                      row.isActive ? '' : 'weekly-row-inactive',
                      isToday ? 'weekly-row--today' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <th scope="row" className="weekly-day-cell">
                      <span className="weekly-day-label">{row.day}</span>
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
                        aria-label={`${row.day} Refinery Visit`}
                        onChange={(event) =>
                          updateRefinery(row.index, 'refineryVisit', event.target.value)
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
                        onChange={(value) => updateRefinery(row.index, 'weightTaken', value)}
                        ariaLabel={`${row.day} Weight Taken`}
                        disabled={!refineryActive}
                        title={refineryFieldTitle}
                      />
                    </td>

                    <td
                      className={`weekly-edit-cell ${refineryActive ? '' : 'weekly-refinery-cell--inactive'}`.trim()}
                    >
                      <NumberField
                        value={rawRefinery.refineryReturn}
                        onChange={(value) => updateRefinery(row.index, 'refineryReturn', value)}
                        ariaLabel={`${row.day} Refinery Return`}
                        disabled={!refineryActive}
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
            Shaded cells are auto-calculated. Weight, chop owed, tips, and others sync from
            records &amp; settings.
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
    </main>
  );
}
