import { afterEach, describe, expect, it, vi } from 'vitest';
import { ElectronSafeStorage, type SecureStorageBridge } from '../../src/core/services/ElectronSafeStorage';

afterEach(() => { delete (globalThis as any).saolaSecureStorage; vi.restoreAllMocks(); });

function fakeBridge(): { store: Map<string, string>; bridge: SecureStorageBridge } {
    const store = new Map<string, string>();
    return { store, bridge: {
        get: async key => store.get(key) ?? null,
        set: async (key, value) => { store.set(key, value); },
        delete: async key => { store.delete(key); },
    } };
}

describe('ElectronSafeStorage', () => {
    it('writes, reads and deletes through the preload bridge', async () => {
        const { store, bridge } = fakeBridge();
        const storage = new ElectronSafeStorage(bridge);
        await storage.set('{"a":"t"}');
        expect(store.get('saola.auth')).toBe('{"a":"t"}');
        expect(await new ElectronSafeStorage(bridge).get()).toBe('{"a":"t"}'); // a new launch reads it back
        await storage.clear();
        expect(store.size).toBe(0);
        expect(await storage.get()).toBeNull();
    });

    it('is found only when the preload exposes the three calls', () => {
        expect(ElectronSafeStorage.detect()).toBeNull();
        (globalThis as any).saolaSecureStorage = { get: async () => null };
        expect(ElectronSafeStorage.detect()).toBeNull();
        (globalThis as any).saolaSecureStorage = fakeBridge().bridge;
        expect(ElectronSafeStorage.detect()).toBeInstanceOf(ElectronSafeStorage);
    });

    it('falls back to memory once, without throwing, when the bridge fails', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const fail = async () => { throw new Error('encryption unavailable'); };
        const storage = new ElectronSafeStorage({ get: fail, set: fail, delete: fail });
        await storage.set('tok');
        expect(await storage.get()).toBe('tok');
        await storage.clear();
        expect(await storage.get()).toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
