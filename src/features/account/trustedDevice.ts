const STORAGE_KEY = 'documents-trusted-device-v1';

type StoredTrustedDevice = {
  token: string;
  expiresAt?: string;
};

function createToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}

export function getTrustedDeviceToken() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as
      | StoredTrustedDevice
      | null;
    if (stored?.token) return stored.token;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }

  const token = createToken();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ token } satisfies StoredTrustedDevice));
  return token;
}

export function rememberTrustedDevice(expiresAt?: string) {
  const token = getTrustedDeviceToken();
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ token, ...(expiresAt ? { expiresAt } : {}) } satisfies StoredTrustedDevice),
  );
}

export function hasActiveTrustedDevice() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as
      | StoredTrustedDevice
      | null;
    return Boolean(
      stored?.token && stored.expiresAt && new Date(stored.expiresAt).getTime() > Date.now(),
    );
  } catch {
    return false;
  }
}

export function forgetTrustedDevice() {
  localStorage.removeItem(STORAGE_KEY);
}
