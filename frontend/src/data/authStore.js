const USERS_STORAGE_KEY = 'goldledger-demo-users';
const SESSION_STORAGE_KEY = 'goldledger-demo-session';
const PASSWORD_HASH_ITERATIONS = 120000;
const ADMIN_EMAIL = 'admin@gmail.com';

const hexToBytes = (hex) =>
  Uint8Array.from(hex.match(/.{2}/g) || [], (byte) => parseInt(byte, 16));

export const loadUsers = () => {
  const savedUsers = localStorage.getItem(USERS_STORAGE_KEY);
  if (savedUsers === null) return [];

  const users = JSON.parse(savedUsers);
  if (!Array.isArray(users)) {
    throw new Error('Saved demo accounts must be an array.');
  }
  return users;
};

const saveUsers = (users) => {
  localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
};

const derivePasswordHash = async (password, salt) => {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Secure browser cryptography is unavailable.');
  }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const hashBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(salt),
      iterations: PASSWORD_HASH_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(hashBuffer), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
};

const createPasswordSalt = () => {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('Secure browser randomness is unavailable.');
  }
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
};

export const registerDemoUser = async ({ name, email, password }) => {
  const users = loadUsers();
  const normalizedEmail = email.trim().toLowerCase();
  if (users.some((user) => user.email === normalizedEmail)) {
    throw new Error('An account with this email already exists.');
  }

  const isAdministrator = normalizedEmail === ADMIN_EMAIL;
  const passwordSalt = createPasswordSalt();
  const passwordHash = await derivePasswordHash(password, passwordSalt);
  const user = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalizedEmail,
    passwordSalt,
    passwordHash,
    role: isAdministrator ? 'admin' : 'user',
    status: isAdministrator ? 'approved' : 'pending',
    createdAt: new Date().toISOString(),
  };
  saveUsers([...users, user]);
  return user;
};

export const authenticateDemoUser = async (email, password) => {
  const normalizedEmail = email.trim().toLowerCase();
  const user = loadUsers().find((account) => account.email === normalizedEmail);
  if (!user) return null;

  const passwordHash = await derivePasswordHash(password, user.passwordSalt);
  if (passwordHash !== user.passwordHash) return null;
  return user;
};

export const saveDemoSession = (user) => {
  localStorage.setItem(SESSION_STORAGE_KEY, user.email);
};

export const clearDemoSession = () => {
  localStorage.removeItem(SESSION_STORAGE_KEY);
};

export const loadDemoSession = () => {
  const email = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!email) return null;
  return loadUsers().find(
    (user) => user.email === email && user.status === 'approved'
  ) || null;
};

export const approveDemoUser = (userId) => {
  const users = loadUsers();
  const userToApprove = users.find((user) => user.id === userId);
  if (!userToApprove) {
    throw new Error('The selected account could not be found.');
  }
  if (userToApprove.role === 'admin') {
    throw new Error('Administrator accounts do not require approval.');
  }

  const updatedUsers = users.map((user) =>
    user.id === userId ? { ...user, status: 'approved' } : user
  );
  saveUsers(updatedUsers);
  return updatedUsers;
};
