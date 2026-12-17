import { useEffect, useState } from 'react';
import { fetchGoldPricePerPound } from '../data/goldPrice.js';

const PRICE_REFRESH_INTERVAL = 5 * 60 * 1000;
const LIVE_PRICE_DIVISOR = 453;

export default function Topbar({ title = 'Dashboard', user }) {
  const [goldPrice, setGoldPrice] = useState(null);
  const [priceStatus, setPriceStatus] = useState('loading');
  const [priceError, setPriceError] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const updateGoldPrice = async () => {
      try {
        const price = await fetchGoldPricePerPound(controller.signal);
        if (active) {
          setGoldPrice(price);
          setPriceError('');
          setPriceStatus('ready');
        }
      } catch (error) {
        if (active && error.name !== 'AbortError') {
          setPriceError(error.message);
          setPriceStatus('error');
        }
      }
    };

    updateGoldPrice();
    const intervalId = window.setInterval(updateGoldPrice, PRICE_REFRESH_INTERVAL);

    return () => {
      active = false;
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, []);

  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <header className="topbar">
      <h1 className="topbar-title">{title}</h1>

      <div className="topbar-right">
        <div
          className="rate-capsule"
          aria-label="Live gold price in Ghana cedis per pound"
          title={priceError}
        >
          <span className={`live-dot ${priceStatus === 'error' ? 'live-dot--error' : ''}`} aria-hidden="true" />
          <span className="rate-label">Live price:</span>
          <span className="rate-value">
            {priceStatus === 'loading'
              ? 'Loading...'
              : priceStatus === 'error'
              ? 'Unavailable'
              : `GHS ${(goldPrice / LIVE_PRICE_DIVISOR).toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}/Ib`}
          </span>
          <a
            className="rate-attribution"
            href="https://www.exchangerate-api.com"
            target="_blank"
            rel="noreferrer"
          >
            FX by ExchangeRate-API
          </a>
        </div>

        <div className="user-profile">
          <div className="avatar avatar-zaina" aria-hidden="true">{initials}</div>
          <div className="user-meta">
            <span className="user-name">{user.name}</span>
            <span className="user-role">{user.role === 'admin' ? 'Admin' : 'User'}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
