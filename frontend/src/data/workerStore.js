import { clearPreviousDemoData } from './recordStore.js';

const WORKERS_STORAGE_KEY = 'goldledger-workers';

export const loadWorkers = () => {
  clearPreviousDemoData();
  const savedWorkers = localStorage.getItem(WORKERS_STORAGE_KEY);
  if (savedWorkers === null) return [];

  const workers = JSON.parse(savedWorkers);
  if (!Array.isArray(workers)) {
    throw new Error('Saved workers must be an array.');
  }
  return workers;
};

export const saveWorkers = (workers) => {
  localStorage.setItem(WORKERS_STORAGE_KEY, JSON.stringify(workers));
};
