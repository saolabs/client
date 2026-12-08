import { MemoryTokenStorage } from './BearerAuthClient.js';
/**
 * Keeps the login tokens in an Electron app's `safeStorage` (the operating system's keychain encrypts them) through the three
 * calls the app's preload exposes as `window.saolaSecureStorage`, so the session survives restarting the app and never sits
 * in script-readable storage. When the bridge fails (no keychain, a locked store) it falls back to memory for that run and
 * says so once. The `KeychainTokenStorage` counterpart for Tauri has the same behaviour.
 */
export class ElectronSafeStorage {
    constructor(bridge, key = 'saola.auth') {
        this.bridge = bridge;
        this.key = key;
        this.memory = new MemoryTokenStorage();
        this.warned = false;
    }
    /** The storage for the Electron app this page runs in, or null elsewhere. */
    static detect(key) {
        const bridge = globalThis.saolaSecureStorage;
        return bridge && typeof bridge.get === 'function' && typeof bridge.set === 'function' && typeof bridge.delete === 'function'
            ? new ElectronSafeStorage(bridge, key) : null;
    }
    async get() {
        try {
            const value = await this.bridge.get(this.key);
            return typeof value === 'string' ? value : this.memory.get();
        }
        catch (error) {
            return this.degrade(error) ?? this.memory.get();
        }
    }
    async set(token) {
        this.memory.set(token);
        try {
            await this.bridge.set(this.key, token);
        }
        catch (error) {
            this.degrade(error);
        }
    }
    async clear() {
        this.memory.clear();
        try {
            await this.bridge.delete(this.key);
        }
        catch (error) {
            this.degrade(error);
        }
    }
    degrade(error) {
        if (!this.warned) {
            this.warned = true;
            console.warn('[Auth] Secure storage unavailable, keeping the session in memory only:', error);
        }
        return null;
    }
}
//# sourceMappingURL=ElectronSafeStorage.js.map