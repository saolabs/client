import { AuthClient } from './AuthClient.js';
import { BearerAuthClient, type BearerAuthConfig } from './BearerAuthClient.js';
export type AuthUser = Readonly<{
    id: string | number;
    [key: string]: any;
}>;
export interface AuthSnapshot {
    version: 1;
    defaultGuard: string;
    guards: Record<string, {
        user: AuthUser | null;
    }>;
}
export interface AuthChange {
    guard: string;
    user: AuthUser | null;
    previousUser: AuthUser | null;
    source: 'login' | 'logout' | 'sync';
}
export type AuthEvent = 'login' | 'logout' | 'change';
type Listener = (change: AuthChange) => void;
type Context = {
    defaultGuard: string;
    users: Map<string, AuthUser | null>;
    instances: Map<string, AuthService>;
    listeners: Set<{
        guard: string | null;
        event: AuthEvent;
        callback: Listener;
    }>;
    revision: number;
    client?: AuthClient | BearerAuthClient;
    transitions: number;
    lastUnauthorizedCheck: number;
    locale?: string;
};
/** Client view of server authentication. login/logout record successful server actions; they make no HTTP requests. */
export declare class AuthService {
    private readonly context;
    private readonly guardName;
    constructor(user?: AuthUser | null, defaultGuard?: string, context?: Context, guardName?: string | null);
    static fromSnapshot(snapshot?: unknown): AuthService;
    get revision(): number;
    get client(): AuthClient | BearerAuthClient;
    get defaultGuard(): string;
    /** The language on screen, set by `App.Helper`: the clients send it, so the server words its answers (a refused sign-in) in it. */
    get locale(): string | undefined;
    set locale(locale: string | undefined);
    /** Switch this app to token transport (no cookie, no CSRF); see {@link BearerAuthClient}. */
    useBearer(config: BearerAuthConfig): BearerAuthClient;
    /** Whether {@link oauth} works here: a Tauri app signed in with tokens. On the website a plain link to the sign-in page does it. */
    get canOauth(): boolean;
    /**
     * Sign in through a third party (Google…) in the person's own browser, the same call as in the native apps: the browser opens
     * the route `start` with `query`, the server sends it back to `scheme://…?ticket=…`, and the route `exchange` turns the ticket
     * into a sign-in. `false` when the person did not come back; throws when the server refuses the ticket.
     */
    oauth(start: string, exchange: string, scheme: string, query?: Record<string, string>): Promise<boolean>;
    /** The bearer token a request to `url` must carry, if any. Never set for cookie sessions. */
    bearerFor(url: URL): string | null;
    /**
     * A request answered 401/419 while a user was signed in: ask the server who we are. If the session is gone the answer
     * arrives as a normal `sync` (logout event), so nothing fails silently. At most once per 2 s.
     */
    reportUnauthorized(): void;
    /** Before a request to `url`: a token app swaps an access token that is about to expire. Cookie apps do nothing. */
    beforeRequest(url: URL): Promise<void> | undefined;
    /** Còn đăng nhập không. App dùng token nạp token đã lưu rồi hỏi server; phiên cookie thì server đã dựng sẵn. */
    restore(): Promise<boolean>;
    /** Đăng nhập bằng mật khẩu; server từ chối thì ném lỗi. */
    signIn(username: string, password: string): Promise<this>;
    signOut(): Promise<this>;
    get isTransitioning(): boolean;
    /** Internal transport barrier: page responses cannot overwrite an in-flight login/logout. */
    beginClientTransition(): () => void;
    private get name();
    guard(name?: string | null): AuthService;
    check(): boolean;
    guest(): boolean;
    id(): string | number | null;
    user<T extends AuthUser = AuthUser>(): T | null;
    /** Call only after the server accepted login (including registration/OAuth). */
    login(user: AuthUser): this;
    /** Call only after the server confirmed logout or session expiry. */
    logout(): this;
    setUser(user: AuthUser | null, source?: AuthChange['source']): this;
    /** Authoritative page-data response. A snapshot replaces guards omitted by the server too. */
    sync(snapshot: unknown, source?: AuthChange['source']): this;
    /** Bootstrap only: restore the server session without reporting a new login. */
    initialize(snapshot: unknown): this;
    on(event: AuthEvent, callback: Listener): () => void;
    subscribe(callback: Listener): () => void;
    destroy(): void;
    private applySnapshot;
    private emit;
    static isSnapshot(value: any): value is AuthSnapshot;
    private static copyUser;
    private static sameUser;
}
export {};
//# sourceMappingURL=AuthService.d.ts.map