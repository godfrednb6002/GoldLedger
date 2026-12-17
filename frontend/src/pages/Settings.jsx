import { useState } from 'react';

const DEFAULT_SETTINGS = {
  shopName: 'GoldLedger',
  currency: 'GHS',
  pricePerPound: '1030',
  weightUnit: 'lbs',
  emailNotifications: true,
  dailySummary: false,
};

export default function Settings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);

  const updateField = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const handleSave = (e) => {
    e.preventDefault();
    setSaved(true);
  };

  return (
    <main className="dashboard-content settings-page">
      <section className="panel settings-panel" aria-label="Settings">
        <div className="panel-header">
          <h2 className="panel-title">Settings</h2>
        </div>

        <form className="settings-form" onSubmit={handleSave}>
          <div className="settings-section">
            <h3 className="settings-section-title">General</h3>

            <label className="modal-field">
              <span>Shop name</span>
              <input
                type="text"
                value={settings.shopName}
                onChange={(e) => updateField('shopName', e.target.value)}
              />
            </label>

            <label className="modal-field">
              <span>Currency</span>
              <select
                value={settings.currency}
                onChange={(e) => updateField('currency', e.target.value)}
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
              />
            </label>

            <label className="modal-field">
              <span>Default weight unit</span>
              <select
                value={settings.weightUnit}
                onChange={(e) => updateField('weightUnit', e.target.value)}
              >
                <option value="lbs">lbs</option>
                <option value="g">g</option>
              </select>
            </label>
          </div>

          <div className="settings-section">
            <h3 className="settings-section-title">Notifications</h3>

            <label className="modal-checkbox-row">
              <input
                type="checkbox"
                checked={settings.emailNotifications}
                onChange={(e) =>
                  updateField('emailNotifications', e.target.checked)
                }
              />
              <span>Email notifications</span>
            </label>

            <label className="modal-checkbox-row">
              <input
                type="checkbox"
                checked={settings.dailySummary}
                onChange={(e) => updateField('dailySummary', e.target.checked)}
              />
              <span>Daily summary</span>
            </label>
          </div>

          <div className="settings-actions">
            <button type="submit" className="primary-pill-btn">
              Save settings
            </button>
            {saved && (
              <span className="settings-saved">Settings saved.</span>
            )}
          </div>
        </form>
      </section>
    </main>
  );
}
