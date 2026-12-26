export const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const SAMPLE_CAPITAL = 500000;

export const STORAGE_KEY = 'goldledger.weekly-expenses.ledger.v1';

/**
 * TOTAL row presentation:
 *   'week-sums' -> full-week column sums, with AMD carrying the final active balance (default)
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

const NUMERIC_EDITABLE_FIELDS = [
  'weight',
  'pricePerGram',
  'chopOwed',
  'tips',
  'others',
  'weightTaken',
  'refineryReturn',
];

const SAMPLE_DAY_VALUES = [
  { weight: 430, pricePerGram: 900, chopOwed: 4000, tips: 23, others: 0, refineryVisit: 'NO', weightTaken: '', refineryReturn: '' },
  { weight: 408, pricePerGram: 1000, chopOwed: 4030, tips: 20, others: 200, refineryVisit: 'NO', weightTaken: '', refineryReturn: '' },
  { weight: 602, pricePerGram: 1010, chopOwed: 3590, tips: 34, others: 0, refineryVisit: 'NO', weightTaken: '', refineryReturn: '' },
  { weight: 549, pricePerGram: 900, chopOwed: 3850, tips: 16, others: 250, refineryVisit: 'YES', weightTaken: 1440, refineryReturn: 175577 },
  { weight: 354, pricePerGram: 950, chopOwed: 3900, tips: 23, others: 0, refineryVisit: '', weightTaken: '', refineryReturn: '' },
  { weight: 402, pricePerGram: 1000, chopOwed: 4200, tips: 45, others: 0, refineryVisit: '', weightTaken: '', refineryReturn: '' },
  { weight: 389, pricePerGram: 900, chopOwed: 3500, tips: 15, others: 0, refineryVisit: 'YES', weightTaken: 1305, refineryReturn: 154299 },
];

export const createEmptyRow = () => ({
  weight: '',
  pricePerGram: '',
  chopOwed: '',
  tips: '',
  others: '',
  refineryVisit: '',
  weightTaken: '',
  refineryReturn: '',
});

export const createSampleState = () => ({
  capital: SAMPLE_CAPITAL,
  rows: DAY_LABELS.map((_, index) => ({
    ...createEmptyRow(),
    ...SAMPLE_DAY_VALUES[index],
  })),
});

export const createClearedWeek = (capital = SAMPLE_CAPITAL) => ({
  capital,
  rows: DAY_LABELS.map(() => createEmptyRow()),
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

/**
 * Apply a single field edit to a raw row. Refinery fields only apply when the
 * visit is "YES", so switching away from YES clears them.
 */
export const applyRowFieldChange = (row, field, value) => {
  const nextRow = { ...row, [field]: value };
  if (field === 'refineryVisit' && value !== 'YES') {
    nextRow.weightTaken = '';
    nextRow.refineryReturn = '';
  }
  return nextRow;
};

/**
 * Pure ledger engine. Everything below mirrors the spreadsheet formulas:
 *
 * Total Amount Paid = ROUNDDOWN(weight / 8 * pricePerGram, 0)
 * Overall Total     = SUM(amountPaid, others)
 * AMD (MON)         = capital - overallTotal - chopOwed + refineryReturn
 * AMD (TUE-SUN)     = prevAmd - overallTotal - (chopOwed - prevChopOwed) + refineryReturn
 * Grand Total (S13) = lastDayOverallTotal + lastDayAmd + lastDayChopOwed + lastDayTips
 */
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

  // Default mode: full-week column sums for every summed column, while AMD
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
    const source = sourceRows?.[index] ?? createEmptyRow();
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

    // AMD is only displayed when COUNT(weight, chopOwed, others, refineryReturn) > 0.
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

const sanitizeStoredValue = (value) => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value !== 'string') return '';
  const parsed = parseLedgerNumber(value);
  return parsed === null ? '' : String(parsed);
};

const normalizeStoredRow = (rawRow) => {
  if (!rawRow || typeof rawRow !== 'object') return createEmptyRow();
  const refineryVisit =
    rawRow.refineryVisit === 'YES' || rawRow.refineryVisit === 'NO'
      ? rawRow.refineryVisit
      : '';
  const row = {
    ...createEmptyRow(),
    refineryVisit,
  };

  for (const field of NUMERIC_EDITABLE_FIELDS) {
    row[field] = sanitizeStoredValue(rawRow[field]);
  }
  if (refineryVisit !== 'YES') {
    row.weightTaken = '';
    row.refineryReturn = '';
  }
  return row;
};

export const loadLedgerState = () => {
  try {
    if (typeof window === 'undefined') return createSampleState();
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) return createSampleState();
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.rows)) {
      return createSampleState();
    }
    const capital =
      parsed.capital === undefined || parsed.capital === null
        ? SAMPLE_CAPITAL
        : sanitizeStoredValue(parsed.capital);
    return {
      capital,
      rows: DAY_LABELS.map((_, index) => normalizeStoredRow(parsed.rows[index])),
    };
  } catch {
    return createSampleState();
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
