import { type TokenStorage } from './BearerAuthClient.js';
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
export declare class ElectronSafeStorage implements TokenStorage {
    private readonly bridge;
    private readonly key;
    private readonly memory;
    private warned;
    constructor(bridge: SecureStorageBridge, key?: string);
    /** The storage for the Electron app this page runs in, or null elsewhere. */
    static detect(key?: string): ElectronSafeStorage | null;
    get(): Promise<string | null>;
    set(token: string): Promise<void>;
    clear(): Promise<void>;
    private degrade;
}
//# sourceMappingURL=ElectronSafeStorage.d.ts.map