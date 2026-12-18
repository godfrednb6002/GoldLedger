import { useEffect, useState } from 'react';
import { ACTIVITY_BARS, ACTIVITY_DAYS } from '../data/dashboardData.js';

export default function ActivityChart() {
  const [selectedBarIndex, setSelectedBarIndex] = useState(ACTIVITY_BARS.length - 1);
  const [tooltipVisible, setTooltipVisible] = useState(true);

  useEffect(() => {
    setTooltipVisible(true);
    const timer = setTimeout(() => {
      setTooltipVisible(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [selectedBarIndex]);

  const handleBarClick = (index) => {
    setSelectedBarIndex(index);
    setTooltipVisible(true);
  };

  if (ACTIVITY_BARS.length === 0) {
    return (
      <section className="panel activity-panel" aria-label="Activity">
        <div className="panel-header">
          <h2 className="panel-title">Activity</h2>
        </div>
        <p className="empty-state">No activity recorded yet.</p>
      </section>
    );
  }

  return (
    <section className="panel activity-panel" aria-label="Activity">
      <div className="panel-header">
        <h2 className="panel-title">Activity</h2>
      </div>

      <div className="chart-wrapper">
        <div className="y-axis">
          <span>50</span>
          <span>40</span>
          <span>30</span>
          <span>20</span>
          <span>10</span>
          <span>0</span>
        </div>

        <div className="chart-area">
          <div className="bars-container">
            {ACTIVITY_BARS.map((item, index) => {
              const tierClass =
                index < 7
                  ? 'bar--low'
                  : index < ACTIVITY_BARS.length - 1
                  ? 'bar--mid'
                  : 'bar--high';
              const heightPct = Math.max(6, Math.min(100, (item.orders / 50) * 100));

              return (
                <div className="bar-slot" key={`${item.date}-${index}`}>
                  {index === selectedBarIndex && (
                    <div
                      className={`bar-tooltip ${
                        tooltipVisible ? '' : 'bar-tooltip--hidden'
                      }`}
                      style={{ bottom: `calc(${heightPct}% + 6px)` }}
                    >
                      <span className="bar-tooltip-date">{item.date}</span>
                      <span className="bar-tooltip-count">{item.orders} orders</span>
                    </div>
                  )}
                  <div
                    className={`bar ${tierClass}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${item.date}: ${item.orders} orders`}
                    onClick={() => handleBarClick(index)}
                  />
                </div>
              );
            })}
          </div>

          <div className="x-axis">
            {ACTIVITY_DAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="chart-legend">
        <div className="legend-item">
          <span className="legend-dot legend-dot--low" />
          <span>Previous week</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot legend-dot--mid" />
          <span>Current week</span>
        </div>
        <div className="legend-item">
          <span className="legend-dot legend-dot--high" />
          <span>Today</span>
        </div>
      </div>
    </section>
  );
}
