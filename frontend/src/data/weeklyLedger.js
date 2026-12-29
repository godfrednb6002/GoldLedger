export const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const DEFAULT_CAPITAL = 500000;

export const STORAGE_KEY = 'goldledger.weekly-expenses.ledger.v2';

const GRAMS_PER_POUND = 453.592;
const MAX_CYCLE_DAYS = 366;

/**
 * TOTAL row presentation:
 *   'week-sums' -> full-cycle column sums, with Balance and Total Chop Owed carrying
 *                  their current running balances (default)
 *   'last-day'  -> mirror only the final active day's values in the TOTAL row
 * Change this constant (or pass a mode to buildTotalRow) to switch behaviours.
 */
export const TOTAL_ROW_MODE = 'week-sums';

export const TOTAL_SUM_FIELDS = [
  'weight',
  'amountPaid',
  'chopOwed',
  'tips',
  'others',
  'overallTotal',
  'weightTaken',
  'refineryReturn',
];

export const createEmptyRefineryRow = () => ({
  refineryVisit: '',
  weightTaken: '',
  refineryReturn: '',
});

export const createEmptyRefineryRows = () =>
  DAY_LABELS.map(() => createEmptyRefineryRow());

export const createInitialLedgerState = () => ({
  capital: DEFAULT_CAPITAL,
  cycleStart: getWeekKeyForDate(new Date()),
  refineryDays: {},
  pendingClear: null,
});

/**
 * Parse a ledger cell into a number or null (empty). Accepts numbers and
 * strings that may contain thousand separators.
 */
export const parseLedgerNumber = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const normalized = String(value).replace(/,/g, '').trim();
  if (normalized === '') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

export const formatLedgerNumber = (value, maximumFractionDigits = 2) => {
  const parsed = typeof value === 'number' ? value : parseLedgerNumber(value);
  if (parsed === null) return '';
  return parsed.toLocaleString('en-US', { maximumFractionDigits });
};

/** Format an editable value for its resting (unfocused) display. */
export const formatEditableValue = (value) => {
  const parsed = parseLedgerNumber(value);
  if (parsed === null) return '';
  return parsed.toLocaleString('en-US', { maximumFractionDigits: 4 });
};

/** Keep only characters that can belong to a single decimal number while typing. */
export const sanitizeNumericInput = (raw) => {
  const text = String(raw ?? '').replace(/,/g, '');
  let negative = false;
  let cleaned = '';

  for (const character of text) {
    if (character === '-') {
      if (cleaned === '' && !negative) negative = true;
    } else if (character >= '0' && character <= '9') {
      cleaned += character;
    } else if (character === '.' && !cleaned.includes('.')) {
      cleaned += character;
    }
  }

  return `${negative ? '-' : ''}${cleaned}`;
};

// ---------------------------------------------------------------------------
// Date helpers — the ledger follows a continuous refinery cycle, not only the
// Monday–Sunday calendar week.
// ---------------------------------------------------------------------------
export const localDateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseDateKey = (key) => {
  const [year, month, day] = String(key).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

export const isValidDateKey = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseDateKey(value);
  return !Number.isNaN(date.getTime()) && localDateKey(date) === value;
};

export const addDaysToDateKey = (key, days) => {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
};

const dateKeyToUtcMs = (key) => {
  const [year, month, day] = String(key).split('-').map(Number);
  return Date.UTC(year, (month || 1) - 1, day || 1);
};

