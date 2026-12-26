import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { apiRequest, checkApiHealth } from './api.js';
import {
  deleteMutation,
  clearCachedUser,
  loadCachedUser,
  loadMutations,
  loadSnapshot,
  loadSyncEvents,
  saveCachedUser,
  saveMutation,
  saveSnapshot,
  saveSnapshotAndDeleteMutation,
  saveSnapshotAndMutation,
  saveSyncEvent,
} from './offlineDb.js';

const WorkspaceDataContext = createContext(null);
const EMPTY_DATA = {
  settings: null,
  workers: [],
  records: [],
  accounts: [],
  conflicts: [],
};
const STATUS_LABELS = {
  active: 'Active',
  on_leave: 'On Leave',
  stopped_working: 'Stopped Working',
  not_active: 'Not Active',
};
const STATUS_CODES = Object.fromEntries(
  Object.entries(STATUS_LABELS).map(([code, label]) => [label, code])
);
const CATEGORY_AMOUNT = {
  chops: 'chops_given',
  'chops-paid': 'chops_repaid',
  other: 'other_amount',
};

const newId = () => crypto.randomUUID();

const VISIBILITY_STORAGE_KEY = 'goldledger.visibility.v1';
const DEFAULT_HIDDEN_VALUES = { capital: false, weeklyExpenses: false };

const loadHiddenValues = () => {
  try {
    if (typeof window === 'undefined') return { ...DEFAULT_HIDDEN_VALUES };
    const stored = window.localStorage.getItem(VISIBILITY_STORAGE_KEY);
    if (!stored) return { ...DEFAULT_HIDDEN_VALUES };
    const parsed = JSON.parse(stored);
    return {
      capital: Boolean(parsed?.capital),
      weeklyExpenses: Boolean(parsed?.weeklyExpenses),
    };
  } catch {
    return { ...DEFAULT_HIDDEN_VALUES };
  }
};

const saveHiddenValues = (hiddenValues) => {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(VISIBILITY_STORAGE_KEY, JSON.stringify(hiddenValues));
  } catch {
    // Visibility preferences are non-critical; keep working in memory.
  }
};

const initialsFor = (name) =>
  name.split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase();

const formatDateTime = (value) => {
  const date = new Date(value);
  return `${date.toLocaleDateString('en-GB')} ${date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
};

const mapSettings = (settings) => settings && ({
  shopName: settings.shop_name ?? settings.shopName,
  currency: (settings.currency_code ?? settings.currencyCode ?? 'GHS').trim(),
  weightUnit: settings.default_weight_unit ?? settings.defaultWeightUnit ?? 'g',
  pricePerPound: Number(settings.default_price_per_pound ?? settings.defaultPricePerPound ?? 0),
  capital: Number(settings.capital ?? 0),
  updatedAt: settings.updated_at ?? settings.updatedAt ?? null,
});

const mapWorker = (worker) => ({
  ...worker,
  initials: initialsFor(worker.name),
  avatarClass: 'avatar-adem',
  weightLbs: Number(worker.weightLbs || 0),
  chopOwned: Number(worker.chopBalance ?? worker.chopOwned ?? 0),
  recordsCount: Number(worker.recordsCount || 0),
  status: STATUS_LABELS[worker.status] || worker.status || 'Active',
  statusOverridden: Boolean(worker.statusOverridden ?? worker.status_overridden),
  statusVersion: worker.statusVersion || worker.createdAt,
});

const mapRecord = (record) => {
  const amounts = Object.fromEntries(
    Object.entries(record.amounts || {}).map(([type, value]) => [type, Number(value)])
  );
  const categoryAmount = CATEGORY_AMOUNT[record.category];
  const happenedAt = record.happenedAt || new Date().toISOString();
  return {
    ...record,
    displayId: `#${String(record.id).slice(0, 8)}`,
    workerId: record.worker?.id ?? record.workerId ?? null,
    worker: record.worker?.name ?? record.workerName ?? record.worker ?? '',
    happenedAt,
    dateTime: formatDateTime(happenedAt),
    amounts,
    weightLbs: record.weightLbs === null || record.weightLbs === undefined
      ? null
      : Number(record.weightLbs),
    pricePerPound: record.pricePerPound === null || record.pricePerPound === undefined
      ? null
      : Number(record.pricePerPound),
    amountPaid: Number(amounts.amount_paid ?? amounts[categoryAmount] ?? 0),
    tips: amounts.amount_allowed === undefined ? null : amounts.amount_allowed,
    chopPaidBack: Number(amounts.chop_paid_back || 0),
    purpose: record.purpose ?? null,
  };
};

