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
export class AuthTabSync {
    private channel: BroadcastChannel | null = null;
    private lastCheck = 0;
    private stops: Array<() => void> = [];

    constructor(private readonly auth: AuthService, private readonly options: AuthTabSyncOptions = {}) {}

    start(): () => void {
        if (typeof window === 'undefined' || this.stops.length) return () => this.stop();
        const name = this.options.channel ?? 'saola:auth';
        try { this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : null; } catch { this.channel = null; }
        const channel = this.channel;
        if (channel) {
            channel.onmessage = () => this.check(true);
            this.stops.push(() => { channel.onmessage = null; channel.close(); });
        }
        this.stops.push(this.auth.on('change', change => {
            if (change.source === 'login' || change.source === 'logout') channel?.postMessage({ guard: change.guard });
            // Authoritative server answer (page data, session check, 401 follow-up) says a different identity than the page had.
            else if (change.previousUser?.id !== change.user?.id) this.sessionChanged();
        }));
        const visible = () => { if (document.visibilityState === 'visible') this.check(false); };
        const focus = () => this.check(false);
        const show = (event: PageTransitionEvent) => { if (event.persisted) this.check(true); };
        document.addEventListener('visibilitychange', visible);
        window.addEventListener('focus', focus);
        window.addEventListener('pageshow', show);
        this.stops.push(() => {
            document.removeEventListener('visibilitychange', visible);
            window.removeEventListener('focus', focus);
            window.removeEventListener('pageshow', show);
        });
        return () => this.stop();
    }

    stop(): void { for (const stop of this.stops.splice(0)) stop(); this.channel = null; }

    /** Ask the server who we are; `force` skips the throttle (another tab just told us something changed). */
    check(force: boolean): void {
        const client = this.auth.client;
        if (!client.available || this.auth.isTransitioning) return;
        const now = Date.now();
        if (!force && now - this.lastCheck < (this.options.minInterval ?? 15000)) return;
        this.lastCheck = now;
        void client.refresh().catch(() => { /* offline or aborted: the next trigger tries again */ });
    }

    private sessionChanged(): void {
        if (this.options.onSessionChanged) return this.options.onSessionChanged();
        // Never reload twice within a few seconds: a server that keeps disagreeing must not trap the tab in a loop.
        const key = 'saola:auth-reload';
        try {
            const last = Number(sessionStorage.getItem(key) ?? 0);
            if (Date.now() - last < 5000) return;
            sessionStorage.setItem(key, String(Date.now()));
        } catch { /* storage blocked: reload anyway */ }
        window.location.reload();
    }
}