export const getWeekStartDate = (date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

export const getWeekKeyForDate = (date = new Date()) => localDateKey(getWeekStartDate(date));

export const getDayIndexForDate = (date = new Date()) => (date.getDay() + 6) % 7;

export const getDayLabelForDateKey = (dateKey) => {
  const date = parseDateKey(dateKey);
  if (Number.isNaN(date.getTime())) return '';
  return DAY_LABELS[getDayIndexForDate(date)];
};

/** Move a Monday-based week key by a number of whole weeks. */
export const shiftWeekKey = (weekKey, weekOffset) => {
  const date = parseDateKey(weekKey);
  date.setDate(date.getDate() + weekOffset * 7);
  return localDateKey(date);
};

/** Most recent previous week keys, newest first. */
export const getPreviousWeekKeys = (weekKey, count = 12) =>
  Array.from({ length: count }, (_, index) => shiftWeekKey(weekKey, -(index + 1)));

export const formatWeekRange = (weekKey) => {
  const start = parseDateKey(weekKey);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  return `${formatter.format(start)} – ${formatter.format(end)}, ${end.getFullYear()}`;
};

export const formatCycleRange = (startKey, endKey) => {
  if (!isValidDateKey(startKey)) return '';
  const finalKey = isValidDateKey(endKey) ? endKey : startKey;
  const start = parseDateKey(startKey);
  const end = parseDateKey(finalKey);
  const formatter = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  if (startKey === finalKey) return `${formatter.format(start)}, ${start.getFullYear()}`;
  return `${formatter.format(start)} – ${formatter.format(end)}, ${end.getFullYear()}`;
};

export const formatDateKeyShort = (dateKey) => {
  const date = parseDateKey(dateKey);
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
};

/**
 * Build the visible rows of the active cycle. The cycle always shows at least
 * seven days and keeps growing past Sunday until a refinery clear starts a new
 * cycle. Nothing is cleared automatically on Monday.
 */
export const getCycleDateKeys = (cycleStartKey, todayKey) => {
  const safeToday = isValidDateKey(todayKey) ? todayKey : localDateKey(new Date());
  const startKey = isValidDateKey(cycleStartKey) ? cycleStartKey : safeToday;
  const minimumEnd = addDaysToDateKey(startKey, 6);
  const endKey = safeToday > minimumEnd ? safeToday : minimumEnd;
  const dates = [];
  let cursor = startKey;
  while (cursor <= endKey && dates.length < MAX_CYCLE_DAYS) {
    dates.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
  }
  return dates;
};

// ---------------------------------------------------------------------------
// Local storage — capital, cycle position, refinery fields, and pending clear
// prompts are local. Ledger inputs are fetched from the database / settings.
// ---------------------------------------------------------------------------
const sanitizeStoredValue = (value) => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value !== 'string') return '';
  const parsed = parseLedgerNumber(value);
  return parsed === null ? '' : String(parsed);
};

const normalizeRefineryRow = (rawRow) => {
  const rawVisit = rawRow && typeof rawRow === 'object' ? rawRow.refineryVisit : '';
  const refineryVisit = rawVisit === 'YES' || rawVisit === 'NO' ? rawVisit : '';
  return {
    refineryVisit,
    weightTaken: refineryVisit === 'YES' ? sanitizeStoredValue(rawRow.weightTaken) : '',
    refineryReturn: refineryVisit === 'YES' ? sanitizeStoredValue(rawRow.refineryReturn) : '',
  };
};

export const getRefineryForDate = (state, dateKey) =>
  normalizeRefineryRow(state?.refineryDays?.[dateKey]);

export const getCycleRefineryRows = (state, dateKeys) =>
  (dateKeys || []).map((dateKey) => getRefineryForDate(state, dateKey));

export const updateRefineryDay = (state, dateKey, row) => ({
  ...state,
  refineryDays: {
    ...(state?.refineryDays || {}),
    [dateKey]: normalizeRefineryRow(row),
  },
});

export const clearRefineryInputsForDates = (state, dateKeys) => {
  const nextDays = { ...(state?.refineryDays || {}) };
  for (const dateKey of dateKeys || []) {
    delete nextDays[dateKey];
  }
  return { ...state, refineryDays: nextDays };
};

export const findLastRefineryVisitBefore = (state, dateKey) => {
  const visits = Object.entries(state?.refineryDays || {})
    .filter(([key, row]) => key < dateKey && normalizeRefineryRow(row).refineryVisit === 'YES')
    .map(([key]) => key)
    .sort();
  return visits.length ? visits[visits.length - 1] : null;
};

