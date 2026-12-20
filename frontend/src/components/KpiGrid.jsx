import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import { KPI_CARDS } from '../data/dashboardData.js';
import { ArrowUpRightIcon } from './Icons.jsx';

const GRAMS_PER_POUND = 453.592;

function formatWeight(lbs, unit) {
  if (unit === 'g') {
    const grams = Math.round(lbs * GRAMS_PER_POUND);
    return `${grams.toLocaleString()} g`;
  }
  return `${lbs.toLocaleString()} lbs`;
}

export default function KpiGrid({ weightUnit, onWeightUnitChange }) {
  const { records } = useWorkspaceData();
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
  const weekExpense = weekRecords
    .filter((record) => record.category === 'payout')
    .reduce((total, record) => total + Number(record.amountPaid || 0), 0);
  const todayExpense = todayRecords
    .filter((record) => record.category === 'payout')
    .reduce((total, record) => total + Number(record.amountPaid || 0), 0);
  const todayChops = todayRecords.reduce(
    (total, record) => total + Number(record.amounts?.chops_given || 0),
    0
  );
  const chopsPaidBack = records.reduce(
    (total, record) =>
      total +
      Number(record.amounts?.chops_repaid || 0) +
      Number(record.amounts?.chop_paid_back || 0),
    0
  );

  const cardValues = {
    'weekly-expense': `GHS ${weekExpense.toFixed(2)}`,
    'today-expense': `GHS ${todayExpense.toFixed(2)}`,
    'today-weights': formatWeight(todayWeightLbs, weightUnit),
    'today-chops': `GHS ${todayChops.toFixed(2)}`,
    'chops-paid': `GHS ${chopsPaidBack.toFixed(2)}`,
  };
  const cardDeltas = {
    'weekly-expense': `${weekRecords.length} record${weekRecords.length === 1 ? '' : 's'} this week`,
    'today-expense': `${todayRecords.length} record${todayRecords.length === 1 ? '' : 's'} today`,
    'today-weights': `${todayRecords.length} record${todayRecords.length === 1 ? '' : 's'} today`,
    'today-chops': 'Chops issued today',
    'chops-paid': 'Total repayments recorded',
  };

  return (
    <section className="kpi-grid" aria-label="Key Performance Indicators">
      {KPI_CARDS.map((card) => {
        const isWeightCard = card.id === 'today-weights';
        const displayValue = cardValues[card.id] ?? card.value;
        const displayDelta = cardDeltas[card.id] ?? card.delta;

        return (
          <article
            key={card.id}
            className={`kpi-card ${card.accent ? 'kpi-card--accent' : ''}`}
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
                <button
                  className={`arrow-btn ${card.accent ? 'arrow-btn--dark' : ''}`}
                  aria-label={`View ${card.title} details`}
                >
                  <ArrowUpRightIcon />
                </button>
              </div>
            </div>
            <div className="kpi-body">
              <span className="kpi-value">{displayValue}</span>
              <span className="kpi-delta">{displayDelta}</span>
            </div>
          </article>
        );
      })}
    </section>
  );
}
