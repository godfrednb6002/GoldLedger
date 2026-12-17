export const KPI_CARDS = [
  {
    id: 'weekly-expense',
    title: 'Total Expense for the week',
    value: 'GHS 4,250.00',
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
    value: 'GHS 176.00',
    delta: '+9 vs yesterday',
    accent: false,
  },
  {
    id: 'chops-paid',
    title: 'Chops paid back',
    value: 'GHS 1,850.00',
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

export const TOP_WORKERS = [
  {
    id: 'issac-bowman',
    initials: 'IB',
    avatarClass: 'avatar-issac',
    name: 'Issac Bowman',
    company: 'AeroSupply Co.',
    weightLbs: 210,
  },
  {
    id: 'adem-barnes',
    initials: 'AB',
    avatarClass: 'avatar-adem',
    name: 'Adem Barnes',
    company: 'TechNova Inc.',
    weightLbs: 185,
  },
  {
    id: 'kwame-mensah',
    initials: 'KM',
    avatarClass: 'avatar-zaina',
    name: 'Kwame Mensah',
    company: 'GoldCoast Logistics',
    weightLbs: 162,
  },
];

export const ORDERS = [
  { id: '#10234', worker: 'Kwame Mensah', time: '09:15 AM', tips: 'GHS 45.00', category: 'chops' },
  { id: '#10452', worker: 'Ama Boateng', time: '10:02 AM', tips: 'GHS 120.00', category: 'chops' },
  { id: '#10419', worker: 'Kofi Owusu', time: '10:40 AM', tips: 'GHS 60.00', category: 'chops' },
  { id: '#10054', worker: 'Abena Adjei', time: '11:18 AM', tips: 'GHS 95.00', category: 'chops' },
  { id: '#10429', worker: 'Yaw Appiah', time: '12:05 PM', tips: 'GHS 150.00', category: 'chops' },
  { id: '#10032', worker: 'Efua Darko', time: '01:22 PM', tips: 'GHS 80.00', category: 'chops' },
  { id: '#10543', worker: 'Kojo Baffour', time: '02:10 PM', tips: 'GHS 55.00', category: 'chops' },
  { id: '#10387', worker: 'Akosua Frimpong', time: '03:45 PM', tips: 'GHS 110.00', category: 'chops' },
  { id: '#10198', worker: 'Nana Asante', time: '04:12 PM', tips: 'GHS 75.00', category: 'payout' },
  { id: '#10009', worker: 'Esi Tetteh', time: '05:00 PM', tips: 'GHS 130.00', category: 'chops-paid' },
];

export const FILTER_TABS = [
  { key: 'all', label: 'All', count: 20 },
  { key: 'payout', label: 'Buy Gold', count: 22 },
  { key: 'chops', label: 'Chops given out', count: 16 },
  { key: 'chops-paid', label: 'Chops paid back', count: 98 },
];

export const PERIODS = ['This week', 'Last week', 'This month'];
