import { trackDependency } from './ReactiveDependency.js';
import { AuthClient } from './AuthClient.js';
import { BearerAuthClient } from './BearerAuthClient.js';
import { tauriInvoke } from './tauri.js';
import { app } from '../helpers/app.js';
/** Client view of server authentication. login/logout record successful server actions; they make no HTTP requests. */
export class AuthService {
    constructor(user = null, defaultGuard = 'web', context, guardName = null) {
        this.context = context ?? {
            defaultGuard, users: new Map([[defaultGuard, AuthService.copyUser(user)]]),
            instances: new Map(), listeners: new Set(), revision: 0, transitions: 0, lastUnauthorizedCheck: 0,
        };
        this.guardName = guardName;
    }
    static fromSnapshot(snapshot) {
        const service = new AuthService();
        if (snapshot !== undefined)
            service.applySnapshot(snapshot, true);
        return service;
    }
    get revision() { return this.context.revision; }
    get client() { var _a; return (_a = this.context).client ?? (_a.client = new AuthClient(this)); }
    get defaultGuard() { return this.context.defaultGuard; }
    /** The language on screen, set by `App.Helper`: the clients send it, so the server words its answers (a refused sign-in) in it. */
    get locale() { return this.context.locale; }
    set locale(locale) { this.context.locale = locale; }
    /** Switch this app to token transport (no cookie, no CSRF); see {@link BearerAuthClient}. */
    useBearer(config) {
        this.context.client?.destroy();
        const client = new BearerAuthClient(this, config);
        this.context.client = client;
        return client;
    }
    /** Whether {@link oauth} works here: a Tauri app signed in with tokens. On the website a plain link to the sign-in page does it. */
    get canOauth() { return this.context.client instanceof BearerAuthClient && tauriInvoke() !== null; }
    /**
     * Sign in through a third party (Google…) in the person's own browser, the same call as in the native apps: the browser opens
     * the route `start` with `query`, the server sends it back to `scheme://…?ticket=…`, and the route `exchange` turns the ticket
     * into a sign-in. `false` when the person did not come back; throws when the server refuses the ticket.
     */
    async oauth(start, exchange, scheme, query = {}) {
        if (!this.canOauth)
            throw new Error('App.Auth.oauth() needs an app; on the website link to the sign-in page.');
        const router = app('Router');
        return await this.client
            .oauth(router.href(start, query, { absolute: true }), router.href(exchange, {}, { absolute: true }), scheme) !== null;
    }
    /** The bearer token a request to `url` must carry, if any. Never set for cookie sessions. */
    bearerFor(url) {
        const client = this.context.client;
        return client instanceof BearerAuthClient ? client.bearerFor(url) : null;
    }
    /**
     * A request answered 401/419 while a user was signed in: ask the server who we are. If the session is gone the answer
     * arrives as a normal `sync` (logout event), so nothing fails silently. At most once per 2 s.
     */
    reportUnauthorized() {
        if (this.context.transitions > 0 || this.user() === null)
            return;
        const now = Date.now();
        if (now - this.context.lastUnauthorizedCheck < 2000)
            return;
        this.context.lastUnauthorizedCheck = now;
        const client = this.context.client;
        if (client?.available)
            void client.refresh().catch(() => { });
    }
    /** Before a request to `url`: a token app swaps an access token that is about to expire. Cookie apps do nothing. */
    beforeRequest(url) {
        const client = this.context.client;
        // Returns nothing (not a resolved promise) in the common case, so a request is not delayed by an extra tick.
        return client instanceof BearerAuthClient && client.owns(url) && client.needsRotation() ? client.ensureFresh() : undefined;
    }
    // Cùng bề mặt `App.Auth` với runtime native, để script `.sao` dùng nguyên trên trình duyệt.
    /** Còn đăng nhập không. App dùng token nạp token đã lưu rồi hỏi server; phiên cookie thì server đã dựng sẵn. */
    async restore() {
        const client = this.client;
        // mất mạng: coi như chưa đăng nhập, token đã lưu vẫn còn cho lần sau
        if (client instanceof BearerAuthClient)
            await client.restore().catch(() => { });
        return this.check();
    }
    /** Đăng nhập bằng mật khẩu; server từ chối thì ném lỗi. */
    async signIn(username, password) {
        await this.client.login({ [this.client.usernameField ?? 'email']: username, password });
        return this;
    }
    async signOut() {
        await this.client.logout();
        return this;
    }
    get isTransitioning() { return this.context.transitions > 0; }
    /** Internal transport barrier: page responses cannot overwrite an in-flight login/logout. */
    beginClientTransition() {
        this.context.revision++;
        this.context.transitions++;
        let finished = false;
        return () => {
            if (finished)
                return;
            finished = true;
            this.context.transitions--;
            this.context.revision++;
        };
    }
    get name() { return this.guardName ?? this.context.defaultGuard; }
    guard(name) {
        if (name == null)
            return this;
        if (!name.trim())
            throw new TypeError('An auth guard must have a name.');
        let guard = this.context.instances.get(name);
        if (!guard) {
            guard = new AuthService(null, this.context.defaultGuard, this.context, name);
            this.context.instances.set(name, guard);
        }
        return guard;
    }
    check() { return this.user() !== null; }
    guest() { return !this.check(); }
    id() { return this.user()?.id ?? null; }
    user() {
        trackDependency(this);
        return (this.context.users.get(this.name) ?? null);
    }
    /** Call only after the server accepted login (including registration/OAuth). */
    login(user) { return this.setUser(user, 'login'); }
    /** Call only after the server confirmed logout or session expiry. */
    logout() { return this.setUser(null, 'logout'); }
    setUser(user, source = 'sync') {
        const next = AuthService.copyUser(user);
        const previous = this.user();
        // Even a repeated explicit login/logout invalidates older in-flight responses.
        if (source !== 'sync' || !AuthService.sameUser(previous, next))
            this.context.revision++;
        this.context.users.set(this.name, next);
        this.emit(this.name, previous, next, source);
        return this;
    }
    /** Authoritative page-data response. A snapshot replaces guards omitted by the server too. */
    sync(snapshot, source = 'sync') { return this.applySnapshot(snapshot, false, source); }
    /** Bootstrap only: restore the server session without reporting a new login. */
    initialize(snapshot) { return this.applySnapshot(snapshot, true); }
    on(event, callback) {
        const listener = { guard: this.guardName, event, callback };
        this.context.listeners.add(listener);
        return () => { this.context.listeners.delete(listener); };
    }
    subscribe(callback) { return this.on('change', callback); }
    destroy() { this.context.client?.destroy(); this.context.revision++; this.context.listeners.clear(); this.context.instances.clear(); this.context.users.clear(); }
    applySnapshot(snapshot, silent, source = 'sync') {
        if (!AuthService.isSnapshot(snapshot))
            throw new TypeError('Invalid auth snapshot.');
        // Validate everything before replacing any current state.
        const users = new Map(Object.entries(snapshot.guards).map(([name, guard]) => [name, AuthService.copyUser(guard.user)]));
        const previous = this.context.users;
        const previousDefault = this.context.defaultGuard;
        this.context.users = users;
        this.context.defaultGuard = snapshot.defaultGuard;
        if (source !== 'sync' || previousDefault !== snapshot.defaultGuard || [...new Set([...previous.keys(), ...users.keys()])]
            .some(name => !AuthService.sameUser(previous.get(name) ?? null, users.get(name) ?? null)))
            this.context.revision++;
        if (!silent) {
            for (const name of new Set([...previous.keys(), ...users.keys()])) {
                this.emit(name, previous.get(name) ?? null, users.get(name) ?? null, source);
            }
            if (previousDefault !== snapshot.defaultGuard && AuthService.sameUser(previous.get(snapshot.defaultGuard) ?? null, users.get(snapshot.defaultGuard) ?? null)) {
                this.emit(snapshot.defaultGuard, previous.get(previousDefault) ?? null, users.get(snapshot.defaultGuard) ?? null, source);
            }
        }
        return this;
    }
    emit(guard, previousUser, user, source) {
        if (AuthService.sameUser(previousUser, user))
            return;
        const change = { guard, previousUser, user, source };
        const identityChanged = previousUser?.id !== user?.id;
        const events = [];
        if (identityChanged && previousUser)
            events.push('logout');
        if (identityChanged && user)
            events.push('login');
        events.push('change');
        for (const event of events) {
            for (const listener of [...this.context.listeners]) {
                if (!this.context.listeners.has(listener) || listener.event !== event
                    || (listener.guard !== null && listener.guard !== guard))
                    continue;
                try {
                    listener.callback(change);
                }
                catch (error) {
                    console.error('[AuthService] Listener error:', error);
                }
            }
        }
    }
    static isSnapshot(value) {
        return value?.version === 1 && typeof value.defaultGuard === 'string' && value.defaultGuard.length > 0
            && value.guards !== null && typeof value.guards === 'object' && !Array.isArray(value.guards)
            && Object.prototype.hasOwnProperty.call(value.guards, value.defaultGuard)
            && Object.values(value.guards).every((guard) => guard && Object.prototype.hasOwnProperty.call(guard, 'user')
                && (guard.user === null || (typeof guard.user === 'object' && !Array.isArray(guard.user)
                    && (typeof guard.user.id === 'string' || typeof guard.user.id === 'number'))));
    }
    static copyUser(user) {
        if (user === null)
            return null;
        if (!user || Array.isArray(user) || (typeof user.id !== 'string' && typeof user.id !== 'number')
            || (typeof user.id === 'number' && !Number.isFinite(user.id))) {
            throw new TypeError('An authenticated user must have an id.');
        }
        const copy = structuredClone(user);
        JSON.stringify(copy); // Reject non-JSON user data before changing any state.
        const seen = new WeakSet();
        const freeze = (value) => {
            if (!value || typeof value !== 'object' || seen.has(value))
                return;
            seen.add(value);
            for (const item of Object.values(value))
                freeze(item);
            Object.freeze(value);
        };
        freeze(copy);
        return copy;
    }
    static sameUser(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
}
//# sourceMappingURL=AuthService.js.map