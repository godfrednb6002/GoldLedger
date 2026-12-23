import { useState } from 'react';
import { ChevronDownIcon, SearchIcon } from '../components/Icons.jsx';
import { apiRequest } from '../data/api.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

export default function Accounts() {
  const {
    accounts,
    isReady,
    storageError,
    refreshFromServer,
    deactivateAccount,
    updateAccountName,
    deleteAccount,
    user,
  } = useWorkspaceData();
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyAccountId, setBusyAccountId] = useState('');
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [accountName, setAccountName] = useState('');
  const [error, setError] = useState('');

  const pendingUsers = accounts.filter((account) => account.status === 'pending');
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredAccounts = normalizedQuery
    ? accounts.filter((account) =>
        (account.name || '').toLowerCase().includes(normalizedQuery)
      )
    : accounts;

  const handleApprove = async (userId) => {
    setBusyAccountId(userId);
    setError('');
    try {
      await apiRequest(`/api/accounts/${userId}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved' }),
      });
      await refreshFromServer();
    } catch (requestError) {
      setError(`Could not approve this account: ${requestError.message}`);
    } finally {
      setBusyAccountId('');
    }
  };

  const handleDeactivate = async (account) => {
    if (!window.confirm(
      `Deactivate ${account.name || account.email}? They will lose access immediately, but their profile and history will remain.`
    )) return;
    setBusyAccountId(account.id);
    setError('');
    try {
      await deactivateAccount(account.id);
      setSelectedAccount(null);
    } catch (requestError) {
      setError(`Could not deactivate this account: ${requestError.message}`);
    } finally {
      setBusyAccountId('');
    }
  };

  const handleDelete = async (account) => {
    if (!window.confirm(
      `Permanently delete ${account.name || account.email}'s profile? This cannot be undone. Their business history will be retained.`
    )) return;
    setBusyAccountId(account.id);
    setError('');
    try {
      await deleteAccount(account.id);
      setSelectedAccount(null);
    } catch (requestError) {
      setError(`Could not delete this account: ${requestError.message}`);
    } finally {
      setBusyAccountId('');
    }
  };

  const openAccountDetails = (account) => {
    setSelectedAccount(account);
    setAccountName(account.name || '');
    setError('');
  };

  const handleSaveName = async (event) => {
    event.preventDefault();
    setBusyAccountId(selectedAccount.id);
    setError('');
    try {
      const name = accountName.trim();
      await updateAccountName(selectedAccount.id, name);
      setSelectedAccount((account) => account && ({ ...account, name }));
    } catch (requestError) {
      setError(`Could not update this account name: ${requestError.message}`);
    } finally {
      setBusyAccountId('');
    }
  };

  return (
    <>
      <section className="panel settings-card settings-card--accounts" aria-label="Accounts">
        <div className="accounts-toolbar">
          <button
            type="button"
            className="accounts-toggle"
            aria-expanded={isExpanded}
            aria-controls="settings-accounts-body"
            onClick={() => setIsExpanded((open) => !open)}
          >
            <span className="accounts-toggle-text">
              <span className="settings-section-title" id="settings-accounts-title">Accounts</span>
              <span className="accounts-subtitle">
                Approve sign-ups, deactivate access, and manage retained profiles.
              </span>
            </span>
            <span className="accounts-toggle-icon" aria-hidden="true">
              <ChevronDownIcon />
            </span>
          </button>
          <span className="accounts-pending-count">
            {pendingUsers.length} pending
          </span>
        </div>

        {isExpanded && (
          <div className="accounts-body" id="settings-accounts-body">
            {error && <p className="auth-notice" role="alert">{error}</p>}
            {storageError && <p className="auth-notice" role="alert">{storageError}</p>}

            <div className="accounts-search-row">
              <div className="records-search-wrap accounts-search-wrap">
                <SearchIcon />
                <input
                  type="text"
                  className="records-search-input accounts-search-input"
                  placeholder="Search account names"
                  aria-label="Search accounts by name"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                />
              </div>
            </div>

            <div className="orders-table-wrap accounts-table-wrap">
              <table className="orders-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Deactivated</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {!isReady ? (
                    <tr>
                      <td colSpan={6} className="empty-state">Loading accounts...</td>
                    </tr>
                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-state">No accounts found.</td>
                    </tr>
                  ) : filteredAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-state">No accounts match your search.</td>
                    </tr>
                  ) : (
                    filteredAccounts.map((account) => (
                      <tr
                        key={account.id}
                        className="account-row"
                        tabIndex={0}
                        aria-label={`View account details for ${account.name || account.email}`}
                        onClick={() => openAccountDetails(account)}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            (event.key === 'Enter' || event.key === ' ')
                          ) {
                            event.preventDefault();
                            openAccountDetails(account);
                          }
                        }}
                      >
                        <td>{account.name}</td>
                        <td>{account.email}</td>
                        <td>{account.role}</td>
                        <td>{account.deactivatedAt ? new Date(account.deactivatedAt).toLocaleDateString() : '-'}</td>
                        <td>
                          <span className={`status-pill account-status--${account.status}`}>
                            {account.status}
                          </span>
                        </td>
                        <td onClick={(event) => event.stopPropagation()}>
                          {account.status === 'pending' && (
                            <button
                              type="button"
                              className="primary-pill-btn accounts-approve-btn"
                              disabled={busyAccountId === account.id}
                              onClick={() => void handleApprove(account.id)}
                            >
                              {busyAccountId === account.id ? 'Approving...' : 'Approve'}
                            </button>
                          )}
                          {account.status !== 'deactivated' &&
                            account.id !== user.id && (
                              <button
                                type="button"
                                className="secondary-pill-btn"
                                disabled={busyAccountId === account.id}
                                onClick={() => void handleDeactivate(account)}
                              >
                                Deactivate
                              </button>
                            )}
                          {account.status === 'deactivated' && (
                            <button
                              type="button"
                              className="secondary-pill-btn"
                              disabled={!account.canDeletePermanently || busyAccountId === account.id}
                              title={!account.canDeletePermanently ? 'Available after 30 days deactivated' : ''}
                              onClick={() => void handleDelete(account)}
                            >
                              {busyAccountId === account.id
                                ? 'Deleting...'
                                : account.canDeletePermanently
                                ? 'Delete profile'
                                : 'Retained for 30 days'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {selectedAccount && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Account details for ${selectedAccount.name || selectedAccount.email}`}
          onClick={() => setSelectedAccount(null)}
        >
          <section className="modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">Account Details</h3>
              <button
                type="button"
                className="icon-circle-btn"
                onClick={() => setSelectedAccount(null)}
                aria-label="Close account details"
              >
                ×
              </button>
            </div>
            <form className="modal-form" onSubmit={handleSaveName}>
              {error && <p className="auth-notice" role="alert">{error}</p>}
              <label className="modal-field">
                <span>Account name</span>
                <input
                  type="text"
                  value={accountName}
                  onChange={(event) => setAccountName(event.target.value)}
                  maxLength={120}
                  required
                />
              </label>
              <p className="account-detail-meta">
                {selectedAccount.email} · {selectedAccount.role} · {selectedAccount.status}
              </p>
              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-pill-btn"
                  onClick={() => setSelectedAccount(null)}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="primary-pill-btn"
                  disabled={
                    busyAccountId === selectedAccount.id ||
                    accountName.trim() === selectedAccount.name
                  }
                >
                  {busyAccountId === selectedAccount.id ? 'Saving...' : 'Save name'}
                </button>
              </div>
            </form>

            <div className="account-detail-actions">
              {selectedAccount.status !== 'deactivated' &&
                selectedAccount.id !== user.id && (
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    disabled={busyAccountId === selectedAccount.id}
                    onClick={() => void handleDeactivate(selectedAccount)}
                  >
                    Deactivate account
                  </button>
                )}
              {selectedAccount.id !== user.id && (
                <button
                  type="button"
                  className="danger-pill-btn"
                  disabled={!selectedAccount.canDeletePermanently || busyAccountId === selectedAccount.id}
                  title={
                    selectedAccount.status !== 'deactivated'
                      ? 'Deactivate the account first; permanent deletion is available after 30 days.'
                      : !selectedAccount.canDeletePermanently
                      ? 'Available after 30 days deactivated'
                      : ''
                  }
                  onClick={() => void handleDelete(selectedAccount)}
                >
                  {selectedAccount.canDeletePermanently
                    ? 'Delete account profile'
                    : selectedAccount.status === 'deactivated'
                    ? 'Delete available after 30 days'
                    : 'Deactivate before deleting'}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
