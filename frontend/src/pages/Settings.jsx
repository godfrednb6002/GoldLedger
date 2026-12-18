import { useEffect, useState } from 'react';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

const DEFAULT_SETTINGS = {
  shopName: 'GoldLedger',
  currency: 'GHS',
  pricePerPound: '1030',
  weightUnit: 'lbs',
};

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
    saveSettings,
    connectivity,
  } = useWorkspaceData();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const settingsQueued = mutations.some(
    (mutation) => mutation.kind === 'settings.update'
  );

  useEffect(() => {
    if (!sharedSettings) return;
    setSettings({
      shopName: sharedSettings.shopName,
      currency: sharedSettings.currency,
      pricePerPound: String(sharedSettings.pricePerPound),
      weightUnit: sharedSettings.weightUnit,
    });
  }, [sharedSettings]);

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

  const handleExportRecords = () => {
    const header = [
      'Record ID',
      "Worker's Name",
      'Weight (lbs)',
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
        order.weightLbs ?? '-',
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
      worker.weightLbs,
    ]);

    downloadCsv('goldledger-workers.csv', [['Name', 'Total Weight (lbs)'], ...rows]);
  };

  return (
    <main className="dashboard-content settings-page">
      <section className="panel settings-panel" aria-label="Settings">
        <div className="panel-header">
          <h2 className="panel-title">Settings</h2>
        </div>

        <form className="settings-form" onSubmit={handleSave}>
          {error && <p className="auth-notice" role="alert">{error}</p>}
          <div className="settings-section">
            <h3 className="settings-section-title">General</h3>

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
              <span>Default price per pound</span>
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
          </div>

          {isAdmin && (
            <div className="settings-section">
              <h3 className="settings-section-title">Data</h3>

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
            </div>
          )}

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
        </form>
      </section>
    </main>
  );
}
