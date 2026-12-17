const GOLD_PRICE_API_URL = 'https://data-asg.goldprice.org/dbXRates/GHS';
const TROY_OUNCES_PER_POUND = 14.5833333333;

export const fetchGoldPricePerPound = async (signal) => {
  const response = await fetch(GOLD_PRICE_API_URL, { signal });
  if (!response.ok) {
    throw new Error(`Gold price request failed with status ${response.status}.`);
  }

  const data = await response.json();
  const pricePerTroyOunce = data?.items?.[0]?.xauPrice;
  if (typeof pricePerTroyOunce !== 'number' || !Number.isFinite(pricePerTroyOunce)) {
    throw new Error('Gold price response did not contain a valid GHS price.');
  }

  return pricePerTroyOunce * TROY_OUNCES_PER_POUND;
};
