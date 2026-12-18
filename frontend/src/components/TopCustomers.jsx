import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import { ArrowUpRightIcon } from './Icons.jsx';

const GRAMS_PER_POUND = 453.592;

export default function TopCustomers({ weightUnit }) {
  const { workers } = useWorkspaceData();
  const topWorkers = [...workers]
    .sort((left, right) => right.weightLbs - left.weightLbs)
    .slice(0, 6);

  return (
    <section className="panel customers-panel" aria-label="Top Workers">
      <div className="panel-header">
        <h2 className="panel-title">Top Workers</h2>
      </div>

      <div className="customers-grid">
        {topWorkers.length === 0 ? (
          <p className="empty-state">No workers added yet.</p>
        ) : topWorkers.map((worker) => {
          const weightValue =
            weightUnit === 'g'
              ? Math.round(worker.weightLbs * GRAMS_PER_POUND).toLocaleString()
              : worker.weightLbs.toLocaleString();

          return (
            <article className="customer-card" key={worker.id}>
              <div className="customer-info">
                <div className={`avatar ${worker.avatarClass}`} aria-hidden="true">
                  {worker.initials}
                </div>
                <div>
                  <div className="customer-name">{worker.name}</div>
                  <div className="customer-company">{worker.recordsCount} records</div>
                </div>
              </div>
              <div className="customer-footer">
                <div className="customer-orders">
                  <span className="customer-count">{weightValue}</span>
                  <span className="customer-unit">{weightUnit}</span>
                </div>
                <button className="arrow-btn" aria-label={`View ${worker.name} details`}>
                  <ArrowUpRightIcon />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