const applyRecordToWorker = (worker, record) => {
  if (worker.id !== record.workerId) return worker;
  const balanceChange =
    Number(record.amounts.chops_given || 0) -
    Number(record.amounts.chops_repaid || 0) -
    Number(record.amounts.chop_paid_back || 0);
  return {
    ...worker,
    recordsCount: worker.recordsCount + 1,
    weightLbs: worker.weightLbs + Number(record.weightLbs || 0),
    chopOwned: worker.chopOwned + balanceChange,
    ...(!worker.statusOverridden
      ? { status: 'Active', statusVersion: record.happenedAt }
      : {}),
    lastRecordAt: record.happenedAt,
  };
};

const removeRecordFromWorker = (worker, record, remainingRecords) => {
  if (worker.id !== record.workerId) return worker;
  const balanceChange =
    Number(record.amounts.chops_given || 0) -
    Number(record.amounts.chops_repaid || 0) -
    Number(record.amounts.chop_paid_back || 0);
  const latestRecord = remainingRecords
    .filter((item) => item.workerId === worker.id)
    .reduce((latest, item) =>
      !latest || new Date(item.happenedAt) > new Date(latest.happenedAt) ? item : latest
    , null);
  const lastActivity = latestRecord?.happenedAt || worker.createdAt;
  const activeWithinWeek =
    Date.now() - new Date(lastActivity).getTime() < 7 * 24 * 60 * 60 * 1000;

  return {
    ...worker,
    recordsCount: Math.max(0, worker.recordsCount - 1),
    weightLbs: Math.max(0, worker.weightLbs - Number(record.weightLbs || 0)),
    chopOwned: worker.chopOwned - balanceChange,
    ...(!worker.statusOverridden
      ? {
          status: activeWithinWeek ? 'Active' : 'Not Active',
          statusVersion: lastActivity,
        }
      : {}),
  };
};

