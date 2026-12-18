import { useState } from 'react';
import { useWorkspaceData } from '../data/WorkspaceDataContext.jsx';

const formatTime = (timestamp) => new Date(timestamp).toLocaleTimeString([], {
  hour: '2-digit',
  minute: '2-digit',
});

export default function SyncStatusPanel({ onClose }) {
  const {
    connectivity,
    mutations,
    syncEvents,
    conflicts,
    storageError,
    syncNow,
    retryMutation,
    resolveConflict,
    user,
  } = useWorkspaceData();
  const [actionError, setActionError] = useState('');
  const queuedCount = mutations.length;
  const pendingConflicts = conflicts.filter((conflict) => conflict.resolution === 'pending');

  const runAction = async (action, errorMessage) => {
    setActionError('');
    try {
      await action();
    } catch (error) {
      setActionError(`${errorMessage}: ${error.message}`);
    }
  };

  return (
    <section className="sync-panel" aria-label="Synchronization status">
      <header className="sync-panel-header">
        <div>
          <h2>Data sync</h2>
          <p className={`sync-connection sync-connection--${connectivity}`}>
            <span className="sync-status-dot" aria-hidden="true" />
            {connectivity === 'online'
              ? 'Online'
              : connectivity === 'checking'
              ? 'Checking connection'
              : 'Offline'}
          </p>
        </div>
        <button type="button" className="icon-circle-btn" onClick={onClose} aria-label="Close sync status">
          ×
        </button>
      </header>

      {(storageError || actionError) && (
        <p className="sync-error" role="alert">{actionError || storageError}</p>
      )}

      <div className="sync-panel-actions">
        <span>{queuedCount} change{queuedCount === 1 ? '' : 's'} waiting</span>
        <button
          type="button"
          className="secondary-pill-btn"
          onClick={() => void runAction(syncNow, 'Sync failed')}
        >
          Sync now
        </button>
      </div>

      {mutations.length > 0 && (
        <div className="sync-panel-section">
          <h3>Waiting to sync</h3>
          <ul className="sync-item-list">
            {mutations.map((mutation) => (
              <li key={mutation.id}>
                <div>
                  <strong>{mutation.label}</strong>
                  <span className={`sync-item-status sync-item-status--${mutation.status}`}>
                    {mutation.status === 'conflict' ? 'Needs admin review' : mutation.status}
                  </span>
                  {mutation.error && <small className="sync-error">{mutation.error}</small>}
                </div>
                {mutation.status === 'failed' && (
                  <button
                    type="button"
                    className="sync-retry-btn"
                    onClick={() => void runAction(() => retryMutation(mutation.id), 'Retry failed')}
                  >
                    Retry
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {user.role === 'admin' && pendingConflicts.length > 0 && (
        <div className="sync-panel-section">
          <h3>Conflicts to resolve</h3>
          <ul className="sync-item-list">
            {pendingConflicts.map((conflict) => (
              <li className="sync-conflict" key={conflict.id}>
                <div>
                  <strong>
                    {conflict.entityType === 'settings'
                      ? 'Shop settings'
                      : `Worker status (${conflict.entityId.slice(0, 8)})`}
                  </strong>
                  <small>Proposed: {JSON.stringify(conflict.proposedValue)}</small>
                  <small>Current: {JSON.stringify(conflict.serverValue)}</small>
                </div>
                <div className="sync-conflict-actions">
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    onClick={() => void runAction(
                      () => resolveConflict(conflict.id, 'keep_server'),
                      'Could not resolve conflict'
                    )}
                  >
                    Keep current
                  </button>
                  <button
                    type="button"
                    className="primary-pill-btn"
                    onClick={() => void runAction(
                      () => resolveConflict(conflict.id, 'apply_proposed'),
                      'Could not resolve conflict'
                    )}
                  >
                    Apply proposed
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="sync-panel-section">
        <h3>Recently synced</h3>
        {syncEvents.length === 0 ? (
          <p className="sync-empty">No recent sync activity.</p>
        ) : (
          <ul className="sync-item-list">
            {syncEvents.map((event) => (
              <li key={event.id}>
                <strong>{event.label}</strong>
                <span className="sync-item-time">{formatTime(event.completedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
