import { beforeEach, describe, expect, it } from 'vitest';

import {
  forgetTrustedDevice,
  getTrustedDeviceToken,
  rememberTrustedDevice,
} from './trustedDevice';

describe('trustedDevice', () => {
  beforeEach(() => localStorage.clear());

  it('повторно использует токен текущего браузера', () => {
    const first = getTrustedDeviceToken();
    expect(first).toHaveLength(43);
    expect(getTrustedDeviceToken()).toBe(first);
  });

  it('сохраняет срок доверия и позволяет забыть устройство', () => {
    const token = getTrustedDeviceToken();
    rememberTrustedDevice('2026-12-14T00:00:00.000Z');
    expect(localStorage.getItem('documents-trusted-device-v1')).toContain(token);
    forgetTrustedDevice();
    expect(localStorage.getItem('documents-trusted-device-v1')).toBeNull();
  });
});
