import { useEffect, useMemo, useState } from 'react';
import {
  applyRowFieldChange,
  computeLedger,
  createClearedWeek,
  createEmptyRow,
  createSampleState,
  formatEditableValue,
  formatLedgerNumber,
  loadLedgerState,
  parseLedgerNumber,
  sanitizeNumericInput,
  saveLedgerState,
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

const formatOrDash = (value) => (value === null ? '—' : formatLedgerNumber(value));

export default function WeeklyExpenses() {
  const [ledger, setLedger] = useState(loadLedgerState);

  useEffect(() => {
    saveLedgerState(ledger);
  }, [ledger]);

  const computed = useMemo(
    () => computeLedger(ledger.capital, ledger.rows),
    [ledger]
  );

  const updateCapital = (value) => {
    setLedger((previous) => ({ ...previous, capital: value }));
  };

  const updateRow = (rowIndex, field, value) => {
    setLedger((previous) => ({
      ...previous,
      rows: previous.rows.map((row, index) =>
        index === rowIndex ? applyRowFieldChange(row, field, value) : row
      ),
    }));
  };

  const resetToSample = () => setLedger(createSampleState());

  const clearWeek = () => {
    // Keep the current capital, clear only the seven day rows.
    setLedger((previous) => createClearedWeek(previous.capital));
  };

  const { totalRow, lastActiveRow, grandTotal } = computed;

  return (
    <main className="dashboard-content">
      <section className="panel weekly-expenses-panel" aria-label="Weekly Expenses">
        <div className="weekly-banner">
          <div className="weekly-banner-copy">
            <h2 className="weekly-banner-title">WEEKLY EXPENSES</h2>
            <span className="weekly-status">Edits auto-save on this device</span>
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
                onClick={resetToSample}
              >
                Reset to Sample Data
              </button>
              <button
                type="button"
                className="weekly-action-btn weekly-action-btn--ghost"
                onClick={clearWeek}
              >
                Clear Week
              </button>
            </div>
          </div>
        </div>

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
                const rawRow = ledger.rows[row.index] ?? createEmptyRow();
                const refineryActive = row.refineryVisit === 'YES';
                const refineryFieldTitle = refineryActive
                  ? undefined
                  : 'Set Refinery Visit to YES to enable';

                return (
                  <tr key={row.day} className={row.isActive ? '' : 'weekly-row-inactive'}>
                    <th scope="row" className="weekly-day-cell">{row.day}</th>

                    <td className="weekly-edit-cell">
                      <NumberField
                        value={rawRow.weight}
                        onChange={(value) => updateRow(row.index, 'weight', value)}
                        ariaLabel={`${row.day} Total Weight (g)`}
                      />
                    </td>

                    <td className="weekly-edit-cell">
                      <NumberField
                        value={rawRow.pricePerGram}
                        onChange={(value) => updateRow(row.index, 'pricePerGram', value)}
                        ariaLabel={`${row.day} Price Per Gram`}
                      />
                    </td>

                    <td className={calculatedCellClass(row.amountPaid, 'weekly-paid-cell')}>
                      {row.amountPaid === null ? '' : formatLedgerNumber(row.amountPaid)}
                    </td>

                    <td className="weekly-edit-cell">
                      <NumberField
                        value={rawRow.chopOwed}
                        onChange={(value) => updateRow(row.index, 'chopOwed', value)}
                        ariaLabel={`${row.day} Total Chop Owed`}
                      />
                    </td>

                    <td className="weekly-edit-cell">
                      <NumberField
                        value={rawRow.tips}
                        onChange={(value) => updateRow(row.index, 'tips', value)}
                        ariaLabel={`${row.day} Total Tips`}
                      />
                    </td>

                    <td className="weekly-edit-cell">
                      <NumberField
                        value={rawRow.others}
                        onChange={(value) => updateRow(row.index, 'others', value)}
                        ariaLabel={`${row.day} Total Others`}
                      />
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
                          updateRow(row.index, 'refineryVisit', event.target.value)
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
                        value={rawRow.weightTaken}
                        onChange={(value) => updateRow(row.index, 'weightTaken', value)}
                        ariaLabel={`${row.day} Weight Taken`}
                        disabled={!refineryActive}
                        title={refineryFieldTitle}
                      />
                    </td>

                    <td
                      className={`weekly-edit-cell ${refineryActive ? '' : 'weekly-refinery-cell--inactive'}`.trim()}
                    >
                      <NumberField
                        value={rawRow.refineryReturn}
                        onChange={(value) => updateRow(row.index, 'refineryReturn', value)}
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
                <td className="weekly-total-number">{formatOrDash(totalRow.weight)}</td>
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
            Shaded cells are auto-calculated. Refinery fields unlock when Refinery Visit is YES.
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
