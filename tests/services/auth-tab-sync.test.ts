import { describe, it, expect, vi, afterEach } from 'vitest';
import { AuthService } from '../../src/core/services/AuthService';
import { AuthTabSync } from '../../src/core/services/AuthTabSync';

const snap = (user: any) => ({ version: 1 as const, defaultGuard: 'web', guards: { web: { user } } });
const ada = { id: 'u1', name: 'Ada' };

function setup() {
    const auth = new AuthService();
    auth.initialize(snap(ada));
    const refresh = vi.fn(async () => snap(null));
    (auth as any).context.client = { available: true, refresh, destroy() {} };
    const changed = vi.fn();
    const sync = new AuthTabSync(auth, { onSessionChanged: changed, minInterval: 60000, channel: 'test-' + Math.random() });
    const stop = sync.start();
    return { auth, refresh, changed, sync, stop };
}

describe('AuthTabSync', () => {
    afterEach(() => vi.restoreAllMocks());

    it('reacts when the server says the signed-in user is gone', () => {
        const { auth, changed, stop } = setup();
        auth.sync(snap(null)); // e.g. page data after a logout in another tab
        expect(changed).toHaveBeenCalledTimes(1);
        stop();
    });

    it('does not react to this tab\'s own login/logout', () => {
        const { auth, changed, stop } = setup();
        auth.logout();
        expect(changed).not.toHaveBeenCalled();
        stop();
    });

    it('asks the server on focus, throttled, and always when forced', () => {
        const { sync, refresh, stop } = setup();
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('focus'));
        expect(refresh).toHaveBeenCalledTimes(1);
        sync.check(true);
        expect(refresh).toHaveBeenCalledTimes(2);
        stop();
    });

    it('a 401 while signed in triggers one session check', () => {
        const { auth, refresh, stop } = setup();
        auth.reportUnauthorized();
        auth.reportUnauthorized();
        expect(refresh).toHaveBeenCalledTimes(1);
        stop();
    });
});
