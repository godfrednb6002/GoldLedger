import { useState } from 'react';
import { approveDemoUser, loadUsers } from '../data/authStore.js';

export default function Accounts() {
  const [users, setUsers] = useState(loadUsers);
  const pendingUsers = users.filter(
    (user) => user.role !== 'admin' && user.status === 'pending'
  );

  const handleApprove = (userId) => {
    const updatedUsers = approveDemoUser(userId);
    setUsers(updatedUsers);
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

        <p className="accounts-demo-warning">
          Local demo only: accounts are stored in this browser. Approval is not secure
          against browser-storage changes and is not suitable for real users.
        </p>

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
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="empty-state">No accounts have signed up yet.</td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{new Date(user.createdAt).toLocaleDateString()}</td>
                    <td>
                      <span className={`status-pill account-status--${user.status}`}>
                        {user.role === 'admin' ? 'Admin' : user.status}
                      </span>
                    </td>
                    <td>
                      {user.role !== 'admin' && user.status === 'pending' ? (
                        <button
                          className="primary-pill-btn accounts-approve-btn"
                          onClick={() => handleApprove(user.id)}
                        >
                          Approve
                        </button>
                      ) : (
                        <span className="accounts-no-action">—</span>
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
