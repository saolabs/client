import { MemoryTokenStorage } from './BearerAuthClient.js';
/**
 * Keeps the login tokens in the operating system's keychain through a Tauri app's `secure_get / secure_set / secure_delete`
 * commands, so the session survives restarting the app and never sits in script-readable storage (localStorage, cookies).
 * When the keychain cannot be used (a platform without one, a locked store) it falls back to memory for that run and says
 * so once, so the app still works and simply asks for a sign-in next launch.
 */
export class KeychainTokenStorage {
    constructor(invoke, key = 'saola.auth') {
        this.invoke = invoke;
        this.key = key;
        this.memory = new MemoryTokenStorage();
        this.warned = false;
    }
    /** The storage for the Tauri app this page runs in, or null in a plain browser. */
    static detect(key) {
        const invoke = globalThis.__TAURI_INTERNALS__?.invoke;
        return typeof invoke === 'function' ? new KeychainTokenStorage(invoke.bind(globalThis.__TAURI_INTERNALS__), key) : null;
    }
    async get() {
        try {
            const value = await this.invoke('secure_get', { key: this.key });
            return typeof value === 'string' ? value : this.memory.get();
        }
        catch (error) {
            return this.degrade(error) ?? this.memory.get();
        }
    }
    async set(token) {
        this.memory.set(token);
        try {
            await this.invoke('secure_set', { key: this.key, value: token });
        }
        catch (error) {
            this.degrade(error);
        }
    }
    async clear() {
        this.memory.clear();
        try {
            await this.invoke('secure_delete', { key: this.key });
        }
        catch (error) {
            this.degrade(error);
        }
    }
    degrade(error) {
        if (!this.warned) {
            this.warned = true;
            console.warn('[Auth] Keychain unavailable, keeping the session in memory only:', error);
        }
        return null;
    }
}
//# sourceMappingURL=KeychainTokenStorage.js.map