import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeychainTokenStorage } from '../../src/core/services/KeychainTokenStorage';

afterEach(() => { delete (globalThis as any).__TAURI_INTERNALS__; vi.restoreAllMocks(); });

function fakeKeychain() {
    const store = new Map<string, string>();
    const invoke = vi.fn(async (command: string, args: any) => {
        if (command === 'secure_get') return store.get(args.key) ?? null;
        if (command === 'secure_set') { store.set(args.key, args.value); return null; }
        if (command === 'secure_delete') { store.delete(args.key); return null; }
        throw new Error('unknown command');
    });
    return { store, invoke };
}

describe('KeychainTokenStorage', () => {
    it('writes, reads and deletes through the Tauri commands', async () => {
        const { store, invoke } = fakeKeychain();
        const storage = new KeychainTokenStorage(invoke);
        await storage.set('{"a":"t"}');
        expect(store.get('saola.auth')).toBe('{"a":"t"}');
        expect(await new KeychainTokenStorage(invoke).get()).toBe('{"a":"t"}'); // a new launch reads it back
        await storage.clear();
        expect(store.size).toBe(0);
        expect(await storage.get()).toBeNull();
    });

    it('is found only inside a Tauri app', () => {
        expect(KeychainTokenStorage.detect()).toBeNull();
        (globalThis as any).__TAURI_INTERNALS__ = { invoke: fakeKeychain().invoke };
        expect(KeychainTokenStorage.detect()).toBeInstanceOf(KeychainTokenStorage);
    });

    it('falls back to memory once, without throwing, when the keychain is unavailable', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const storage = new KeychainTokenStorage(async () => { throw new Error('keychain unavailable on this platform'); });
        await storage.set('tok');
        expect(await storage.get()).toBe('tok');
        await storage.clear();
        expect(await storage.get()).toBeNull();
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
