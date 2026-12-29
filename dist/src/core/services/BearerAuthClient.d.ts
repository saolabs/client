import { AuthService, type AuthSnapshot } from './AuthService.js';
/** Where the tokens live between launches (one string: JSON of the pair). Implement it with the OS keychain on a device; the default is memory only. */
export interface TokenStorage {
    get(): string | null | Promise<string | null>;
    set(token: string): void | Promise<void>;
    clear(): void | Promise<void>;
}
export interface BearerAuthConfig {
    /** Origin of the API. The token is sent here and nowhere else. */
    apiUrl: string;
    endpoints?: {
        session: string;
        login: string;
        logout: string;
        refresh?: string;
    };
    usernameField?: string;
    /** Sent with login so the server can name (and later revoke) this device's token. */
    deviceName?: string;
    storage?: TokenStorage;
    /**
     * Keep the refresh token in an HttpOnly cookie the server sets (header `x-saola-refresh: cookie`): script never sees it, and
     * nothing but the short-lived access token is in memory. Only for an app on the API's own site (same site, SameSite=Strict);
     * Tauri/mobile apps have no such cookie jar and keep the default. The access token is not persisted: a reload gets a new one
     * from the cookie.
     */
    refreshCookie?: boolean;
    fetch?: typeof fetch;
}
export declare class MemoryTokenStorage implements TokenStorage {
    private token;
    get(): string | null;
    set(token: string): void;
    clear(): void;
}
/**
 * Token transport for apps that are not served by the API's own origin (Tauri, mobile, static hosting): no cookie and no CSRF
 * token exist there, so every call carries `Authorization: Bearer` and `credentials: 'omit'`. It exposes the same
 * login/logout/refresh surface as `AuthClient`, so views do not care which one is behind `App.Auth.client`.
 * A browser page that the server renders (SSR) must keep using the cookie session: a token in JS-readable storage is exactly
 * what an XSS steals, and the server cannot see it while rendering.
 */
export declare class BearerAuthClient {
    private readonly auth;
    private readonly config;
    private token;
    private refreshToken;
    private expiresAt;
    private queue;
    private disposed;
    private readonly origin;
    private readonly storage;
    readonly providers: never[];
    constructor(auth: AuthService, config: BearerAuthConfig);
    get available(): boolean;
    get csrfToken(): null;
    get usernameField(): string;
    get authenticated(): boolean;
    /** Whether `url` is on the API origin (the only place the tokens go). */
    owns(url: URL): boolean;
    /** The token for a request to `url`, or null when it must not carry one (another origin, or signed out). */
    bearerFor(url: URL): string | null;
    /** Load the stored token and ask the server who it belongs to; an expired token is discarded. */
    restore(): Promise<AuthSnapshot>;
    login(credentials: Record<string, string | boolean>): Promise<AuthSnapshot>;
    /**
     * Sign in on a page that must run in the person's own browser (Google refuses web views). `start` opens there with a secret
     * `state`; the server ends on a link of the app's URL scheme that carries a single-use `ticket`, and `exchange` answers the
     * ticket together with that `state` with the payload of `login`. Null when the person did not come back.
     */
    oauth(start: string, exchange: string, scheme: string): Promise<AuthSnapshot | null>;
    /** Take the tokens and the user a successful sign-in answers with. */
    private open;
    logout(): Promise<AuthSnapshot>;
    refresh(): Promise<AuthSnapshot>;
    /** True when the access token is missing or about to expire and a refresh token can replace it. */
    needsRotation(): boolean;
    /** Before a request: swap an expiring access token for a new one (serialised with login/logout). Never throws. */
    ensureFresh(): Promise<void>;
    /** Spend the refresh token. 401 = refused (the login is over); 409 = another tab got there first, adopt its result. */
    private rotate;
    private load;
    private keep;
    private cookieHeader;
    destroy(): void;
    private forget;
    private enqueue;
    /** `action`: one of the configured endpoints, or an address on the API origin. */
    private call;
}
//# sourceMappingURL=BearerAuthClient.d.ts.map