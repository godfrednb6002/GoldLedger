const RECORDS_STORAGE_KEY = 'goldledger-records';
const WORKER_STATUS_STORAGE_KEY = 'goldledger-worker-statuses';
const WORKERS_STORAGE_KEY = 'goldledger-workers';
const DEMO_DATA_RESET_KEY = 'goldledger-demo-data-reset-v1';

export const clearPreviousDemoData = () => {
  if (localStorage.getItem(DEMO_DATA_RESET_KEY) === 'complete') return;

  localStorage.removeItem(RECORDS_STORAGE_KEY);
  localStorage.removeItem(WORKERS_STORAGE_KEY);
  localStorage.removeItem(WORKER_STATUS_STORAGE_KEY);
  localStorage.setItem(DEMO_DATA_RESET_KEY, 'complete');
};

export const loadRecords = () => {
  clearPreviousDemoData();
  const savedRecords = localStorage.getItem(RECORDS_STORAGE_KEY);
  if (savedRecords === null) return [];

  const records = JSON.parse(savedRecords);
  if (!Array.isArray(records)) {
    throw new Error('Saved records must be an array.');
  }
  return records;
};

export const saveRecords = (records) => {
  localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
};

const parseRecordDate = (record) => {
  if (typeof record.happenedAt === 'string') {
    const happenedAt = new Date(record.happenedAt);
    if (Number.isFinite(happenedAt.getTime())) return happenedAt;
  }

  const dateTime = record.dateTime || record.time;
  if (typeof dateTime !== 'string') return null;

  const match = dateTime.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i
  );
  if (!match) return null;

  const [, day, month, year, hour, minute, meridiem] = match;
  const parsedHour = hour
    ? meridiem
      ? (Number(hour) % 12) + (meridiem.toUpperCase() === 'PM' ? 12 : 0)
      : Number(hour)
    : 0;
  const date = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    parsedHour,
    Number(minute || 0)
  );
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return null;
  }
  return date;
};

export const getLatestRecordDate = (workerName, records) => {
  const normalizedName = workerName.trim().toLowerCase();
  return records.reduce((latest, record) => {
    if (record.worker?.trim().toLowerCase() !== normalizedName) return latest;
    const recordDate = parseRecordDate(record);
    return recordDate && (!latest || recordDate > latest) ? recordDate : latest;
  }, null);
};

export const hasRecentActivity = (date, now = new Date()) => {
  if (!date) return false;
  const elapsed = now.getTime() - date.getTime();
  return elapsed >= 0 && elapsed < 7 * 24 * 60 * 60 * 1000;
};
