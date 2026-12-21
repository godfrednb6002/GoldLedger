import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

const GRAMS_PER_POUND = 453.592;

const formatMoney = (amount, currency) => `${currency} ${Number(amount || 0).toFixed(2)}`;

const formatWeight = (lbs, unit) => {
  if (unit === 'g') {
    return `${Math.round(Number(lbs || 0) * GRAMS_PER_POUND).toLocaleString()} g`;
  }
  return `${Number(lbs || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })} lbs`;
};

export default function Analysis() {
  const { records, settings } = useWorkspaceData();
  const currency = (settings?.currency || 'GHS').trim() || 'GHS';
  const weightUnit = settings?.weightUnit || 'g';

  const todayKey = new Date().toDateString();
  const startOfWeek = new Date();
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7));

  const todayRecords = records.filter(
    (record) => new Date(record.happenedAt).toDateString() === todayKey
  );
  const weekRecords = records.filter((record) => new Date(record.happenedAt) >= startOfWeek);

  const weeklyExpense = weekRecords.reduce(
    (total, record) =>
      total + Number(record.amounts?.amount_paid || 0) + Number(record.amounts?.other_amount || 0),
    0
  );
  const todayExpense = todayRecords.reduce(
    (total, record) =>
      total + Number(record.amounts?.amount_paid || 0) + Number(record.amounts?.other_amount || 0),
    0
  );
  const todayWeightLbs = todayRecords.reduce(
    (total, record) => total + Number(record.weightLbs || 0),
    0
  );
  const todayChops = todayRecords.reduce(
    (total, record) => total + Number(record.amounts?.chops_given || 0),
    0
  );
  const chopsPaidBack = todayRecords.reduce(
    (total, record) =>
      total +
      Number(record.amounts?.chops_repaid || 0) +
      Number(record.amounts?.chop_paid_back || 0),
    0
  );
  const chopsNotPaid = Math.max(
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
  const tipsForDay = todayRecords.reduce(
    (total, record) => total + Number(record.amounts?.amount_allowed || 0),
    0
  );

  const cards = [
    {
      id: 'weekly-expense',
      title: 'Total Expense for the week',
      value: formatMoney(weeklyExpense, currency),
      delta: `${weekRecords.length} records this week`,
      accent: true,
    },
    {
      id: 'today-expense',
      title: 'Daily expenses',
      value: formatMoney(todayExpense, currency),
      delta: `${todayRecords.length} records today`,
      accent: false,
    },
    {
      id: 'today-weights',
      title: 'Total weights for today',
      value: formatWeight(todayWeightLbs, weightUnit),
      delta: `${todayRecords.length} records today`,
      accent: false,
    },
    {
      id: 'today-chops',
      title: 'Total Chops for today',
      value: formatMoney(todayChops, currency),
      delta: `${todayRecords.length} records today`,
      accent: false,
    },
    {
      id: 'chops-paid',
      title: 'Chops paid back',
      value: formatMoney(chopsPaidBack, currency),
      delta: `${todayRecords.length} records today`,
      accent: false,
    },
    {
      id: 'chops-not-paid',
      title: 'Chops not paid',
      value: formatMoney(chopsNotPaid, currency),
      delta: 'Outstanding balance',
      accent: false,
    },
    {
      id: 'tips-today',
      title: 'Tips for the day',
      value: formatMoney(tipsForDay, currency),
      delta: `${todayRecords.length} records today`,
      accent: false,
    },
  ];

  return (
    <main className="dashboard-content">
      <section className="analysis-page" aria-label="Analysis">
        <div className="analysis-page-header">
          <h2 className="panel-title">Analysis</h2>
          <p className="analysis-page-subtitle">Overview of today&apos;s and weekly performance.</p>
        </div>

        <div className="kpi-grid analysis-kpi-grid">
          {cards.map((card) => (
            <article
              className={`kpi-card${card.accent ? ' kpi-card--accent' : ''}`}
              key={card.id}
              aria-label={card.title}
            >
              <div className="kpi-card-top">
                <p className="kpi-title">{card.title}</p>
              </div>

              <p className="kpi-value">{card.value}</p>

              <div className="kpi-delta">
                <span className="kpi-delta-icon" aria-hidden="true">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                  </svg>
                </span>
                <span className="kpi-delta-text">{card.delta}</span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
