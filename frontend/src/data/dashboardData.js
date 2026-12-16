export const KPI_CARDS = [
  {
    id: 'weekly-expense',
    title: 'Total Expense for the week',
    value: 'GHS 4,250',
    delta: '+2% vs last week',
    accent: true,
  },
  {
    id: 'today-weights',
    title: 'Total weights for today',
    value: '1,298 g',
    delta: '+187 g vs yesterday',
    accent: false,
  },
  {
    id: 'today-chops',
    title: 'Total Chops for today',
    value: 'GHS 176',
    delta: '+9 vs yesterday',
    accent: false,
  },
  {
    id: 'chops-paid',
    title: 'Chops paid',
    value: 'GHS 1,850',
    delta: '+12% vs yesterday',
    accent: false,
  },
];

export const ACTIVITY_BARS = [
  { date: '10 Jun', orders: 12 },
  { date: '11 Jun', orders: 18 },
  { date: '12 Jun', orders: 9 },
  { date: '13 Jun', orders: 22 },
  { date: '14 Jun', orders: 15 },
  { date: '15 Jun', orders: 11 },
  { date: '16 Jun', orders: 19 },
  { date: '17 Jun', orders: 25 },
  { date: '18 Jun', orders: 17 },
  { date: '19 Jun', orders: 31 },
  { date: '20 Jun', orders: 40 },
  { date: '21 Jun', orders: 28 },
  { date: '22 Jun', orders: 34 },
  { date: '23 Jun', orders: 37 },
];

export const ACTIVITY_DAYS = [
  '10 Jun',
  '12 Jun',
  '14 Jun',
  '16 Jun',
  '18 Jun',
  '20 Jun',
  '23 Jun',
];

export const TOP_CUSTOMERS = [
  {
    id: 'adem-barnes',
    initials: 'AB',
    avatarClass: 'avatar-adem',
    name: 'Adem Barnes',
    company: 'TechNova Inc.',
    orders: 185,
  },
  {
    id: 'issac-bowman',
    initials: 'IB',
    avatarClass: 'avatar-issac',
    name: 'Issac Bowman',
    company: 'AeroSupply Co.',
    orders: 210,
  },
];

export const ORDERS = [
  { id: '#10234', address: '47 Maple Ave, Cambridge', expires: '12 Jun', status: 'Picked up', category: 'assigned' },
  { id: '#10452', address: '99 Ocean Rd, Brooklyn, NY', expires: '15 Jun', status: 'In transit', category: 'assigned' },
  { id: '#10419', address: '22 Palm St, San Diego', expires: '13 Jun', status: 'Picked up', category: 'assigned' },
  { id: '#10054', address: '91 2nd Ave, Portland', expires: '15 Jun', status: 'In transit', category: 'assigned' },
  { id: '#10429', address: '21 King Rd, Ottawa', expires: '20 Jun', status: 'In transit', category: 'assigned' },
  { id: '#10032', address: '79 Lakeshore Blvd, Kelowna', expires: '21 Jun', status: 'In transit', category: 'assigned' },
  { id: '#10543', address: '505 Elm St, Austin, TX', expires: '17 Jun', status: 'Picked up', category: 'assigned' },
  { id: '#10387', address: '7 Oxford Rd, Birmingham', expires: '22 Jun', status: 'In transit', category: 'assigned' },
  { id: '#10112', address: '14 Cedar St, Seattle, WA', expires: '18 Jun', status: 'Pending', category: 'pending' },
  { id: '#10198', address: '88 Pinehurst Way, Denver, CO', expires: '19 Jun', status: 'Responded', category: 'responded' },
  { id: '#10009', address: '302 Harbor View, Boston, MA', expires: '11 Jun', status: 'Completed', category: 'completed' },
];

export const FILTER_TABS = [
  { key: 'pending', label: 'Pending', count: 20 },
  { key: 'responded', label: 'Responded', count: 22 },
  { key: 'assigned', label: 'Assigned', count: 16 },
  { key: 'completed', label: 'Completed', count: 98 },
];

export const PERIODS = ['This week', 'Last week', 'This month'];
