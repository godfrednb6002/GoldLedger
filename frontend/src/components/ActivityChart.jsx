import { useEffect, useState } from 'react';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

export default function ActivityChart() {
  const { records } = useWorkspaceData();
  const [selectedBarIndex, setSelectedBarIndex] = useState(13);
  const [tooltipVisible, setTooltipVisible] = useState(true);

  const bars = Array.from({ length: 14 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (13 - index));
    const key = date.toDateString();
    const weightLbs = records.reduce((total, record) => {
      const recordDate = new Date(record.happenedAt);
      return recordDate.toDateString() === key
        ? total + Number(record.weightLbs || 0)
        : total;
    }, 0);
    return {
      date,
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      grams: Math.round(weightLbs * 453.592),
    };
  });
  const maxGrams = Math.max(0, ...bars.map((bar) => bar.grams));
  const axisMaximum = Math.max(5, Math.ceil(maxGrams / 5) * 5);
  const axisLabels = Array.from({ length: 6 }, (_, index) =>
    Math.round(axisMaximum * (5 - index) / 5)
  );
  const hasWeightRecords = bars.some((bar) => bar.grams > 0);

  useEffect(() => {
    setTooltipVisible(true);
    const timer = setTimeout(() => {
      setTooltipVisible(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [selectedBarIndex]);

  useEffect(() => {
    setSelectedBarIndex(13);
  }, [records]);

  const handleBarClick = (index) => {
    setSelectedBarIndex(index);
    setTooltipVisible(true);
  };

  return (
    <section className="panel activity-panel" aria-label="Activity">
      <div className="panel-header">
        <h2 className="panel-title">Recorded weight (g)</h2>
      </div>
      {!hasWeightRecords && <p className="empty-state">No weight has been recorded yet.</p>}

      <div className="chart-wrapper">
        <div className="y-axis">
          {axisLabels.map((label, index) => (
            <span key={`${label}-${index}`}>{label.toLocaleString()}</span>
          ))}
        </div>

        <div className="chart-area">
          <div className="bars-container">
            {bars.map((item, index) => {
              const tierClass =
                index < 7
                  ? 'bar--low'
                  : index < bars.length - 1
                  ? 'bar--mid'
                  : 'bar--high';
              const heightPct = item.grams > 0
                ? Math.max(4, Math.min(100, (item.grams / axisMaximum) * 100))
                : 0;

              return (
                <div className="bar-slot" key={`${item.date.toDateString()}-${index}`}>
                  {index === selectedBarIndex && (
                    <div
                      className={`bar-tooltip ${
                        tooltipVisible ? '' : 'bar-tooltip--hidden'
                      }`}
                      style={{ bottom: `calc(${heightPct}% + 6px)` }}
                    >
                      <span className="bar-tooltip-date">
                        {item.date.toLocaleDateString()}
                      </span>
                      <span className="bar-tooltip-count">{item.grams.toLocaleString()} g</span>
                    </div>
                  )}
                  <div
                    className={`bar ${tierClass}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${item.date.toLocaleDateString()}: ${item.grams.toLocaleString()} g`}
                    onClick={() => handleBarClick(index)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') handleBarClick(index);
                    }}
                    aria-label={`${item.date.toLocaleDateString()}: ${item.grams.toLocaleString()} grams recorded`}
                  />
                </div>
              );
            })}
          </div>

          <div className="x-axis">
            {bars.map((day, index) => (
              <span key={`${day.label}-${index}`}>{index % 2 === 0 ? day.label : ''}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="chart-legend">
        <div className="legend-item">
          <span className="legend-dot legend-dot--low" />
          <span>Earlier days</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot legend-dot--mid" />
          <span>Recent days</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot legend-dot--high" />
          <span>Today</span>
        </div>
      </div>
    </section>
  );
}
