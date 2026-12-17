const GOLD_PRICE_API_URL = 'https://api.gold-api.com/price/XAU';
const USD_EXCHANGE_API_URL = 'https://open.er-api.com/v6/latest/USD';
const USD_TO_GHS_CACHE_KEY = 'goldledger-usd-to-ghs-rate';
const TROY_OUNCES_PER_POUND = 14.5833333333;
const GRAMS_PER_POUND = 453;

const loadCachedUsdToGhsRate = () => {
  const cachedValue = localStorage.getItem(USD_TO_GHS_CACHE_KEY);
  if (!cachedValue) return null;

  let cachedRate;
  try {
    cachedRate = JSON.parse(cachedValue);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    localStorage.removeItem(USD_TO_GHS_CACHE_KEY);
    return null;
  }

  if (
    typeof cachedRate.rate === 'number' &&
    Number.isFinite(cachedRate.rate) &&
    cachedRate.rate > 0 &&
    typeof cachedRate.expiresAt === 'number' &&
    cachedRate.expiresAt > Date.now()
  ) {
    return cachedRate.rate;
  }

  localStorage.removeItem(USD_TO_GHS_CACHE_KEY);
  return null;
};

const fetchUsdToGhsRate = async (signal) => {
  const cachedRate = loadCachedUsdToGhsRate();
  if (cachedRate) return cachedRate;

  const response = await fetch(USD_EXCHANGE_API_URL, { signal });
  if (!response.ok) {
    throw new Error(`Exchange rate request failed with status ${response.status}.`);
  }

  const data = await response.json();
  const rate = data?.rates?.GHS;
  if (data?.result !== 'success' || typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error('Exchange rate response did not contain a valid USD to GHS rate.');
  }

  const nextUpdate = Number(data.time_next_update_unix) * 1000;
  const expiresAt = Number.isFinite(nextUpdate) && nextUpdate > Date.now()
    ? nextUpdate
    : Date.now() + 60 * 60 * 1000;
  localStorage.setItem(
    USD_TO_GHS_CACHE_KEY,
    JSON.stringify({ rate, expiresAt })
  );
  return rate;
};

export const fetchGoldPricePerPound = async (signal) => {
  const [goldResponse, usdToGhsRate] = await Promise.all([
    fetch(GOLD_PRICE_API_URL, { signal }),
    fetchUsdToGhsRate(signal),
  ]);
  if (!goldResponse.ok) {
    throw new Error(`Gold price request failed with status ${goldResponse.status}.`);
  }

  const data = await goldResponse.json();
  const pricePerTroyOunceUsd = data?.price;
  if (
    typeof pricePerTroyOunceUsd !== 'number' ||
    !Number.isFinite(pricePerTroyOunceUsd) ||
    pricePerTroyOunceUsd <= 0
  ) {
    throw new Error('Gold price response did not contain a valid USD price.');
  }

  return pricePerTroyOunceUsd * usdToGhsRate * TROY_OUNCES_PER_POUND;
};

export const fetchGoldPricePerGram = async (signal) =>
  (await fetchGoldPricePerPound(signal)) / GRAMS_PER_POUND;
