export const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const DEFAULT_CAPITAL = 500000;

export const STORAGE_KEY = 'goldledger.weekly-expenses.ledger.v2';

const GRAMS_PER_POUND = 453.592;

/**
 * TOTAL row presentation:
 *   'week-sums' -> full-week column sums, with Balance carrying the final active balance (default)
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
  weeks: {},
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
// Date helpers — the ledger always follows the current local week/day.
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

export const getWeekStartDate = (date = new Date()) => {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
};

export const getWeekKeyForDate = (date = new Date()) => localDateKey(getWeekStartDate(date));

export const getDayIndexForDate = (date = new Date()) => (date.getDay() + 6) % 7;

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

// ---------------------------------------------------------------------------
// Local storage — only capital + refinery fields are local; ledger inputs are
// fetched from the database / settings.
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

const normalizeRefineryRows = (rawRows) =>
  DAY_LABELS.map((_, index) =>
    normalizeRefineryRow(Array.isArray(rawRows) ? rawRows[index] : null)
  );

export const getWeekRefineryRows = (state, weekKey) =>
  normalizeRefineryRows(state?.weeks?.[weekKey]);

export const updateWeekRefinery = (state, weekKey, rows) => ({
  ...state,
  weeks: {
    ...(state?.weeks || {}),
    [weekKey]: normalizeRefineryRows(rows),
  },
});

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
    const weeks = {};
    if (parsed.weeks && typeof parsed.weeks === 'object' && !Array.isArray(parsed.weeks)) {
      for (const [weekKey, rawRows] of Object.entries(parsed.weeks)) {
        weeks[weekKey] = normalizeRefineryRows(rawRows);
      }
    }
    return { capital, weeks };
  } catch {
    return createInitialLedgerState();
  }
};

export const saveLedgerState = (state) => {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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

/**
 * Convert the weekly-expenses API response into per-day source rows and merge
 * them with the locally saved refinery fields for the active week.
 */
