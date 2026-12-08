import type { AuthService } from './AuthService.js';
export interface AuthTabSyncOptions {
    /** What to do once another tab (or a 401) shows the signed-in user is gone or changed. Default: reload the page. */
    onSessionChanged?: () => void;
    /** Fewest ms between server checks triggered by focus/visibility (default 15000). */
    minInterval?: number;
    channel?: string;
}
/**
 * Keeps a cookie-session page honest when the session changes elsewhere: logout in another tab, an expired session, a
 * restored bfcache page. The server is asked who we are (never trusted from the message), and when the signed-in identity
 * differs from what this page was built for, the page reloads: its SSR content, cached page data and route guards all
 * belonged to the old identity, so reloading is the only answer that cannot leave a half-working page behind.
 */
export declare class AuthTabSync {
    private readonly auth;
    private readonly options;
    private channel;
    private lastCheck;
    private stops;
    constructor(auth: AuthService, options?: AuthTabSyncOptions);
    start(): () => void;
    stop(): void;
    /** Ask the server who we are; `force` skips the throttle (another tab just told us something changed). */
    check(force: boolean): void;
    private sessionChanged;
}
//# sourceMappingURL=AuthTabSync.d.ts.map