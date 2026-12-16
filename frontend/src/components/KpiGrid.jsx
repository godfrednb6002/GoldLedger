import { KPI_CARDS } from '../data/dashboardData.js';
import { ArrowUpRightIcon } from './Icons.jsx';

export default function KpiGrid() {
  return (
    <section className="kpi-grid" aria-label="Key Performance Indicators">
      {KPI_CARDS.map((card) => (
        <article
          key={card.id}
          className={`kpi-card ${card.accent ? 'kpi-card--accent' : ''}`}
        >
          <div className="kpi-header">
            <span className="kpi-title">{card.title}</span>
            <button
              className={`arrow-btn ${card.accent ? 'arrow-btn--dark' : ''}`}
              aria-label={`View ${card.title} details`}
            >
              <ArrowUpRightIcon />
            </button>
          </div>
          <div className="kpi-body">
            <span className="kpi-value">{card.value}</span>
            <span className="kpi-delta">{card.delta}</span>
          </div>
        </article>
      ))}
    </section>
  );
}