export const scheduleAutoClear = (state, visitDateKey, todayKey) => {
  const nextDay = addDaysToDateKey(visitDateKey, 1);
  const executeOn = nextDay <= todayKey ? addDaysToDateKey(todayKey, 1) : nextDay;
  return {
    ...state,
    pendingClear: { visitDate: visitDateKey, executeOn },
  };
};

export const cancelPendingClear = (state) => ({
  ...state,
  pendingClear: null,
});

export const applyPendingClear = (state) => {
  if (!state?.pendingClear?.visitDate) return state;
  return {
    ...state,
    cycleStart: state.pendingClear.visitDate,
    pendingClear: null,
  };
};

const normalizePendingClear = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  if (!isValidDateKey(raw.visitDate) || !isValidDateKey(raw.executeOn)) return null;
  return { visitDate: raw.visitDate, executeOn: raw.executeOn };
};

export const loadLedgerState = () => {
  try {
    if (typeof window === 'undefined') return createInitialLedgerState();
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return createInitialLedgerState();
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return createInitialLedgerState();
    const capital =
      parsed.capital === undefined || parsed.capital === null
        ? DEFAULT_CAPITAL
        : sanitizeStoredValue(parsed.capital);
    const refineryDays = {};
    if (
      parsed.refineryDays &&
      typeof parsed.refineryDays === 'object' &&
      !Array.isArray(parsed.refineryDays)
    ) {
      for (const [dateKey, rawRow] of Object.entries(parsed.refineryDays)) {
        if (!isValidDateKey(dateKey)) continue;
        refineryDays[dateKey] = normalizeRefineryRow(rawRow);
      }
    }
    // Migrate the old per-week refinery rows into per-date storage.
    if (parsed.weeks && typeof parsed.weeks === 'object' && !Array.isArray(parsed.weeks)) {
      for (const [weekKey, rawRows] of Object.entries(parsed.weeks)) {
        if (!isValidDateKey(weekKey) || !Array.isArray(rawRows)) continue;
        rawRows.forEach((rawRow, index) => {
          if (index < 0 || index > 6) return;
          const dateKey = addDaysToDateKey(weekKey, index);
          if (!refineryDays[dateKey]) {
            refineryDays[dateKey] = normalizeRefineryRow(rawRow);
          }
        });
      }
    }
    const todayKey = localDateKey(new Date());
    const cycleStart = isValidDateKey(parsed.cycleStart)
      ? parsed.cycleStart
      : getWeekKeyForDate(new Date());
    return {
      capital,
      cycleStart,
      refineryDays,
      pendingClear: normalizePendingClear(parsed.pendingClear),
      todayKey,
    };
  } catch {
    return createInitialLedgerState();
  }
};

export const saveLedgerState = (state) => {
  try {
    if (typeof window === 'undefined') return;
    const { capital, cycleStart, refineryDays, pendingClear } = state || {};
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ capital, cycleStart, refineryDays, pendingClear })
    );
  } catch {
    // Storage may be unavailable (private mode / quota); the ledger still works in memory.
  }
};

export const applyRowFieldChange = (row, field, value) => {
  const nextRow = { ...row, [field]: value };
  if (field === 'refineryVisit' && value !== 'YES') {
    nextRow.weightTaken = '';
    nextRow.refineryReturn = '';
  }
  return nextRow;
};

// ---------------------------------------------------------------------------
// Database input adapters
// ---------------------------------------------------------------------------
const roundTo = (value, decimals) => {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
};

const getRecordDateKey = (record) => {
  const happenedAt = new Date(record?.happenedAt);
  if (Number.isNaN(happenedAt.getTime())) return null;
  return localDateKey(happenedAt);
};

const getRecordChopDelta = (record) => {
  const amounts = record?.amounts || {};
  return (
    (parseLedgerNumber(amounts.chops_given) ?? 0) -
    (parseLedgerNumber(amounts.chops_repaid) ?? 0) -
    (parseLedgerNumber(amounts.chop_paid_back) ?? 0)
  );
};

