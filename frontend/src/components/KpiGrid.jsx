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
  return (
    <section className="kpi-grid" aria-label="Key Performance Indicators">
      {KPI_CARDS.map((card) => {
        const isWeightCard = card.id === 'today-weights';
        const displayValue = isWeightCard
          ? formatWeight(1298, weightUnit)
          : card.value;
        const displayDelta = isWeightCard
          ? `+${formatWeight(187, weightUnit)} vs yesterday`
          : card.delta;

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
