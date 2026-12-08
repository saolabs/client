import { MemoryTokenStorage, type TokenStorage } from './BearerAuthClient.js';

/** What an Electron preload script exposes to the page (`contextBridge.exposeInMainWorld('saolaSecureStorage', …)`). */
export interface SecureStorageBridge {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
}

/**
 * Keeps the login tokens in an Electron app's `safeStorage` (the operating system's keychain encrypts them) through the three
 * calls the app's preload exposes as `window.saolaSecureStorage`, so the session survives restarting the app and never sits
 * in script-readable storage. When the bridge fails (no keychain, a locked store) it falls back to memory for that run and
 * says so once. The `KeychainTokenStorage` counterpart for Tauri has the same behaviour.
 */
export class ElectronSafeStorage implements TokenStorage {
    private readonly memory = new MemoryTokenStorage();
    private warned = false;

    constructor(private readonly bridge: SecureStorageBridge, private readonly key = 'saola.auth') {}

    /** The storage for the Electron app this page runs in, or null elsewhere. */
    static detect(key?: string): ElectronSafeStorage | null {
        const bridge = (globalThis as { saolaSecureStorage?: Partial<SecureStorageBridge> }).saolaSecureStorage;
        return bridge && typeof bridge.get === 'function' && typeof bridge.set === 'function' && typeof bridge.delete === 'function'
            ? new ElectronSafeStorage(bridge as SecureStorageBridge, key) : null;
    }

    async get(): Promise<string | null> {
        try {
            const value = await this.bridge.get(this.key);
            return typeof value === 'string' ? value : this.memory.get();
        } catch (error) { return this.degrade(error) ?? this.memory.get(); }
    }

    async set(token: string): Promise<void> {
        this.memory.set(token);
        try { await this.bridge.set(this.key, token); } catch (error) { this.degrade(error); }
    }

    async clear(): Promise<void> {
        this.memory.clear();
        try { await this.bridge.delete(this.key); } catch (error) { this.degrade(error); }
    }

    private degrade(error: unknown): null {
        if (!this.warned) {
            this.warned = true;
            console.warn('[Auth] Secure storage unavailable, keeping the session in memory only:', error);
        }
        return null;
    }
}