/**
 * Fallback for the refinery weight endpoint: sum all payout weights from the
 * first record after the previous refinery visit through the current visit.
 */
export const computeWeightFromRecords = (records, afterDateKey, throughDateKey) => {
  let totalGrams = 0;
  for (const record of records || []) {
    if (record?.category !== 'payout') continue;
    const dateKey = getRecordDateKey(record);
    if (!dateKey) continue;
    if (afterDateKey && dateKey <= afterDateKey) continue;
    if (throughDateKey && dateKey > throughDateKey) continue;
    totalGrams += (parseLedgerNumber(record.weightLbs) ?? 0) * GRAMS_PER_POUND;
  }
  return roundTo(totalGrams, 4);
};

export const computeOpeningChopOwedFromRecords = (records, startDateKey) => {
  let total = 0;
  for (const record of records || []) {
    const dateKey = getRecordDateKey(record);
    if (!dateKey || dateKey >= startDateKey) continue;
    total += getRecordChopDelta(record);
  }
  return Math.max(0, roundTo(total, 2));
};

/**
 * Convert the weekly-expenses API response into per-day source rows and merge
 * them with the locally saved refinery fields for the active cycle.
 */
export const buildSourceRowsFromApi = (
  apiData,
  refineryRows,
  fallbackPricePerGram = 0
) => {
  const entryByDay = new Map();
  let maxDayIndex = -1;
  for (const entry of apiData?.entries || []) {
    const dayIndex = Number(entry?.dayIndex);
    if (Number.isInteger(dayIndex) && dayIndex >= 0 && dayIndex <= 365) {
      entryByDay.set(dayIndex, entry);
      if (dayIndex > maxDayIndex) maxDayIndex = dayIndex;
    }
  }

  const apiPrice = parseLedgerNumber(apiData?.pricePerGram);
  const fallbackPrice = parseLedgerNumber(fallbackPricePerGram) ?? 0;
  const dayCount = Math.max(
    maxDayIndex + 1,
    refineryRows?.length || 0,
    DAY_LABELS.length
  );

  return Array.from({ length: dayCount }, (_, index) => {
    const entry = entryByDay.get(index);
    const refinery = refineryRows?.[index] ?? createEmptyRefineryRow();
    return {
      weight: parseLedgerNumber(entry?.weight),
      pricePerGram: parseLedgerNumber(entry?.pricePerGram) ?? apiPrice ?? fallbackPrice,
      chopOwed: parseLedgerNumber(entry?.chopOwed),
      tips: parseLedgerNumber(entry?.tips),
      others: parseLedgerNumber(entry?.others),
      refineryVisit: refinery.refineryVisit,
      weightTaken: refinery.weightTaken,
      refineryReturn: refinery.refineryReturn,
    };
  });
};

/**
 * Offline fallback: rebuild the same daily database totals from the workspace
 * records already cached by WorkspaceDataContext.
 */
