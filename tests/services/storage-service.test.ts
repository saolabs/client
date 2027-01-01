import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationInterface } from '../../src/core/contracts/ApplicationInterface';
import { Application } from '../../src/core/app/Application';
import { CoreServiceProvider } from '../../src/core/bootstrap/providers/CoreServiceProvider';
import { buildDefaultProviders } from '../../src/core/bootstrap/providers/default-providers';
import { LoggerService } from '../../src/core/services/LoggerService';
import { StorageService } from '../../src/core/services/StorageService';

/** What a reload does: the page's objects are gone, localStorage stays. */
function boot(): Application {
    StorageService.removeInstance();
    const app = new Application();
    new CoreServiceProvider(app).register();
    return app;
}

/** Node 25 has a `localStorage` of its own without methods, and jsdom does not replace it. */
let disk: Map<string, string>;
let full = false;
beforeEach(() => {
    disk = new Map();
    full = false;
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => disk.get(key) ?? null,
        setItem: (key: string, text: string) => {
            if (full) throw new DOMException('full', 'QuotaExceededError');
            disk.set(key, text);
        },
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
    StorageService.removeInstance();
});

describe('App.Storage', () => {
    it('survives a reload, apart from App.Store', () => {
        const app = boot();
        expect(app.Storage.set('theme', 'dark')).toBe(true);
        app.Store.set('cart', 3);
        expect(app.Storage.get('cart')).toBeNull();

        const reloaded = boot();
        expect(reloaded.Storage.get('theme')).toBe('dark');
        expect(reloaded.Storage).toBe(StorageService.instance());
    });

    it('counts the TTL in seconds, across a reload too', () => {
        vi.useFakeTimers();
        boot().Storage.set('draft', 'x', 60);
        vi.advanceTimersByTime(59_000);
        expect(boot().Storage.get('draft')).toBe('x');
        vi.advanceTimersByTime(2_000);
        expect(boot().Storage.get('draft', 'none')).toBe('none');
    });

    it('keeps what another tab wrote', () => {
        const here = new StorageService('tabs');
        const other = new StorageService('tabs');
        here.set('a', 1);
        other.set('b', 2);
        expect(here.get('b')).toBe(2);
        here.set('c', 3);
        other.remove('a');
        expect(here.getAll()).toEqual({ b: 2, c: 3 });
        here.destroy();
        here.set('d', 4);
        expect(other.getAllKeys()).toEqual(['b', 'c', 'd']);
    });

    it('starts and works in memory when the browser blocks localStorage', () => {
        const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!;
        try {
            for (const get of [() => { throw new DOMException('denied', 'SecurityError'); }, () => null, () => ({}), () => undefined]) {
                Object.defineProperty(globalThis, 'localStorage', { configurable: true, get });
                const app = boot();
                expect(app.Storage.set('theme', 'dark')).toBe(false);
                expect(app.Storage.get('theme')).toBe('dark');
                expect(app.Storage.remove('theme')).toBe(true);
            }
        } finally {
            Object.defineProperty(globalThis, 'localStorage', own);
        }
    });

    it('reports a full disk and a value JSON cannot hold, and later writes still work', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const storage = new StorageService('limits');
        const loop: any = {};
        loop.self = loop;
        expect(storage.set('loop', loop)).toBe(false);
        full = true;
        expect(storage.set('big', 'x')).toBe(false);
        expect(storage.get('big')).toBe('x');
        full = false;
        expect(storage.set('ok', 1)).toBe(true);
        expect(new StorageService('limits').getAll()).toEqual({ big: 'x', ok: 1 });
    });

    it('ignores foreign text under its key', () => {
        for (const text of ['"dark"', '[1]', '7', 'null', '{oops']) {
            disk.set('foreign', text);
            const storage = new StorageService('foreign');
            expect(storage.get('a')).toBeNull();
            expect(storage.set('a', 1)).toBe(true);
            expect(new StorageService('foreign').get('a')).toBe(1);
        }
    });
});

describe('the services an app is typed with exist', () => {
    it('App.Logger logs, and a project may register its own', () => {
        const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const app = boot();
        app.Logger.warn('low disk');
        expect(log).toHaveBeenCalledWith('low disk');

        const own = new LoggerService({ prefix: 'shop' });
        app.set('Logger', own);
        expect(app.Logger).toBe(own);
        new CoreServiceProvider(app).register();
        expect(app.Logger).toBe(own);
        expect(buildDefaultProviders({ services: { Logger: LoggerService } }).map(p => p.name)).toContain('Logger');
    });

    it('App.Event has the type of what runs', () => {
        const app: ApplicationInterface = boot();
        const seen: number[] = [];
        const off = app.Event.on('saved', (id: number) => seen.push(id));
        app.Event.emit('saved', 7);
        off();
        app.Event.emit('saved', 8);
        expect(seen).toEqual([7]);
    });
});
