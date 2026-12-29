import { useMemo } from 'react';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import { KPI_CARDS } from '../data/dashboardData.js';
import {
  buildFallbackEntriesForRange,
  buildSourceRowsFromApi,
  computeLedger,
  getCycleDateKeys,
  getCycleRefineryRows,
  loadLedgerState,
  localDateKey,
  parseLedgerNumber,
} from '../data/weeklyLedger.js';
import { ArrowUpRightIcon, EyeIcon, EyeOffIcon } from './Icons.jsx';

const GRAMS_PER_POUND = 453.592;

function formatWeight(lbs, unit) {
  if (unit === 'g') {
    const grams = Math.round(lbs * GRAMS_PER_POUND);
    return `${grams.toLocaleString()} g`;
  }
  return `${lbs.toLocaleString()} lbs`;
}

export default function KpiGrid({ weightUnit, onWeightUnitChange, onNavigate }) {
  const { records, settings, hiddenValues, toggleHiddenValue } = useWorkspaceData();
  const currency = (settings?.currency || 'GHS').trim() || 'GHS';
  const capital = Number(settings?.capital || 0);
  const todayKey = new Date().toDateString();
  const startOfWeek = new Date();
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7));

  const todayRecords = records.filter((record) =>
    new Date(record.happenedAt).toDateString() === todayKey
  );
  const weekRecords = records.filter((record) =>
    new Date(record.happenedAt) >= startOfWeek
  );
  const todayWeightLbs = todayRecords.reduce(
    (total, record) => total + Number(record.weightLbs || 0),
    0
  );
  // Weekly expense = capital - latest Balance from the active continuous cycle.
  const weekExpense = useMemo(() => {
    const ledgerState = loadLedgerState();
    const ledgerCapital = parseLedgerNumber(ledgerState.capital) ?? 0;
    const pricePerGram = parseLedgerNumber(settings?.pricePerPound) ?? 0;
    const cycleDateKeys = getCycleDateKeys(ledgerState.cycleStart, localDateKey(new Date()));
    const fallback = buildFallbackEntriesForRange(
      records,
      ledgerState.cycleStart,
      cycleDateKeys.length,
      pricePerGram
    );
    const refineryRows = getCycleRefineryRows(ledgerState, cycleDateKeys);
    const sourceRows = buildSourceRowsFromApi(
      { ...fallback, pricePerGram },
      refineryRows,
      pricePerGram
    );
    const computed = computeLedger(ledgerCapital, sourceRows, {
      openingChopOwed: fallback.openingChopOwed,
    });
    return computed.lastActiveRow
      ? ledgerCapital - (computed.lastActiveRow.amd ?? 0)
      : 0;
  }, [records, settings?.pricePerPound]);
  const todayExpense = todayRecords
    .filter((record) => record.category === 'payout')
    .reduce((total, record) => total + Number(record.amountPaid || 0), 0);
  const chopsOwed = Math.max(
    0,
    records.reduce(
      (total, record) =>
        total +
        Number(record.amounts?.chops_given || 0) -
        Number(record.amounts?.chops_repaid || 0) -
        Number(record.amounts?.chop_paid_back || 0),
      0
    )
  );

  const cardValues = {
    capital: `${currency} ${capital.toFixed(2)}`,
    'weekly-expense': `${currency} ${weekExpense.toFixed(2)}`,
    'today-expense': `${currency} ${todayExpense.toFixed(2)}`,
    'today-weights': formatWeight(todayWeightLbs, weightUnit),
    'chops-owed': `${currency} ${chopsOwed.toFixed(2)}`,
  };
  const cardDeltas = {
    capital: 'Fixed working capital',
    'weekly-expense': `${weekRecords.length} record${weekRecords.length === 1 ? '' : 's'} this week`,
    'today-expense': `${todayRecords.length} record${todayRecords.length === 1 ? '' : 's'} today`,
    'today-weights': `${todayRecords.length} record${todayRecords.length === 1 ? '' : 's'} today`,
    'chops-owed': 'Outstanding balance',
  };

  return (
    <section className="kpi-grid" aria-label="Key Performance Indicators">
      {KPI_CARDS.map((card) => {
        const isWeightCard = card.id === 'today-weights';
        const sensitiveKey =
          card.id === 'capital'
            ? 'capital'
            : card.id === 'weekly-expense'
            ? 'weeklyExpenses'
            : null;
        const isHidden = sensitiveKey ? Boolean(hiddenValues?.[sensitiveKey]) : false;
        const displayValue = isHidden
          ? `${currency} ••••••`
          : cardValues[card.id] ?? card.value;
        const displayDelta = cardDeltas[card.id] ?? card.delta;
        const visibilityLabel = card.id === 'capital' ? 'capital' : 'weekly expenses';

        return (
          <article
            key={card.id}
            className={`kpi-card ${card.accent ? 'kpi-card--accent' : ''} ${card.variant ? `kpi-card--${card.variant}` : ''}`}
          >
            <div className="kpi-header">
              <span className="kpi-title">{card.title}</span>
              <div className="kpi-actions">
                {isWeightCard && (
                  <select
                    className="unit-select"
                    aria-label="Weight unit"
                    value={weightUnit}
                    onChange={(e) => onWeightUnitChange(e.target.value)}
                  >
                    <option value="lbs">lbs</option>
                    <option value="g">g</option>
                  </select>
                )}
                {sensitiveKey && (
                  <button
                    type="button"
                    className="kpi-visibility-btn"
                    aria-label={`${isHidden ? 'Show' : 'Hide'} ${visibilityLabel}`}
                    title={`${isHidden ? 'Show' : 'Hide'} ${visibilityLabel}`}
                    aria-pressed={isHidden}
                    onClick={() => toggleHiddenValue(sensitiveKey)}
                  >
                    {isHidden ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                )}
                {card.id === 'weekly-expense' && (
                  <button
                    type="button"
                    className={`arrow-btn ${card.accent ? 'arrow-btn--dark' : ''}`}
                    aria-label="Open weekly expenses"
                    onClick={() => onNavigate?.('/weekly-expenses')}
                  >
                    <ArrowUpRightIcon />
                  </button>
                )}
              </div>
            </div>
            <div className="kpi-body">
              <span className={`kpi-value ${isHidden ? 'kpi-value--hidden' : ''}`.trim()}>
                {displayValue}
              </span>
              <span className="kpi-delta">{displayDelta}</span>
            </div>
          </article>
        );
      })}
    </section>
  );
}