export const buildFallbackEntriesForRange = (
  records,
  startDateKey,
  dayCount,
  pricePerGramInput
) => {
  const safeStartKey = isValidDateKey(startDateKey)
    ? startDateKey
    : localDateKey(new Date());
  const safeDayCount = Math.max(1, Math.min(MAX_CYCLE_DAYS, Number(dayCount) || 7));
  const pricePerGram = parseLedgerNumber(pricePerGramInput) ?? 0;
  const startMs = dateKeyToUtcMs(safeStartKey);
  const dayBuckets = new Map();

  for (const record of records || []) {
    const recordKey = getRecordDateKey(record);
    if (!recordKey) continue;
    const dayIndex = Math.floor((dateKeyToUtcMs(recordKey) - startMs) / (24 * 60 * 60 * 1000));
    if (dayIndex < 0 || dayIndex >= safeDayCount) continue;

    if (!dayBuckets.has(dayIndex)) {
      dayBuckets.set(dayIndex, {
        hasRecords: true,
        weightGrams: 0,
        chopChange: 0,
        tips: 0,
        others: 0,
      });
    }
    const bucket = dayBuckets.get(dayIndex);
    const amounts = record?.amounts || {};

    if (record.category === 'payout') {
      const weightLbs = parseLedgerNumber(record.weightLbs) ?? 0;
      bucket.weightGrams += weightLbs * GRAMS_PER_POUND;
    }
    bucket.chopChange += getRecordChopDelta(record);
    bucket.tips += parseLedgerNumber(amounts.amount_allowed) ?? 0;
    bucket.others += parseLedgerNumber(amounts.other_amount) ?? 0;
  }

  const entries = [];
  for (let dayIndex = 0; dayIndex < safeDayCount; dayIndex += 1) {
    const bucket = dayBuckets.get(dayIndex);
    if (!bucket) {
      entries.push({
        dayIndex,
        weight: null,
        pricePerGram,
        chopOwed: null,
        tips: null,
        others: null,
      });
      continue;
    }
    entries.push({
      dayIndex,
      weight: roundTo(bucket.weightGrams, 4),
      pricePerGram,
      chopOwed: roundTo(bucket.chopChange, 2),
      tips: roundTo(bucket.tips, 2),
      others: roundTo(bucket.others, 2),
    });
  }

  return {
    pricePerGram,
    openingChopOwed: computeOpeningChopOwedFromRecords(records, safeStartKey),
    entries,
  };
};

export const buildFallbackEntriesFromRecords = (records, weekStartKey, pricePerGramInput) =>
  buildFallbackEntriesForRange(records, weekStartKey, DAY_LABELS.length, pricePerGramInput);

// ---------------------------------------------------------------------------
// Pure ledger engine — mirrors the spreadsheet formulas.
//
// Total Amount Paid = ROUNDDOWN(weight / 8 * pricePerGram, 0)
// Overall Total     = SUM(amountPaid, others)
// Total Chop Owed   = running balance: previous balance + new chops - chops paid
// Balance (first active) = capital - overallTotal - chopBalanceChange + refineryReturn
// Balance (later active) = prevBalance - overallTotal - chopBalanceChange + refineryReturn
// Grand Total (S13)  = lastDayOverallTotal + lastDayAmd + lastDayChopOwed + lastDayTips
// ---------------------------------------------------------------------------
export const buildTotalRow = (computedRows, mode = TOTAL_ROW_MODE) => {
  const lastActiveRow = [...computedRows].reverse().find((row) => row.amd !== null) ?? null;

  const emptyTotalRow = {
    day: 'TOTAL',
    weight: 0,
    pricePerGram: null,
    amountPaid: 0,
    chopOwed: 0,
    tips: 0,
    others: 0,
    overallTotal: 0,
    amd: lastActiveRow?.amd ?? null,
    refineryVisit: '',
    weightTaken: 0,
    refineryReturn: 0,
  };

  if (mode === 'last-day') {
    // Alternate mode: show the final active day's values instead of cycle sums.
    if (!lastActiveRow) {
      return {
        ...emptyTotalRow,
        weight: null,
        amountPaid: null,
        chopOwed: null,
        tips: null,
        others: null,
        overallTotal: null,
        weightTaken: null,
        refineryReturn: null,
      };
    }
    return {
      day: 'TOTAL',
      weight: lastActiveRow.weight,
      pricePerGram: null,
      amountPaid: lastActiveRow.amountPaid,
      chopOwed: lastActiveRow.chopOwed,
      tips: lastActiveRow.tips,
      others: lastActiveRow.others,
      overallTotal: lastActiveRow.overallTotal,
      amd: lastActiveRow.amd,
      refineryVisit: '',
      weightTaken: lastActiveRow.weightTaken,
      refineryReturn: lastActiveRow.refineryReturn,
    };
  }

  // Default mode: full-cycle column sums for additive columns, while Balance
  // and Total Chop Owed carry the current running balances.
  const totalRow = { ...emptyTotalRow };
  for (const field of TOTAL_SUM_FIELDS) {
    if (field === 'chopOwed') continue;
    totalRow[field] = computedRows.reduce((sum, row) => sum + (row[field] ?? 0), 0);
  }
  totalRow.chopOwed = lastActiveRow ? lastActiveRow.chopOwed ?? 0 : 0;
  totalRow.amd = lastActiveRow?.amd ?? null;
  return totalRow;
};

