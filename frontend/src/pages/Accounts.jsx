import { useEffect, useState } from 'react';
import { apiRequest } from '../data/api.js';

export default function Accounts() {
  const [pendingUsers, setPendingUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isApproving, setIsApproving] = useState('');
  const [error, setError] = useState('');

  const refreshPendingUsers = async () => {
    const result = await apiRequest('/api/accounts/pending');
    setPendingUsers(result.accounts);
  };

  useEffect(() => {
    let active = true;
    apiRequest('/api/accounts/pending')
      .then((result) => {
        if (active) setPendingUsers(result.accounts);
      })
      .catch((requestError) => {
        if (active) setError(`Could not load pending accounts: ${requestError.message}`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleApprove = async (userId) => {
    setIsApproving(userId);
    setError('');
    try {
      await apiRequest(`/api/accounts/${userId}/approval`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved' }),
      });
      setPendingUsers((accounts) => accounts.filter((account) => account.id !== userId));
    } catch (requestError) {
      setError(`Could not approve this account: ${requestError.message}`);
    } finally {
      setIsApproving('');
    }
  };

  return (
    <main className="dashboard-content accounts-page">
      <section className="panel records-page-panel" aria-label="Account approvals">
        <div className="panel-header accounts-toolbar">
          <div>
            <h2 className="panel-title">Accounts</h2>
            <p className="accounts-subtitle">
              Review sign-ups and approve accounts before they can sign in.
            </p>
          </div>
          <span className="accounts-pending-count">
            {pendingUsers.length} pending
          </span>
        </div>

        {error && <p className="auth-notice" role="alert">{error}</p>}

        <div className="orders-table-wrap accounts-table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Signed up</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="empty-state">Loading pending accounts...</td>
                </tr>
              ) : pendingUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty-state">No pending accounts.</td>
                </tr>
              ) : (
                pendingUsers.map((user) => (
                  <tr key={user.id}>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{new Date(user.requestedAt).toLocaleDateString()}</td>
                    <td>
                      <span className={`status-pill account-status--${user.status}`}>
                        {user.status}
                      </span>
                    </td>
                    <td>
                      <button
                        className="primary-pill-btn accounts-approve-btn"
                        disabled={isApproving === user.id}
                        onClick={() => void handleApprove(user.id)}
                      >
                        {isApproving === user.id ? 'Approving...' : 'Approve'}
                      </button>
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
