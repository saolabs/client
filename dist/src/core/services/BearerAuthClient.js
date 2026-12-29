import { AuthService } from './AuthService.js';
import { tauriInvoke } from './tauri.js';
/** Refresh this long before the access token expires, so a request never goes out with a token about to die. */
const SKEW_MS = 30000;
/** Stands in for the refresh token when it lives in the cookie: "a refresh is possible", not a secret. */
const IN_COOKIE = '@cookie';
// cùng mặc định với builder và saola-kit; `POST /api/auth/token` là cấp token, đăng xuất vào đó thì token không bị thu hồi
const DEFAULT_ENDPOINTS = { session: '/api/auth/session', login: '/api/auth/token', logout: '/api/auth/logout' };
export class MemoryTokenStorage {
    constructor() {
        this.token = null;
    }
    get() { return this.token; }
    set(token) { this.token = token; }
    clear() { this.token = null; }
}
/**
 * Token transport for apps that are not served by the API's own origin (Tauri, mobile, static hosting): no cookie and no CSRF
 * token exist there, so every call carries `Authorization: Bearer` and `credentials: 'omit'`. It exposes the same
 * login/logout/refresh surface as `AuthClient`, so views do not care which one is behind `App.Auth.client`.
 * A browser page that the server renders (SSR) must keep using the cookie session: a token in JS-readable storage is exactly
 * what an XSS steals, and the server cannot see it while rendering.
 */