export const computeLedger = (capitalInput, sourceRows, options = {}) => {
  const capital = parseLedgerNumber(capitalInput) ?? 0;
  const openingChopOwed = Math.max(
    0,
    parseLedgerNumber(options.openingChopOwed) ?? 0
  );
  const computedRows = [];
  let runningChop = openingChopOwed;
  let lastAmd = null;

  for (let index = 0; index < (sourceRows?.length || 0); index += 1) {
    const source = sourceRows?.[index] ?? {};
    const weight = parseLedgerNumber(source.weight);
    const pricePerGram = parseLedgerNumber(source.pricePerGram);
    const chopChange = parseLedgerNumber(source.chopOwed);
    const tips = parseLedgerNumber(source.tips);
    const others = parseLedgerNumber(source.others);
    const weightTaken = parseLedgerNumber(source.weightTaken);
    const refineryReturn = parseLedgerNumber(source.refineryReturn);
    const refineryVisit =
      source.refineryVisit === 'YES' || source.refineryVisit === 'NO'
        ? source.refineryVisit
        : '';

    // Total Amount Paid: ROUNDDOWN(weight / 8 * pricePerGram, 0), or empty
    // unless both weight and price per gram are present.
    const amountPaid =
      weight === null || pricePerGram === null
        ? null
        : Math.floor((weight / 8) * pricePerGram);

    // Overall Total: SUM(amountPaid, others), treating empty values as 0.
    const overallTotal = (amountPaid ?? 0) + (others ?? 0);

    // A day participates when any database/refinery value is present.
    const isActive =
      weight !== null ||
      chopChange !== null ||
      others !== null ||
      refineryReturn !== null;

    const previousChopBalance = runningChop;
    if (isActive && chopChange !== null) {
      runningChop = Math.max(0, roundTo(previousChopBalance + chopChange, 2));
    }
    const chopOwed = isActive ? runningChop : null;
    const chopBalanceChange = runningChop - previousChopBalance;

    let amd = null;
    if (isActive) {
      if (lastAmd === null) {
        amd = capital - overallTotal - chopBalanceChange + (refineryReturn ?? 0);
      } else {
        amd = lastAmd - overallTotal - chopBalanceChange + (refineryReturn ?? 0);
      }
      lastAmd = amd;
    }

    computedRows.push({
      day: options.dayLabels?.[index] ?? DAY_LABELS[index % DAY_LABELS.length],
      index,
      weight,
      pricePerGram,
      amountPaid,
      chopOwed,
      chopChange,
      tips,
      others,
      overallTotal,
      amd,
      refineryVisit,
      weightTaken,
      refineryReturn,
      isActive,
    });
  }

  const lastActiveRow = [...computedRows].reverse().find((row) => row.amd !== null) ?? null;
  const totalRow = buildTotalRow(computedRows, TOTAL_ROW_MODE);
  totalRow.chopOwed =
    TOTAL_ROW_MODE === 'last-day'
      ? (lastActiveRow?.chopOwed ?? null)
      : runningChop;

  // Bottom callout (S13): lastDayOverallTotal + lastDayAmd + lastDayChopOwed + lastDayTips
  const grandTotal = lastActiveRow
    ? (lastActiveRow.overallTotal ?? 0) +
      (lastActiveRow.amd ?? 0) +
      (lastActiveRow.chopOwed ?? 0) +
      (lastActiveRow.tips ?? 0)
    : 0;

  return {
    capital,
    openingChopOwed,
    rows: computedRows,
    totalRow,
    lastActiveRow,
    grandTotal,
  };
};
