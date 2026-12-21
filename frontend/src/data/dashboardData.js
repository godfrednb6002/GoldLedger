export const KPI_CARDS = [
  {
    id: 'weekly-expense',
    title: 'Total Expense for the week',
    value: 'GHS 0.00',
    delta: 'No records yet',
    accent: true,
  },
  {
    id: 'today-expense',
    title: 'Daily expenses',
    value: 'GHS 0.00',
    delta: 'No records yet',
    accent: false,
  },
  {
    id: 'today-weights',
    title: 'Total weights for today',
    value: '0 g',
    delta: 'No records yet',
    accent: false,
  },
  {
    id: 'today-chops',
    title: 'Total Chops for today',
    value: 'GHS 0.00',
    delta: 'No records yet',
    accent: false,
  },
  {
    id: 'chops-paid',
    title: 'Chops paid back',
    value: 'GHS 0.00',
    delta: 'No records yet',
    accent: false,
  },
];

export const ACTIVITY_BARS = [];
export const ACTIVITY_DAYS = [];
export const TOP_WORKERS = [];
export const ORDERS = [];

export const FILTER_TABS = [
  { key: 'all', label: 'All', count: 0 },
  { key: 'chops', label: 'Chops given out', count: 0 },
  { key: 'chops-paid', label: 'Chops paid back', count: 0 },
  { key: 'payout', label: 'Buy Gold', count: 0 },
  { key: 'other', label: 'Other', count: 0 },
];

export const hasChopPaidBack = (record) =>
  Number(record?.amounts?.chop_paid_back ?? record?.chopPaidBack ?? 0) > 0;

export const matchesRecordFilter = (record, filter) => {
  if (filter === 'all') return true;
  if (filter === 'chops-paid') {
    return record.category === 'chops-paid' || hasChopPaidBack(record);
  }
  return record.category === filter;
};

export const PERIODS = ['This week', 'Last week', 'This month'];