export class BearerAuthClient {
    constructor(auth, config) {
        this.auth = auth;
        this.config = config;
        this.token = null;
        this.refreshToken = null;
        this.expiresAt = null;
        this.queue = Promise.resolve();
        this.disposed = false;
        this.providers = [];
        const url = new URL(config.apiUrl);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
            throw new TypeError('Invalid API URL.');
        this.origin = url.origin;
        this.storage = config.storage ?? new MemoryTokenStorage();
    }
    get available() { return !this.disposed; }
    get csrfToken() { return null; }
    get usernameField() { return this.config.usernameField ?? 'email'; }
    get authenticated() { return this.token !== null; }
    /** Whether `url` is on the API origin (the only place the tokens go). */
    owns(url) { return url.origin === this.origin; }
    /** The token for a request to `url`, or null when it must not carry one (another origin, or signed out). */
    bearerFor(url) {
        return this.token !== null && url.origin === this.origin ? this.token : null;
    }
    /** Load the stored token and ask the server who it belongs to; an expired token is discarded. */
    async restore() {
        if (this.config.refreshCookie)
            this.refreshToken = IN_COOKIE; // nothing is stored: the cookie decides whether there is a login
        else
            this.load(await this.storage.get());
        return this.refresh();
    }
    login(credentials) {
        const body = { ...credentials, device_name: this.config.deviceName ?? 'app' };
        return this.open(() => this.call('login', 'POST', body, false));
    }
    /**
     * Sign in on a page that must run in the person's own browser (Google refuses web views). `start` opens there with a secret
     * `state`; the server ends on a link of the app's URL scheme that carries a single-use `ticket`, and `exchange` answers the
     * ticket together with that `state` with the payload of `login`. Null when the person did not come back.
     */
    async oauth(start, exchange, scheme) {
        const invoke = tauriInvoke();
        if (!invoke)
            throw new Error('OAuth needs a Saola app shell; in a browser, link to the sign-in page.');
        if (!this.owns(new URL(exchange, this.origin)))
            throw new TypeError('The ticket goes to the API origin only.');
        const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
        const url = new URL(start);
        url.searchParams.set('state', state);
        const link = await invoke('sign_in', { url: url.href, scheme });
        if (typeof link !== 'string')
            return null;
        const ticket = new URL(link).searchParams.get('ticket');
        if (!ticket)
            throw new Error('The sign-in returned no ticket.');
        return this.open(() => this.call(exchange, 'POST', { ticket, state, device_name: this.config.deviceName ?? 'app' }, false));
    }
    /** Take the tokens and the user a successful sign-in answers with. */
    open(signIn) {
        return this.enqueue(async () => {
            const done = this.auth.beginClientTransition();
            try {
                const payload = await signIn();
                if (this.config.refreshCookie)
                    payload.refresh_token = IN_COOKIE;
                if (typeof payload?.token !== 'string' || !payload.token)
                    throw new TypeError('The server returned no token.');
                new AuthService().initialize(payload.auth); // validate before changing anything
                await this.keep(payload);
                this.auth.sync(payload.auth, 'login');
                return payload.auth;
            }
            finally {
                done();
            }
        });
    }
    logout() {
        return this.enqueue(async () => {
            const done = this.auth.beginClientTransition();
            try {
                // The token is dropped locally even when the server cannot be reached: signing out must always work.
                await this.call('logout', 'POST', undefined, true).catch(() => { });
                return await this.forget();
            }
            finally {
                done();
            }
        });
    }
    refresh() {
        return this.enqueue(async () => {
            if (this.token === null && this.refreshToken === null)
                return this.forget(false);
            try {
                if (this.needsRotation())
                    await this.rotate();
                const payload = await this.call('session', 'GET', undefined, true);
                new AuthService().initialize(payload.auth);
                this.auth.sync(payload.auth, 'sync');
                return payload.auth;
            }
            catch (error) {
                if (error.status === 401) {
                    // The access token was refused: one rotation may fix it; a refused refresh token ends the login.
                    if (this.refreshToken !== null && !error.rotated) {
                        try {
                            await this.rotate();
                            const payload = await this.call('session', 'GET', undefined, true);
                            this.auth.sync(payload.auth, 'sync');
                            return payload.auth;
                        }
                        catch (second) {
                            if (second.status !== 401)
                                throw second;
                        }
                    }
                    return this.forget();
                }
                throw error;
            }
        });
    }
    /** True when the access token is missing or about to expire and a refresh token can replace it. */
    needsRotation() {
        return this.refreshToken !== null && (this.token === null || (this.expiresAt !== null && Date.now() >= this.expiresAt - SKEW_MS));
    }
    /** Before a request: swap an expiring access token for a new one (serialised with login/logout). Never throws. */
    async ensureFresh() {
        if (!this.needsRotation())
            return;
        await this.enqueue(async () => { if (this.needsRotation())
            await this.rotate(); }).catch(() => { });
    }
    /** Spend the refresh token. 401 = refused (the login is over); 409 = another tab got there first, adopt its result. */
    async rotate() {
        const endpoints = this.config.endpoints ?? DEFAULT_ENDPOINTS;
        const url = new URL(endpoints.refresh ?? '/api/auth/refresh', this.origin).href;
        const cookie = this.config.refreshCookie === true;
        for (let attempt = 0; attempt < 2; attempt++) {
            const response = await (this.config.fetch ?? fetch)(url, {
                method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...this.cookieHeader() },
                credentials: cookie ? 'include' : 'omit', redirect: 'error', cache: 'no-store',
                body: JSON.stringify(cookie ? {} : { refresh_token: this.refreshToken }),
            });
            const payload = await response.json().catch(() => ({}));
            if (response.ok && typeof payload?.token === 'string') {
                if (cookie)
                    payload.refresh_token = IN_COOKIE;
                await this.keep(payload);
                return;
            }
            if (response.status === 409 && attempt === 0 && cookie) {
                // The cookie jar is shared between tabs: the other tab's new cookie is what the next attempt sends.
                await new Promise(resolve => setTimeout(resolve, 300));
                continue;
            }
            if (response.status === 409 && attempt === 0) {
                // A racing request spent the same token; its result is in storage (shared between tabs) — use it.
                await new Promise(resolve => setTimeout(resolve, 300));
                this.load(await this.storage.get());
                if (!this.needsRotation())
                    return;
                continue;
            }
            throw Object.assign(new Error(`Token refresh failed (${response.status}).`), { status: response.status, rotated: true });
        }
    }
    load(raw) {
        this.token = this.refreshToken = this.expiresAt = null;
        if (!raw)
            return;
        try {
            const stored = JSON.parse(raw);
            if (typeof stored?.a === 'string') {
                this.token = stored.a;
                this.refreshToken = stored.r ?? null;
                this.expiresAt = stored.e ?? null;
            }
        }
        catch {
            this.token = raw;
        } // a plain token written by an earlier version
    }
    async keep(payload) {
        this.token = payload.token;
        this.refreshToken = typeof payload.refresh_token === 'string' ? payload.refresh_token : null;
        this.expiresAt = typeof payload.expires_in === 'number' ? Date.now() + payload.expires_in * 1000 : null;
        if (this.config.refreshCookie)
            return; // memory only: the cookie is the persistence
        await this.storage.set(JSON.stringify({ a: this.token, r: this.refreshToken, e: this.expiresAt }));
    }
    cookieHeader() {
        return this.config.refreshCookie ? { 'x-saola-refresh': 'cookie' } : {};
    }
    destroy() { this.disposed = true; this.token = this.refreshToken = this.expiresAt = null; }
    async forget(emit = true) {
        this.token = this.refreshToken = this.expiresAt = null;
        await this.storage.clear();
        const guard = this.auth.defaultGuard;
        const guest = { version: 1, defaultGuard: guard, guards: { [guard]: { user: null } } };
        if (emit)
            this.auth.sync(guest, 'logout');
        return guest;
    }
    enqueue(work) {
        if (this.disposed)
            return Promise.reject(new Error('Auth API has been destroyed.'));
        const next = this.queue.then(work);
        this.queue = next.catch(() => { });
        return next;
    }
    /** `action`: one of the configured endpoints, or an address on the API origin. */
    async call(action, method, body, withToken) {
        const endpoints = this.config.endpoints ?? DEFAULT_ENDPOINTS;
        const headers = { Accept: 'application/json', ...this.cookieHeader() };
        if (withToken && this.token)
            headers.Authorization = `Bearer ${this.token}`;
        if (body)
            headers['Content-Type'] = 'application/json';
        if (this.auth.locale)
            headers['Accept-Language'] = this.auth.locale;
        const response = await (this.config.fetch ?? fetch)(new URL(endpoints[action] ?? action, this.origin).href, {
            method, headers, credentials: this.config.refreshCookie ? 'include' : 'omit', redirect: 'error', cache: 'no-store',
            ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
        if (!response.ok) {
            throw Object.assign(new Error(typeof payload?.message === 'string' ? payload.message : `Authentication request failed (${response.status}).`), { status: response.status, errors: payload?.errors });
        }
        return payload;
    }
}
//# sourceMappingURL=BearerAuthClient.js.map