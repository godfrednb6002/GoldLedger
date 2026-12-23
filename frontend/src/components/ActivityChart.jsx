import { useEffect, useState } from 'react';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

const DAYS_IN_WINDOW = 14;

const formatShortDate = (date) =>
  date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export default function ActivityChart() {
  const { records } = useWorkspaceData();
  const [activeBarIndex, setActiveBarIndex] = useState(null);

  const bars = Array.from({ length: DAYS_IN_WINDOW }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (DAYS_IN_WINDOW - 1 - index));
    const key = date.toDateString();
    const weightLbs = records.reduce((total, record) => {
      const recordDate = new Date(record.happenedAt);
      return recordDate.toDateString() === key
        ? total + Number(record.weightLbs || 0)
        : total;
    }, 0);
    return {
      date,
      grams: Math.round(weightLbs * 453.592),
      isToday: index === DAYS_IN_WINDOW - 1,
    };
  });

  const maxGrams = Math.max(0, ...bars.map((bar) => bar.grams));
  const lastBarIndex = bars.length - 1;

  useEffect(() => {
    setActiveBarIndex(null);
  }, [records]);

  const handleBarSelect = (index) => {
    setActiveBarIndex((current) => (current === index ? null : index));
  };

  return (
    <section className="panel activity-panel" aria-label="Recorded weight in grams">
      <div className="panel-header">
        <h2 className="panel-title">Recorded weight (g)</h2>
      </div>

      <div className="activity-chart">
        <div className="activity-bars" role="group" aria-label="Daily recorded weight">
          {bars.map((item, index) => {
            const heightPct = maxGrams > 0 && item.grams > 0
              ? Math.min(100, (item.grams / maxGrams) * 100)
              : 0;
            const dateLabel = formatShortDate(item.date);
            const tooltipLabel = `${dateLabel} · ${item.grams.toLocaleString()} g`;

            return (
              <div
                className={`activity-bar-slot ${
                  activeBarIndex === index ? 'activity-bar-slot--active' : ''
                }`}
                key={`${item.date.toDateString()}-${index}`}
              >
                <span
                  className="activity-bar-tooltip"
                  style={{ bottom: `calc(${heightPct}% + 8px)` }}
                >
                  {tooltipLabel}
                </span>
                <button
                  type="button"
                  className={`activity-bar ${
                    index === lastBarIndex ? 'activity-bar--today' : ''
                  } ${item.grams === 0 ? 'activity-bar--empty' : ''}`}
                  style={{ height: `${heightPct}%` }}
                  title={tooltipLabel}
                  aria-label={`${dateLabel}${item.isToday ? ' (Today)' : ''}: ${item.grams.toLocaleString()} grams`}
                  aria-pressed={activeBarIndex === index}
                  onClick={() => handleBarSelect(index)}
                />
              </div>
            );
          })}
        </div>

        <div className="activity-axis" aria-hidden="true">
          <span>{formatShortDate(bars[0].date)}</span>
          <span>Today</span>
        </div>
      </div>
    </section>
  );
}
