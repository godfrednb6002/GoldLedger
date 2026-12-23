import { useEffect, useState } from 'react';
import { apiRequest } from '../data/api.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DEFAULT_CAPITAL = 0;
const PRICE_PER_GRAM = 112.5;
const EMPTY_ENTRY = { weight: 0, chopOwed: 0, tips: 0, others: 0 };

const getWeekStart = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date;
};

const weekKeyFor = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatNumber = (value) => {
  const number = Number(value) || 0;
  return number.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

const parseNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

export default function WeeklyExpenses() {
  const { settings } = useWorkspaceData();
  const [todayIndex] = useState(() => (new Date().getDay() + 6) % 7);
  const [weekStart] = useState(() => weekKeyFor(getWeekStart()));
  const [capital, setCapital] = useState(() => parseNumber(settings?.capital ?? DEFAULT_CAPITAL));
  const [entries, setEntries] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadEntries = async () => {
      try {
        const result = await apiRequest(`/api/weekly-expenses/${weekStart}`);
        if (!active) return;
        const loadedEntries = {};
        for (const entry of result.entries || []) {
          loadedEntries[entry.dayIndex] = {
            weight: parseNumber(entry.weight),
            chopOwed: parseNumber(entry.chopOwed),
            tips: parseNumber(entry.tips),
            others: parseNumber(entry.others),
          };
        }
        setEntries(loadedEntries);
        if (result.capital !== null && result.capital !== undefined) {
          setCapital(parseNumber(result.capital));
        }
        setError('');
      } catch (loadError) {
        if (active) setError(`Could not load weekly expenses: ${loadError.message}`);
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void loadEntries();
    return () => {
      active = false;
    };
  }, [weekStart]);

  const visibleDays = DAY_LABELS.slice(0, todayIndex + 1);

  let runningBalance = capital;
  const rows = visibleDays.map((label, index) => {
    const entry = entries[index] || EMPTY_ENTRY;
    const weight = parseNumber(entry.weight);
    const amountPaid = Math.floor(weight * PRICE_PER_GRAM);
    const chopOwed = parseNumber(entry.chopOwed);
    const tips = parseNumber(entry.tips);
    const others = parseNumber(entry.others);
    const overallTotal = amountPaid + chopOwed + others;
    runningBalance = runningBalance - overallTotal + tips;
    return {
      index,
      label,
      weight,
      amountPaid,
      chopOwed,
      tips,
      others,
      overallTotal,
      amd: runningBalance,
    };
  });

  const totals = rows.reduce(
    (sum, row) => ({
      weight: sum.weight + row.weight,
      amountPaid: sum.amountPaid + row.amountPaid,
      chopOwed: sum.chopOwed + row.chopOwed,
      tips: sum.tips + row.tips,
      others: sum.others + row.others,
      overallTotal: sum.overallTotal + row.overallTotal,
    }),
    { weight: 0, amountPaid: 0, chopOwed: 0, tips: 0, others: 0, overallTotal: 0 }
  );

  const finalAmd = rows.length > 0 ? rows[rows.length - 1].amd : capital;
  const grandTotal = totals.overallTotal + finalAmd;
  const capitalPlusTips = capital + totals.tips;

  return (
    <main className="dashboard-content">
      <section className="panel weekly-expenses-panel" aria-label="Weekly Expenses">
        <div className="weekly-banner">
          <div>
            <h2 className="weekly-banner-title">WEEKLY EXPENSES</h2>
            {isLoading && <span className="weekly-status">Loading entries...</span>}
          </div>
          <div className="weekly-capital-field">
            <span>CAPITAL</span>
            <strong className="weekly-capital-value">{formatNumber(capital)}</strong>
          </div>
        </div>

        {error && <p className="auth-notice" role="alert">{error}</p>}

        <div className="weekly-table-wrap">
          <table className="weekly-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>TOTAL WEIGHT (g)</th>
                <th>TOTAL AMOUNT PAID</th>
                <th>TOTAL CHOP OWED</th>
                <th>TOTAL TIPS</th>
                <th>TOTAL OTHERS</th>
                <th>OVERALL TOTAL</th>
                <th>AMD</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="weekly-day-cell">{row.label}</td>
                  <td>{formatNumber(row.weight)}</td>
                  <td>{formatNumber(row.amountPaid)}</td>
                  <td>{formatNumber(row.chopOwed)}</td>
                  <td>{formatNumber(row.tips)}</td>
                  <td>{formatNumber(row.others)}</td>
                  <td>{formatNumber(row.overallTotal)}</td>
                  <td className="weekly-amd-cell">{formatNumber(row.amd)}</td>
                </tr>
              ))}
              <tr className="weekly-total-row">
                <td className="weekly-day-cell">TOTAL</td>
                <td>{formatNumber(totals.weight)}</td>
                <td>{formatNumber(totals.amountPaid)}</td>
                <td>{formatNumber(totals.chopOwed)}</td>
                <td>{formatNumber(totals.tips)}</td>
                <td>{formatNumber(totals.others)}</td>
                <td>{formatNumber(totals.overallTotal)}</td>
                <td>{formatNumber(finalAmd)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="weekly-reconciliation" aria-label="Reconciliation">
          <div className="weekly-reconciliation-row">
            <span>OVERALL TOTAL + REMAINING BALANCE</span>
            <strong>{formatNumber(grandTotal)}</strong>
          </div>
          <div className="weekly-reconciliation-row weekly-reconciliation-row--check">
            <span>CAPITAL + TOTAL TIPS</span>
            <strong>{formatNumber(capitalPlusTips)}</strong>
          </div>
        </div>
      </section>
    </main>
  );
}