export const buildSourceRowsFromApi = (
  apiData,
  refineryRows,
  fallbackPricePerGram = 0
) => {
  const entryByDay = new Map();
  for (const entry of apiData?.entries || []) {
    const dayIndex = Number(entry?.dayIndex);
    if (Number.isInteger(dayIndex) && dayIndex >= 0 && dayIndex <= 6) {
      entryByDay.set(dayIndex, entry);
    }
  }

  const apiPrice = parseLedgerNumber(apiData?.pricePerGram);
  const fallbackPrice = parseLedgerNumber(fallbackPricePerGram) ?? 0;

  return DAY_LABELS.map((_, index) => {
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
export const buildFallbackEntriesFromRecords = (records, weekStartKey, pricePerGramInput) => {
  const pricePerGram = parseLedgerNumber(pricePerGramInput) ?? 0;
  const weekStartDate = parseDateKey(weekStartKey);
  const weekEndDate = new Date(weekStartDate);
  weekEndDate.setDate(weekEndDate.getDate() + 7);
  const dayBuckets = new Map();

  for (const record of records || []) {
    const happenedAt = new Date(record?.happenedAt);
    if (Number.isNaN(happenedAt.getTime())) continue;
    if (happenedAt < weekStartDate || happenedAt >= weekEndDate) continue;

    const recordDay = new Date(
      happenedAt.getFullYear(),
      happenedAt.getMonth(),
      happenedAt.getDate()
    );
    const dayIndex = Math.floor(
      (recordDay.getTime() - weekStartDate.getTime()) / (24 * 60 * 60 * 1000)
    );
    if (dayIndex < 0 || dayIndex > 6) continue;

    if (!dayBuckets.has(dayIndex)) {
      dayBuckets.set(dayIndex, {
        weightGrams: 0,
        chopsGiven: 0,
        chopsRepaid: 0,
        chopPaidBack: 0,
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
    bucket.chopsGiven += parseLedgerNumber(amounts.chops_given) ?? 0;
    bucket.chopsRepaid += parseLedgerNumber(amounts.chops_repaid) ?? 0;
    bucket.chopPaidBack += parseLedgerNumber(amounts.chop_paid_back) ?? 0;
    bucket.tips += parseLedgerNumber(amounts.amount_allowed) ?? 0;
    bucket.others += parseLedgerNumber(amounts.other_amount) ?? 0;
  }

  const entries = [];
  for (let dayIndex = 0; dayIndex < DAY_LABELS.length; dayIndex += 1) {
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
      chopOwed: Math.max(0, roundTo(bucket.chopsGiven - bucket.chopsRepaid - bucket.chopPaidBack, 2)),
      tips: roundTo(bucket.tips, 2),
      others: roundTo(bucket.others, 2),
    });
  }

  return { pricePerGram, entries };
};

// ---------------------------------------------------------------------------
// Pure ledger engine — mirrors the spreadsheet formulas.
//
// Total Amount Paid = ROUNDDOWN(weight / 8 * pricePerGram, 0)
// Overall Total     = SUM(amountPaid, others)
// Balance (MON)     = capital - overallTotal - chopOwed + refineryReturn
// Balance (TUE-SUN) = prevBalance - overallTotal - (chopOwed - prevChopOwed) + refineryReturn
// Grand Total (S13) = lastDayOverallTotal + lastDayAmd + lastDayChopOwed + lastDayTips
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
    // Alternate mode: show the final active day's values instead of week sums.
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

  // Default mode: full-week column sums for every summed column, while Balance
  // carries forward the final active day's running balance.
  const totalRow = { ...emptyTotalRow };
  for (const field of TOTAL_SUM_FIELDS) {
    totalRow[field] = computedRows.reduce((sum, row) => sum + (row[field] ?? 0), 0);
  }
  totalRow.amd = lastActiveRow?.amd ?? null;
  return totalRow;
};

export const computeLedger = (capitalInput, sourceRows) => {
  const capital = parseLedgerNumber(capitalInput) ?? 0;
  const computedRows = [];

  for (let index = 0; index < DAY_LABELS.length; index += 1) {
    const source = sourceRows?.[index] ?? {};
    const weight = parseLedgerNumber(source.weight);
    const pricePerGram = parseLedgerNumber(source.pricePerGram);
    const chopOwed = parseLedgerNumber(source.chopOwed);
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

    // Balance is only displayed when COUNT(weight, chopOwed, others, refineryReturn) > 0.
    const isActive =
      weight !== null ||
      chopOwed !== null ||
      others !== null ||
      refineryReturn !== null;

    let amd = null;
    if (isActive) {
      if (index === 0) {
        // MON: =$F$2 - M4 - G4 + S4
        amd = capital - overallTotal - (chopOwed ?? 0) + (refineryReturn ?? 0);
      } else {
        const previousRow = computedRows[index - 1];
        // =O[i-1] - M[i] - (G[i] - G[i-1]) + S[i]
        const prevAmd = previousRow.amd ?? capital;
        const prevChop = previousRow.chopOwed ?? 0;
        const currChop = chopOwed ?? 0;
        amd = prevAmd - overallTotal - (currChop - prevChop) + (refineryReturn ?? 0);
      }
    }

    computedRows.push({
      day: DAY_LABELS[index],
      index,
      weight,
      pricePerGram,
      amountPaid,
      chopOwed,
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

  // Bottom callout (S13): lastDayOverallTotal + lastDayAmd + lastDayChopOwed + lastDayTips
  const grandTotal = lastActiveRow
    ? (lastActiveRow.overallTotal ?? 0) +
      (lastActiveRow.amd ?? 0) +
      (lastActiveRow.chopOwed ?? 0) +
      (lastActiveRow.tips ?? 0)
    : 0;

  return {
    capital,
    rows: computedRows,
    totalRow,
    lastActiveRow,
    grandTotal,
  };
};
