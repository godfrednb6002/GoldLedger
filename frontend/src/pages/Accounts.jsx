import { useState } from 'react';
import { apiRequest } from '../data/api.js';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

export default function Accounts() {
  const { accounts, isReady, storageError, refreshFromServer, deactivateAccount, deleteAccount, user } = useWorkspaceData();
  const [busyAccountId, setBusyAccountId] = useState('');
  const [error, setError] = useState('');

  const pendingUsers = accounts.filter((account) => account.status === 'pending');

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
    } catch (requestError) {
      setError(`Could not delete this account: ${requestError.message}`);
    } finally {
      setBusyAccountId('');
    }
  };

  return (
    <main className="dashboard-content accounts-page">
      <section className="panel records-page-panel" aria-label="Account approvals">
        <div className="panel-header accounts-toolbar">
          <div>
            <h2 className="panel-title">Accounts</h2>
            <p className="accounts-subtitle">
              Approve sign-ups, deactivate access, and manage retained profiles.
            </p>
          </div>
          <span className="accounts-pending-count">
            {pendingUsers.length} pending
          </span>
        </div>

        {error && <p className="auth-notice" role="alert">{error}</p>}
        {storageError && <p className="auth-notice" role="alert">{storageError}</p>}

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
              ) : (
                accounts.map((account) => (
                  <tr key={account.id}>
                    <td>{account.name}</td>
                    <td>{account.email}</td>
                    <td>{account.role}</td>
                    <td>{account.deactivatedAt ? new Date(account.deactivatedAt).toLocaleDateString() : '-'}</td>
                    <td>
                      <span className={`status-pill account-status--${account.status}`}>
                        {account.status}
                      </span>
                    </td>
                    <td>
                      {account.status === 'pending' && (
                        <button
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
                            className="secondary-pill-btn"
                            disabled={busyAccountId === account.id}
                            onClick={() => void handleDeactivate(account)}
                          >
                            Deactivate
                          </button>
                        )}
                      {account.status === 'deactivated' && (
                        <button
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
      </section>
    </main>
  );
}