export const WorkspaceDataProvider = ({ user, onUserUpdate, children }) => {
  const [data, setData] = useState(EMPTY_DATA);
  const [mutations, setMutations] = useState([]);
  const [syncEvents, setSyncEvents] = useState([]);
  const [connectivity, setConnectivity] = useState('checking');
  const [isReady, setIsReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [hiddenValues, setHiddenValues] = useState(loadHiddenValues);
  const dataRef = useRef(data);
  const mutationsRef = useRef(mutations);
  const syncLockRef = useRef(false);
  const syncNowRef = useRef(() => Promise.resolve());
  const isMountedRef = useRef(true);
  const userId = user.id;

  useEffect(() => {
    saveHiddenValues(hiddenValues);
  }, [hiddenValues]);

  const toggleHiddenValue = useCallback((key) => {
    if (!(key in DEFAULT_HIDDEN_VALUES)) return;
    setHiddenValues((previous) => ({ ...previous, [key]: !previous[key] }));
  }, []);

  useEffect(() => {
    const themeConnectivity = connectivity === 'checking'
      ? (navigator.onLine ? 'online' : 'offline')
      : connectivity;
    document.documentElement.dataset.connectivity = themeConnectivity;
  }, [connectivity]);

  useEffect(() => () => {
    delete document.documentElement.dataset.connectivity;
  }, []);

  const replaceData = useCallback(async (nextData) => {
    dataRef.current = nextData;
    await saveSnapshot(userId, nextData);
    if (isMountedRef.current) setData(nextData);
  }, [userId]);

  const refreshFromServer = useCallback(async () => {
    const [settingsResponse, workersResponse, recordsResponse] = await Promise.all([
      apiRequest('/api/settings'),
      apiRequest('/api/workers'),
      apiRequest('/api/records'),
    ]);
    const accountsResponse = user.role === 'admin'
      ? await apiRequest('/api/accounts')
      : { accounts: [] };
    const conflictsResponse = user.role === 'admin'
      ? await apiRequest('/api/sync/conflicts')
      : { conflicts: [] };
    const nextData = {
      settings: mapSettings(settingsResponse.settings),
      workers: workersResponse.workers.map(mapWorker),
      records: recordsResponse.records.map(mapRecord),
      accounts: accountsResponse.accounts,
      conflicts: conflictsResponse.conflicts,
    };
    await replaceData(nextData);
    if (isMountedRef.current) setConnectivity('online');

    if (user.role === 'admin') {
      const resolved = conflictsResponse.conflicts.filter((conflict) => conflict.resolution !== 'pending');
      for (const conflict of resolved) {
        const queued = (await loadMutations(userId)).find(
          (mutation) => mutation.id === conflict.operationId
        );
        if (queued) {
          await deleteMutation(queued.id);
          await saveSyncEvent({
            id: newId(),
            userId,
            label: conflict.entityType === 'settings' ? 'Settings conflict resolved' : 'Worker status conflict resolved',
            status: conflict.resolution,
            completedAt: Date.now(),
          });
        }
      }
      if (isMountedRef.current) {
        setMutations(await loadMutations(userId));
        setSyncEvents(await loadSyncEvents(userId));
      }
    }

    return nextData;
  }, [replaceData, user.id, user.role, userId]);

  const syncNow = useCallback(async () => {
    if (syncLockRef.current || !navigator.onLine) return;
    syncLockRef.current = true;
    try {
      let reachable = false;
      try {
        reachable = await checkApiHealth();
      } catch {
        setConnectivity('offline');
        return;
      }
      if (!reachable) {
        setConnectivity('offline');
        return;
      }
      setConnectivity('online');
      const pending = await loadMutations(userId);
      for (const mutation of pending) {
        if (mutation.status !== 'pending') continue;
        try {
          await apiRequest(mutation.path, {
            method: mutation.method,
            ...(mutation.body === undefined
              ? {}
              : { body: JSON.stringify(mutation.body) }),
          });
          await deleteMutation(mutation.id);
          await saveSyncEvent({
            id: newId(),
            userId,
            label: mutation.label,
            status: 'synced',
            completedAt: Date.now(),
          });
        } catch (error) {
          if (error.code === 'SYNC_CONFLICT') {
            await saveMutation({
              ...mutation,
              status: 'conflict',
              conflictId: error.details?.conflict?.id,
              error: error.message,
            });
            continue;
          }
          if (error.status && error.status < 500) {
            await saveMutation({ ...mutation, status: 'failed', error: error.message });
            continue;
          }
          setConnectivity('offline');
          await saveMutation({ ...mutation, status: 'pending', error: error.message });
          break;
        }
      }

      const updatedMutations = await loadMutations(userId);
      const updatedEvents = await loadSyncEvents(userId);
      if (isMountedRef.current) {
        setMutations(updatedMutations);
        setSyncEvents(updatedEvents);
      }
      try {
        await refreshFromServer();
      } catch (error) {
        if (!error.status || error.status >= 500) setConnectivity('offline');
      }
    } finally {
      syncLockRef.current = false;
    }
  }, [refreshFromServer, userId]);

  syncNowRef.current = syncNow;

  useEffect(() => {
    isMountedRef.current = true;
    let active = true;
    const initialize = async () => {
      try {
        const [snapshot, savedMutations, savedEvents] = await Promise.all([
          loadSnapshot(userId),
          loadMutations(userId),
          loadSyncEvents(userId),
        ]);
        if (!active) return;
        const initialData = snapshot || EMPTY_DATA;
        dataRef.current = initialData;
        mutationsRef.current = savedMutations;
        setData(initialData);
        setMutations(savedMutations);
        setSyncEvents(savedEvents);
        setIsReady(true);
        if (!navigator.onLine) {
          setConnectivity('offline');
          return;
        }
        await syncNowRef.current();
      } catch (error) {
        if (active) {
          setStorageError(`Offline data could not be loaded: ${error.message}`);
          setIsReady(true);
        }
      }
    };

    void initialize();
    return () => {
      active = false;
      isMountedRef.current = false;
    };
  }, [userId]);

  useEffect(() => {
    mutationsRef.current = mutations;
  }, [mutations]);

  useEffect(() => {
    if (!isReady) return undefined;
    let active = true;
    const checkConnection = async () => {
      if (!navigator.onLine) {
        if (active) setConnectivity('offline');
        return;
      }
      try {
        if (await checkApiHealth()) {
          if (active) setConnectivity('online');
          await syncNowRef.current();
        } else if (active) {
          setConnectivity('offline');
        }
      } catch {
        if (active) setConnectivity('offline');
      }
    };
    const interval = window.setInterval(checkConnection, 15000);
    window.addEventListener('online', checkConnection);
    window.addEventListener('offline', checkConnection);
    window.addEventListener('focus', checkConnection);
    void checkConnection();
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('online', checkConnection);
      window.removeEventListener('offline', checkConnection);
      window.removeEventListener('focus', checkConnection);
    };
  }, [isReady]);

  useEffect(() => {
    const interval = window.setInterval(async () => {
      try {
        setSyncEvents(await loadSyncEvents(userId));
      } catch (error) {
        setStorageError(`Sync history could not be refreshed: ${error.message}`);
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [userId]);

  useEffect(() => {
    if (mutations.length === 0) return undefined;
    const warnBeforeClose = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeClose);
    return () => window.removeEventListener('beforeunload', warnBeforeClose);
  }, [mutations.length]);

  const commitMutation = useCallback(async (nextData, mutation) => {
    const nextMutations = [
      ...mutationsRef.current.filter((item) => item.id !== mutation.id),
      mutation,
    ].sort((left, right) => left.createdAt - right.createdAt);
    await saveSnapshotAndMutation(userId, nextData, mutation);
    dataRef.current = nextData;
    mutationsRef.current = nextMutations;
    setData(nextData);
    setMutations(nextMutations);
    setStorageError('');
  }, [userId]);

  const createWorkerInternal = useCallback(async ({
    name,
    initialWeightLbs = 0,
    initialChopBalance = 0,
  }) => {
    const existing = dataRef.current.workers.find(
      (worker) => worker.name.toLowerCase() === name.trim().toLowerCase()
    );
    if (existing) return existing;

    const id = newId();
    const worker = mapWorker({
      id,
      name: name.trim(),
      createdAt: new Date().toISOString(),
      recordsCount: 0,
      weightLbs: initialWeightLbs,
      chopBalance: initialChopBalance,
      status: 'active',
    });
    const nextData = {
      ...dataRef.current,
      workers: [worker, ...dataRef.current.workers],
    };
    const mutation = {
      id: newId(),
      userId,
      kind: 'worker.create',
      path: '/api/workers',
      method: 'POST',
      body: { id, name: worker.name, initialWeightLbs, initialChopBalance },
      label: `Add worker ${worker.name}`,
      status: 'pending',
      createdAt: Date.now(),
    };
    await commitMutation(nextData, mutation);
    return worker;
  }, [commitMutation, userId]);

  const createWorker = useCallback(async (workerInput) => {
    const worker = await createWorkerInternal(workerInput);
    void syncNowRef.current();
    return worker;
  }, [createWorkerInternal]);

  const updateWorkerName = useCallback(async (workerId, name) => {
    const worker = dataRef.current.workers.find((item) => item.id === workerId);
    const cleanName = name.trim();
    if (!worker) throw new Error('Worker was not found.');
    if (!cleanName || cleanName.length > 120) {
      throw new Error('Worker name must be between 1 and 120 characters.');
    }
    if (cleanName === worker.name) return;

    const nextWorker = mapWorker({ ...worker, name: cleanName });
    const nextData = {
      ...dataRef.current,
      workers: dataRef.current.workers.map((item) =>
        item.id === workerId ? nextWorker : item
      ),
      records: dataRef.current.records.map((record) =>
        record.workerId === workerId ? { ...record, worker: cleanName } : record
      ),
    };
    const mutation = {
      id: newId(),
      userId,
      kind: 'worker.name',
      path: `/api/workers/${workerId}/name`,
      method: 'PATCH',
      body: { name: cleanName },
      label: `Rename worker ${worker.name}`,
      status: 'pending',
      createdAt: Date.now(),
    };
    await commitMutation(nextData, mutation);
    void syncNowRef.current();
  }, [commitMutation, userId]);

  const deleteWorker = useCallback(async (workerId) => {
    if (user.role !== 'admin') {
      throw new Error('Only administrators can delete workers.');
    }
    const worker = dataRef.current.workers.find((item) => item.id === workerId);
    if (!worker) throw new Error('Worker was not found.');

    const nextData = {
      ...dataRef.current,
      workers: dataRef.current.workers.filter((item) => item.id !== workerId),
    };
    await commitMutation(nextData, {
      id: newId(),
      userId,
      kind: 'worker.delete',
      path: `/api/workers/${workerId}`,
      method: 'DELETE',
      label: `Delete worker ${worker.name}`,
      status: 'pending',
      createdAt: Date.now(),
    });
    void syncNowRef.current();
  }, [commitMutation, user.id, user.role, userId]);

  const createRecord = useCallback(async (recordInput) => {
    const requiresWorker = recordInput.category !== 'other';
    let worker = null;
    if (requiresWorker) {
      worker = dataRef.current.workers.find(
        (item) => item.name.toLowerCase() === recordInput.workerName.trim().toLowerCase()
      );
      if (!worker) {
        worker = await createWorkerInternal({
          name: recordInput.workerName,
          initialWeightLbs: 0,
          initialChopBalance: 0,
        });
      }
    }
    const id = newId();
    const happenedAt = recordInput.happenedAt || new Date().toISOString();
    const record = mapRecord({
      id,
      worker: worker ? { id: worker.id, name: worker.name } : null,
      category: recordInput.category,
      happenedAt,
      weightLbs: recordInput.weightLbs ?? null,
      pricePerPound: recordInput.pricePerPound ?? null,
      amounts: recordInput.amounts,
      purpose: recordInput.purpose ?? null,
    });
    const nextData = {
      ...dataRef.current,
      records: [record, ...dataRef.current.records],
      workers: dataRef.current.workers.map((item) => applyRecordToWorker(item, record)),
    };
    const mutation = {
      id: newId(),
      userId,
      kind: 'record.create',
      path: '/api/records',
      method: 'POST',
      body: {
        id,
        ...(worker ? { workerId: worker.id } : {}),
        category: record.category,
        happenedAt,
        weightLbs: record.weightLbs,
        pricePerPound: record.pricePerPound,
        amounts: record.amounts,
        ...(record.purpose ? { purpose: record.purpose } : {}),
      },
      label: worker
        ? `Add ${record.category} record for ${worker.name}`
        : `Add ${record.category} record`,
      status: 'pending',
      createdAt: Date.now(),
    };
    await commitMutation(nextData, mutation);
    void syncNowRef.current();
    return record;
  }, [commitMutation, createWorkerInternal, userId]);

  const deleteRecord = useCallback(async (recordId) => {
    const existingQueue = await loadMutations(userId);
    const record = dataRef.current.records.find((item) => item.id === recordId);
    if (!record) return;
    const pendingCreate = existingQueue.find(
      (mutation) => mutation.kind === 'record.create' && mutation.body.id === recordId
    );
    const remainingRecords = dataRef.current.records.filter((item) => item.id !== recordId);
    const nextData = {
      ...dataRef.current,
      records: remainingRecords,
      workers: dataRef.current.workers.map((worker) =>
        removeRecordFromWorker(worker, record, remainingRecords)
      ),
    };
    if (pendingCreate && pendingCreate.status !== 'conflict') {
      await saveSnapshotAndDeleteMutation(userId, nextData, pendingCreate.id);
      const nextMutations = existingQueue.filter((mutation) => mutation.id !== pendingCreate.id);
      mutationsRef.current = nextMutations;
      setMutations(nextMutations);
      dataRef.current = nextData;
      setData(nextData);
      return;
    }

    const mutation = {
      id: newId(),
      userId,
      kind: 'record.delete',
      path: `/api/records/${recordId}`,
      method: 'DELETE',
      label: `Delete record ${String(recordId).slice(0, 8)}`,
      status: 'pending',
      createdAt: Date.now(),
    };
    await commitMutation(nextData, mutation);
    void syncNowRef.current();
  }, [commitMutation, userId]);

  const updateWorkerStatus = useCallback(async (workerId, label) => {
    const worker = dataRef.current.workers.find((item) => item.id === workerId);
    const status = STATUS_CODES[label];
    if (!worker || !status) throw new Error('Choose a valid worker status.');

    const existing = (await loadMutations(userId)).find(
      (mutation) => mutation.kind === 'worker.status' &&
        mutation.body.workerId === workerId &&
        mutation.status !== 'conflict'
    );
    const mutationId = existing?.id || newId();
    const mutation = {
      ...(existing || {}),
      id: mutationId,
      userId,
      kind: 'worker.status',
      path: `/api/workers/${workerId}/status`,
      method: 'PATCH',
      body: {
        status,
        baseVersion: existing?.body.baseVersion || worker.statusVersion,
        operationId: mutationId,
      },
      label: `Update ${worker.name} status`,
      status: 'pending',
      createdAt: existing?.createdAt || Date.now(),
    };
    const nextData = {
      ...dataRef.current,
      workers: dataRef.current.workers.map((item) =>
        item.id === workerId
          ? {
              ...item,
              status: label,
              statusOverridden: true,
              statusVersion: new Date().toISOString(),
            }
          : item
      ),
    };
    await commitMutation(nextData, mutation);
    void syncNowRef.current();
  }, [commitMutation, userId]);

  const saveSettings = useCallback(async (settingsInput) => {
    const current = dataRef.current.settings;
    const existing = (await loadMutations(userId)).find(
      (mutation) => mutation.kind === 'settings.update' && mutation.status !== 'conflict'
    );
    const mutationId = existing?.id || newId();
    const settings = {
      ...settingsInput,
      shopName: settingsInput.shopName.trim(),
      pricePerPound: Number(settingsInput.pricePerPound),
      capital: Number(settingsInput.capital),
    };
    const mutation = {
      ...(existing || {}),
      id: mutationId,
      userId,
      kind: 'settings.update',
      path: '/api/settings',
      method: 'PUT',
      body: {
        shopName: settings.shopName,
        currencyCode: settings.currency,
        defaultWeightUnit: settings.weightUnit,
        defaultPricePerPound: settings.pricePerPound,
        capital: settings.capital,
        baseVersion: existing?.body.baseVersion || current?.updatedAt,
        operationId: mutationId,
      },
      label: 'Update shop settings',
      status: 'pending',
      createdAt: existing?.createdAt || Date.now(),
    };
    await commitMutation({ ...dataRef.current, settings }, mutation);
    void syncNowRef.current();
  }, [commitMutation, userId]);

  const deactivateAccount = useCallback(async (accountId) => {
    const account = dataRef.current.accounts.find((item) => item.id === accountId);
    if (!account) throw new Error('Account was not found.');
    const deactivatedAt = new Date().toISOString();
    const nextData = {
      ...dataRef.current,
      accounts: dataRef.current.accounts.map((item) => item.id === accountId
        ? { ...item, status: 'deactivated', deactivatedAt }
        : item),
    };
    await commitMutation(nextData, {
      id: newId(),
      userId,
      kind: 'account.deactivate',
      path: `/api/accounts/${accountId}/deactivate`,
      method: 'POST',
      body: {},
      label: `Deactivate account ${account.email}`,
      status: 'pending',
      createdAt: Date.now(),
    });
    void syncNowRef.current();
  }, [commitMutation, userId]);

  const updateAccountName = useCallback(async (accountId, name) => {
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 120) {
      throw new Error('Account name must be between 1 and 120 characters.');
    }
    const account = dataRef.current.accounts.find((item) => item.id === accountId);
    if (accountId !== userId && (!account || user.role !== 'admin')) {
      throw new Error('You cannot change this account name.');
    }

    const nextData = {
      ...dataRef.current,
      accounts: dataRef.current.accounts.map((item) =>
        item.id === accountId ? { ...item, name: cleanName } : item
      ),
    };
    if (accountId === userId) {
      const updatedUser = { ...user, name: cleanName };
      await saveCachedUser(updatedUser);
      onUserUpdate?.(updatedUser);
    }

    await commitMutation(nextData, {
      id: newId(),
      userId,
      kind: 'account.name',
      path: `/api/accounts/${accountId}/name`,
      method: 'PATCH',
      body: { name: cleanName },
      label: `Update account name${account ? ` for ${account.email}` : ''}`,
      status: 'pending',
      createdAt: Date.now(),
    });
    void syncNowRef.current();
  }, [commitMutation, onUserUpdate, user, userId]);

  const deleteAccount = useCallback(async (accountId) => {
    const account = dataRef.current.accounts.find((item) => item.id === accountId);
    const nextData = {
      ...dataRef.current,
      accounts: dataRef.current.accounts.filter((item) => item.id !== accountId),
    };
    await commitMutation(nextData, {
      id: newId(),
      userId,
      kind: 'account.delete',
      path: `/api/accounts/${accountId}`,
      method: 'DELETE',
      label: `Delete account profile ${account?.email || ''}`,
      status: 'pending',
      createdAt: Date.now(),
    });
    void syncNowRef.current();
  }, [commitMutation, userId]);

  const retryMutation = useCallback(async (mutationId) => {
    const mutation = (await loadMutations(userId)).find((item) => item.id === mutationId);
    if (!mutation || mutation.status === 'conflict') return;
    await saveMutation({ ...mutation, status: 'pending', error: '' });
    setMutations(await loadMutations(userId));
    void syncNowRef.current();
  }, [userId]);

  const resolveConflict = useCallback(async (conflictId, resolution) => {
    await apiRequest(`/api/sync/conflicts/${conflictId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolution }),
    });
    await refreshFromServer();
  }, [refreshFromServer]);

  const syncEventsWithExpiry = useMemo(
    () => syncEvents.filter((event) => Date.now() - event.completedAt < 5 * 60 * 1000),
    [syncEvents]
  );

  const value = useMemo(() => ({
    ...data,
    user,
    mutations,
    syncEvents: syncEventsWithExpiry,
    connectivity,
    isReady,
    storageError,
    hiddenValues,
    toggleHiddenValue,
    syncNow,
    retryMutation,
    createWorker,
    updateWorkerName,
    deleteWorker,
    createRecord,
    deleteRecord,
    updateWorkerStatus,
    saveSettings,
    deactivateAccount,
    updateAccountName,
    deleteAccount,
    resolveConflict,
    refreshFromServer,
  }), [
    data,
    user,
    mutations,
    syncEventsWithExpiry,
    connectivity,
    isReady,
    storageError,
    hiddenValues,
    toggleHiddenValue,
    syncNow,
    retryMutation,
    createWorker,
    updateWorkerName,
    deleteWorker,
    createRecord,
    deleteRecord,
    updateWorkerStatus,
    saveSettings,
    deactivateAccount,
    updateAccountName,
    deleteAccount,
    resolveConflict,
    refreshFromServer,
  ]);

  if (!isReady) {
    return <main className="auth-page"><p role="status">Loading saved workspace data...</p></main>;
  }

  return (
    <WorkspaceDataContext.Provider value={value}>
      {children}
    </WorkspaceDataContext.Provider>
  );
};

export const useWorkspaceData = () => {
  const context = useContext(WorkspaceDataContext);
  if (!context) throw new Error('useWorkspaceData must be used within WorkspaceDataProvider.');
  return context;
};

export const loadCachedWorkspaceUser = loadCachedUser;
export const cacheWorkspaceUser = saveCachedUser;
export const clearCachedWorkspaceUser = clearCachedUser;
