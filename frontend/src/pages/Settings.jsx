import { useEffect, useState } from 'react';
import Accounts from './Accounts.jsx';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';
import { EyeIcon, EyeOffIcon } from '../components/Icons.jsx';

const DEFAULT_SETTINGS = {
  shopName: 'GoldLedger',
  currency: 'GHS',
  pricePerPound: '1030',
  weightUnit: 'g',
  capital: '0',
};

const GRAMS_PER_POUND = 453.592;

const CATEGORY_LABELS = {
  chops: 'Chops given out',
  payout: 'Buy Gold',
  'chops-paid': 'Chops paid back',
};

const escapeCsv = (value) => {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const downloadCsv = (filename, rows) => {
  const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export default function Settings({ isAdmin }) {
  const {
    settings: sharedSettings,
    records,
    workers,
    mutations,
    user,
    saveSettings,
    updateAccountName,
    connectivity,
    hiddenValues,
    toggleHiddenValue,
  } = useWorkspaceData();
  const capitalHidden = Boolean(hiddenValues?.capital);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [profileName, setProfileName] = useState(user.name);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const settingsQueued = mutations.some(
    (mutation) => mutation.kind === 'settings.update'
  );
  const profileNameQueued = mutations.some(
    (mutation) => mutation.kind === 'account.name' &&
      mutation.path === `/api/accounts/${user.id}/name`
  );

  useEffect(() => {
    if (!sharedSettings) return;
    setSettings({
      shopName: sharedSettings.shopName,
      currency: sharedSettings.currency,
      pricePerPound: String(sharedSettings.pricePerPound),
      weightUnit: sharedSettings.weightUnit,
      capital: String(sharedSettings.capital ?? 0),
    });
  }, [sharedSettings]);

  useEffect(() => {
    setProfileName(user.name);
  }, [user.name]);

  const updateField = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      await saveSettings(settings);
      setSaved(true);
    } catch (saveError) {
      setError(`Could not save settings: ${saveError.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveProfile = async () => {
    setError('');
    setIsSavingProfile(true);
    try {
      await updateAccountName(user.id, profileName);
      setProfileSaved(true);
    } catch (saveError) {
      setError(`Could not update your account name: ${saveError.message}`);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleExportRecords = () => {
    const formatExportWeight = (weightLbs) => settings.weightUnit === 'g'
      ? Math.round(Number(weightLbs) * GRAMS_PER_POUND * 100) / 100
      : weightLbs;
    const header = [
      'Record ID',
      "Worker's Name",
      `Weight (${settings.weightUnit})`,
      'Category',
      'Amount paid (GHS)',
      'Tips (GHS)',
      'Total (GHS)',
      'Date & Time',
    ];
    const rows = records.map((order) => {
      const amountPaid = Number(order.amountPaid ?? 0);
      const tips = order.tips === null || order.tips === undefined
        ? '-'
        : Number(order.tips);
      return [
        order.id,
        order.worker,
        order.weightLbs === null || order.weightLbs === undefined
          ? '-'
          : formatExportWeight(order.weightLbs),
        CATEGORY_LABELS[order.category] || order.category,
        amountPaid,
        tips,
        amountPaid + (typeof tips === 'number' ? tips : 0),
        order.dateTime || order.time || '-',
      ];
    });

    downloadCsv('goldledger-records.csv', [header, ...rows]);
  };

  const handleExportWorkers = () => {
    const rows = workers.map((worker) => [
      worker.name,
      settings.weightUnit === 'g'
        ? Math.round(worker.weightLbs * GRAMS_PER_POUND * 100) / 100
        : worker.weightLbs,
    ]);

    downloadCsv(
      'goldledger-workers.csv',
      [['Name', `Total Weight (${settings.weightUnit})`], ...rows]
    );
  };

  return (
    <main className="dashboard-content settings-page">
      <div className="settings-page-header">
        <h2 className="panel-title">Settings</h2>
      </div>

      <form className="settings-form" onSubmit={handleSave}>
        {error && <p className="auth-notice" role="alert">{error}</p>}
        <section className="panel settings-card settings-card--account" aria-labelledby="settings-account-title">
          <h3 className="settings-section-title" id="settings-account-title">Your account</h3>
          <label className="modal-field">
            <span>Your name</span>
            <input
              type="text"
              value={profileName}
              onChange={(event) => {
                setProfileName(event.target.value);
                setProfileSaved(false);
              }}
              maxLength={120}
              required
            />
          </label>
          <div className="settings-actions">
            <button
              type="button"
              className="primary-pill-btn"
              onClick={() => void handleSaveProfile()}
              disabled={
                isSavingProfile ||
                !profileName.trim() ||
                profileName.trim() === user.name
              }
            >
              {isSavingProfile ? 'Saving...' : 'Save name'}
            </button>
            {profileSaved && (
              <span className="settings-saved">
                {connectivity === 'offline'
                  ? 'Saved offline; will sync when online.'
                  : profileNameQueued
                  ? 'Name saved locally; sync pending.'
                  : 'Name saved.'}
              </span>
            )}
          </div>
        </section>

        <section className="panel settings-card settings-card--general" aria-labelledby="settings-general-title">
          <h3 className="settings-section-title" id="settings-general-title">General</h3>

          <label className="modal-field">
            <span>Shop name</span>
            <input
              type="text"
              value={settings.shopName}
              onChange={(e) => updateField('shopName', e.target.value)}
              maxLength={120}
              disabled={!isAdmin}
              aria-describedby={!isAdmin ? 'shop-name-permission' : undefined}
            />
            {!isAdmin && (
              <span className="field-hint" id="shop-name-permission">
                Only admins can edit the shop name.
              </span>
            )}
          </label>

          <label className="modal-field">
            <span>Currency</span>
            <select
              value={settings.currency}
              onChange={(e) => updateField('currency', e.target.value)}
              disabled={!isAdmin}
            >
              <option value="GHS">GHS (Cedi)</option>
              <option value="USD">USD (Dollar)</option>
            </select>
          </label>

          <label className="modal-field">
            <span>Default price per gram</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={settings.pricePerPound}
              onChange={(e) => updateField('pricePerPound', e.target.value)}
              disabled={!isAdmin}
            />
          </label>

          <label className="modal-field">
            <span>Default weight unit</span>
            <select
              value={settings.weightUnit}
              onChange={(e) => updateField('weightUnit', e.target.value)}
              disabled={!isAdmin}
            >
              <option value="lbs">lbs</option>
              <option value="g">g</option>
            </select>
          </label>

          <label className="modal-field">
            <span className="modal-label-row">
              <span>Capital</span>
              <button
                type="button"
                className="inline-visibility-btn"
                aria-label={capitalHidden ? 'Show capital' : 'Hide capital'}
                title={capitalHidden ? 'Show capital' : 'Hide capital'}
                aria-pressed={capitalHidden}
                onClick={(event) => {
                  event.preventDefault();
                  toggleHiddenValue('capital');
                }}
              >
                {capitalHidden ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </span>
            <input
              type={capitalHidden ? 'password' : 'number'}
              inputMode="decimal"
              autoComplete="off"
              step={capitalHidden ? undefined : '0.01'}
              min={capitalHidden ? undefined : '0'}
              value={settings.capital}
              onChange={(e) => updateField('capital', e.target.value)}
              disabled={!isAdmin}
              required
            />
            <span className="field-hint">
              Fixed working capital used on the Analysis page. Change it here only when needed.
            </span>
          </label>

          {isAdmin && (
            <div className="settings-actions">
              <button type="submit" className="primary-pill-btn" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save settings'}
              </button>
              {saved && (
                <span className="settings-saved">
                  {connectivity === 'offline'
                    ? 'Saved offline; will sync when online.'
                    : settingsQueued
                    ? 'Saved locally; sync pending.'
                    : 'Settings saved.'}
                </span>
              )}
            </div>
          )}
        </section>

        {isAdmin && (
          <section className="panel settings-card settings-card--data" aria-labelledby="settings-data-title">
            <h3 className="settings-section-title" id="settings-data-title">Data</h3>

            <p className="csv-hint">
              Download your data as a CSV file.
            </p>

            <div className="settings-actions">
              <button
                type="button"
                className="secondary-pill-btn"
                onClick={handleExportRecords}
              >
                Export records CSV
              </button>
              <button
                type="button"
                className="secondary-pill-btn"
                onClick={handleExportWorkers}
              >
                Export workers CSV
              </button>
            </div>
          </section>
        )}
      </form>

      {isAdmin && <Accounts />}
    </main>
  );
}
