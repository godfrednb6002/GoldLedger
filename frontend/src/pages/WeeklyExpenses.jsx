import { useEffect, useMemo, useRef, useState } from 'react';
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

const formatOrDash = (value, maximumFractionDigits = 2) =>
  value === null ? '—' : formatLedgerNumber(value, maximumFractionDigits);

const formatFetched = (value, maximumFractionDigits = 2) =>
  value === null ? (
    <span className="weekly-empty-value">—</span>
  ) : (
    formatLedgerNumber(value, maximumFractionDigits)
  );

export default function WeeklyExpenses() {
  const { records, settings } = useWorkspaceData();
  const [ledger, setLedger] = useState(loadLedgerState);
  const [todayKey, setTodayKey] = useState(() => localDateKey(new Date()));
  const [dbData, setDbData] = useState({ weekKey: null, pricePerGram: null, entries: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const loadedWeekRef = useRef(null);

  const todayDate = useMemo(() => parseDateKey(todayKey), [todayKey]);
  const weekKey = useMemo(() => getWeekKeyForDate(todayDate), [todayDate]);
  const todayIndex = getDayIndexForDate(todayDate);
  const weekRangeLabel = useMemo(() => formatWeekRange(weekKey), [weekKey]);
  const fallbackPricePerGram = parseLedgerNumber(settings?.pricePerPound) ?? 0;

  // Persist editable local fields (capital + refinery inputs per week).
  useEffect(() => {
    saveLedgerState(ledger);
  }, [ledger]);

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

  const updateCapital = (value) => {
    setLedger((previous) => ({ ...previous, capital: value }));
  };

  const updateRefinery = (rowIndex, field, value) => {
    setLedger((previous) => {
      const currentRows = getWeekRefineryRows(previous, weekKey);
      const nextRows = currentRows.map((row, index) =>
        index === rowIndex ? applyRowFieldChange(row, field, value) : row
      );
      return updateWeekRefinery(previous, weekKey, nextRows);
    });
  };

  const refreshFromDatabase = () => {
    setReloadToken((token) => token + 1);
  };

  const clearWeekInputs = () => {
    setLedger((previous) =>
      updateWeekRefinery(previous, weekKey, createEmptyRefineryRows())
    );
  };

  const { totalRow, lastActiveRow, grandTotal } = computed;

  const statusText = error
    ? 'Offline cache in use'
    : isLoading
    ? 'Loading this week from database...'
    : isFetching
    ? 'Refreshing from database...'
    : 'Live from database · refinery inputs save locally';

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
            <label className="weekly-capital-field">
              <span>CAPITAL</span>
              <NumberField
                value={ledger.capital}
                onChange={updateCapital}
                className="weekly-capital-input"
                ariaLabel="Capital"
                placeholder="0"
              />
            </label>

            <div className="weekly-action-group">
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

        <div
          className="weekly-table-wrap"
          role="region"
          aria-label="Weekly gold ledger and expenses table"
          tabIndex={0}
        >
          <table className="weekly-table">
            <thead>
              <tr>
                <th scope="col" className="weekly-day-cell">Day</th>
                <th scope="col">Total Weight (g)</th>
                <th scope="col">Price Per Gram</th>
                <th scope="col">Total Amount Paid</th>
                <th scope="col">Total Chop Owed</th>
                <th scope="col">Total Tips</th>
                <th scope="col">Total Others</th>
                <th scope="col">Overall Total</th>
                <th scope="col">AMD</th>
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
                const isToday = row.index === todayIndex;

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

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.pricePerGram)}
                    </td>

                    <td className={calculatedCellClass(row.amountPaid, 'weekly-paid-cell')}>
                      {row.amountPaid === null ? '' : formatLedgerNumber(row.amountPaid)}
                    </td>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.chopOwed)}
                    </td>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.tips)}
                    </td>

                    <td className="weekly-fetched-cell">
                      {formatFetched(row.others)}
                    </td>

                    <td className={calculatedCellClass(row.overallTotal)}>
                      {formatLedgerNumber(row.overallTotal)}
                    </td>

                    <td className={calculatedCellClass(row.amd, 'weekly-amd-cell')}>
                      {row.amd === null ? '' : formatLedgerNumber(row.amd)}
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
                <td className="weekly-total-placeholder">—</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.amountPaid)}</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.chopOwed)}</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.tips)}</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.others)}</td>
                <td className="weekly-total-number">{formatOrDash(totalRow.overallTotal)}</td>
                <td
                  className={`weekly-total-number weekly-total-amd ${
                    totalRow.amd !== null && totalRow.amd < 0 ? 'weekly-negative' : ''
                  }`.trim()}
                >
                  {formatOrDash(totalRow.amd)}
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
            Shaded cells are auto-calculated. Weight, price per gram, chop owed, tips, and
            others sync from records &amp; settings.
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
                {' · '}Overall Total + AMD + Chop Owed + Tips
              </span>
            </div>
            <strong className={grandTotal < 0 ? 'weekly-negative' : ''}>
              {formatLedgerNumber(grandTotal)}
            </strong>
          </div>
        </div>
      </section>
    </main>
  );
}
