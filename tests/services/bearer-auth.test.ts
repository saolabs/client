import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService, type AuthSnapshot } from '../../src/core/services/AuthService';
import { HttpService } from '../../src/core/services/HttpService';
import { BearerAuthClient, MemoryTokenStorage } from '../../src/core/services/BearerAuthClient';
import { app } from '../../src/core/helpers/app';

const snap = (user: { id: number; name: string } | null): AuthSnapshot => ({ version: 1, defaultGuard: 'web', guards: { web: { user } } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const API = 'https://api.example.test';
afterEach(() => { vi.unstubAllGlobals(); app().flush(); });

function setup(responses: Array<Response | Error>) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        const next = responses.shift();
        if (next instanceof Error) throw next;
        return next ?? json({});
    });
    vi.stubGlobal('fetch', fetchMock);
    const auth = new AuthService();
    app().instance('Auth', auth);
    const storage = new MemoryTokenStorage();
    const client = auth.useBearer({ apiUrl: API, storage, fetch: fetchMock as unknown as typeof fetch });
    return { auth, client, storage, calls };
}
const header = (init: RequestInit, name: string) => (init.headers as Record<string, string>)[name];

describe('BearerAuthClient', () => {
    it('logs in without cookies or CSRF, stores the token and publishes the user', async () => {
        const { auth, storage, calls } = setup([json({ token: '7|secret', auth: snap({ id: 7, name: 'Lan' }) })]);
        const login = vi.fn(); auth.on('login', login);
        await auth.client.login({ email: 'a@b.c', password: 'pw' });
        expect(calls[0].url).toBe(`${API}/api/auth/token`);
        expect(calls[0].init.credentials).toBe('omit');
        expect(header(calls[0].init, 'Authorization')).toBeUndefined();
        expect(header(calls[0].init, 'X-CSRF-TOKEN')).toBeUndefined();
        expect(JSON.parse(calls[0].init.body as string)).toMatchObject({ email: 'a@b.c', device_name: 'app' });
        expect(JSON.parse((await storage.get())!)).toMatchObject({ a: '7|secret', r: null });
        expect(auth.id()).toBe(7);
        expect(login).toHaveBeenCalledTimes(1);
    });

    it('sends the token through HttpService to the API origin only, never to another origin', async () => {
        const { auth, calls } = setup([json({ token: 't', auth: snap({ id: 1, name: 'x' }) })]);
        await auth.client.login({ email: 'a', password: 'b' });
        const http = new HttpService();
        await http.get(`${API}/api/todos`);
        await http.get('https://other.example.test/x');
        const mine = calls.find(c => c.url.startsWith(`${API}/api/todos`))!;
        const other = calls.find(c => c.url.startsWith('https://other.example.test'))!;
        expect(header(mine.init, 'Authorization')).toBe('Bearer t');
        expect(mine.init.credentials).toBe('omit');
        expect(header(other.init, 'Authorization')).toBeUndefined();
        http.destroy();
    });

    it('a failed login leaves no token and no user', async () => {
        const { auth, storage } = setup([json({ message: 'These credentials do not match our records.' }, 422)]);
        await expect(auth.client.login({ email: 'a', password: 'bad' })).rejects.toMatchObject({ status: 422 });
        expect(await storage.get()).toBeNull();
        expect(auth.check()).toBe(false);
    });

    it('logout clears the token and the user even when the server cannot be reached', async () => {
        const { auth, storage } = setup([json({ token: 't', auth: snap({ id: 1, name: 'x' }) }), new TypeError('offline')]);
        await auth.client.login({ email: 'a', password: 'b' });
        await auth.client.logout();
        expect(await storage.get()).toBeNull();
        expect(auth.check()).toBe(false);
        expect(auth.bearerFor(new URL(`${API}/api/todos`))).toBeNull();
    });

    it('restore drops a token the server no longer accepts (401) and keeps one it does', async () => {
        const a = setup([json({ message: 'Unauthenticated.' }, 401)]);
        await a.storage.set('old');
        const result = await (a.client as any).restore();
        expect(a.calls[0].init.headers).toMatchObject({ Authorization: 'Bearer old' });
        expect(result.guards.web.user).toBeNull();
        expect(await a.storage.get()).toBeNull();

        const b = setup([json({ auth: snap({ id: 2, name: 'Mai' }) })]);
        await b.storage.set('good');
        await (b.client as any).restore();
        expect(b.auth.id()).toBe(2);
        expect(await b.storage.get()).toBe('good');
    });

    it('a cookie session never gets an Authorization header', async () => {
        const calls: RequestInit[] = [];
        vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { calls.push(init); return json({}); }));
        app().instance('Auth', new AuthService());
        const http = new HttpService();
        await http.get(`${API}/x`);
        expect(header(calls[0], 'Authorization')).toBeUndefined();
        http.destroy();
    });

    describe('short-lived access token + rotating refresh token', () => {
        const pair = (n: number, ttl = 900) => json({ token: `a${n}`, refresh_token: `r${n}`, expires_in: ttl, auth: snap({ id: 1, name: 'x' }) });

        it('keeps the pair and swaps an expiring access token before the next request', async () => {
            vi.useFakeTimers();
            const { auth, storage, calls } = setup([pair(1, 60), pair(2), json({})]);
            await auth.client.login({ email: 'a', password: 'b' });
            expect(JSON.parse((await storage.get())!)).toMatchObject({ a: 'a1', r: 'r1' });
            vi.advanceTimersByTime(40_000); // inside the 30 s skew of a 60 s token
            await new HttpService().get(`${API}/api/todos`);
            const refresh = calls[1];
            expect(refresh.url).toBe(`${API}/api/auth/refresh`);
            expect(JSON.parse(refresh.init.body as string)).toEqual({ refresh_token: 'r1' });
            expect(header(calls[2].init, 'Authorization')).toBe('Bearer a2');
            vi.useRealTimers();
        });

        it('a 401 from the session check rotates once and retries', async () => {
            const { auth, storage, calls } = setup([pair(1), json({ message: 'no' }, 401), pair(2), json({ auth: snap({ id: 1, name: 'x' }) })]);
            await auth.client.login({ email: 'a', password: 'b' });
            await auth.client.refresh();
            expect(calls.map(c => c.url.replace(API, ''))).toEqual(['/api/auth/token', '/api/auth/session', '/api/auth/refresh', '/api/auth/session']);
            expect(JSON.parse((await storage.get())!).a).toBe('a2');
            expect(auth.id()).toBe(1);
        });

        it('a refused refresh token ends the login and clears storage', async () => {
            const { auth, storage } = setup([pair(1), json({}, 401), json({}, 401)]);
            await auth.client.login({ email: 'a', password: 'b' });
            const logout = vi.fn(); auth.on('logout', logout);
            await auth.client.refresh();
            expect(auth.id()).toBeNull();
            expect(await storage.get()).toBeNull();
            expect(logout).toHaveBeenCalledTimes(1);
        });

        it('a network failure while rotating keeps the tokens for the next try', async () => {
            vi.useFakeTimers();
            const { auth, storage } = setup([pair(1, 60), new TypeError('offline')]);
            await auth.client.login({ email: 'a', password: 'b' });
            vi.advanceTimersByTime(40_000);
            await new HttpService().get(`${API}/api/todos`).catch(() => {});
            expect(JSON.parse((await storage.get())!).r).toBe('r1');
            expect(auth.id()).toBe(1);
            vi.useRealTimers();
        });
    });

    describe('refresh token in an HttpOnly cookie', () => {
        const access = (n: number) => json({ token: `a${n}`, expires_in: 900, auth: snap({ id: 1, name: 'x' }) });
        function cookieSetup(responses: Array<Response | Error>) {
            const calls: Array<{ url: string; init: RequestInit }> = [];
            const fetchMock = vi.fn(async (url: string, init: RequestInit) => { calls.push({ url, init }); return (responses.shift() as Response) ?? json({}); });
            const auth = new AuthService();
            app().instance('Auth', auth);
            const storage = new MemoryTokenStorage();
            const client = auth.useBearer({ apiUrl: API, storage, refreshCookie: true, fetch: fetchMock as unknown as typeof fetch });
            return { auth, client, storage, calls };
        }

        it('sends the marker header with credentials, never holds or persists a refresh token', async () => {
            const { auth, storage, calls } = cookieSetup([access(1)]);
            await auth.client.login({ email: 'a', password: 'b' });
            expect(header(calls[0].init, 'x-saola-refresh')).toBe('cookie');
            expect(calls[0].init.credentials).toBe('include');
            expect(await storage.get()).toBeNull();
        });

        it('a reload gets a new access token from the cookie, with an empty body', async () => {
            const { auth, calls } = cookieSetup([access(2), json({ auth: snap({ id: 1, name: 'x' }) })]);
            await auth.client.restore();
            expect(calls[0].url).toBe(`${API}/api/auth/refresh`);
            expect(JSON.parse(calls[0].init.body as string)).toEqual({});
            expect(calls[0].init.credentials).toBe('include');
            expect(auth.id()).toBe(1);
            expect(header(calls[1].init, 'Authorization')).toBe('Bearer a2');
        });

        it('no cookie (401) means signed out and nothing is stored', async () => {
            const { auth, storage } = cookieSetup([json({}, 401)]);
            await auth.client.restore();
            expect(auth.id()).toBeNull();
            expect(await storage.get()).toBeNull();
        });
    });
});

it('đăng xuất mặc định gọi đúng route thu hồi token', async () => {
    const calls: string[] = [];
    const auth = new AuthService();
    const client = new BearerAuthClient(auth, {
        apiUrl: 'https://api.example.test',
        fetch: (async (url: string) => { calls.push(new URL(url).pathname); return new Response(null, { status: 204 }); }) as typeof fetch,
    });
    await client.logout().catch(() => {});
    expect(calls).toEqual(['/api/auth/logout']);
});
