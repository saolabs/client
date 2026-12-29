import { type TokenStorage } from './BearerAuthClient.js';
import { type Invoke } from './tauri.js';
/**
 * Keeps the login tokens in the operating system's keychain through a Tauri app's `secure_get / secure_set / secure_delete`
 * commands, so the session survives restarting the app and never sits in script-readable storage (localStorage, cookies).
 * When the keychain cannot be used (a platform without one, a locked store) it falls back to memory for that run and says
 * so once, so the app still works and simply asks for a sign-in next launch.
 */
export declare class KeychainTokenStorage implements TokenStorage {
    private readonly invoke;
    private readonly key;
    private readonly memory;
    private warned;
    constructor(invoke: Invoke, key?: string);
    /** The storage for the Tauri app this page runs in, or null in a plain browser. */
    static detect(key?: string): KeychainTokenStorage | null;
    get(): Promise<string | null>;
    set(token: string): Promise<void>;
    clear(): Promise<void>;
    private degrade;
}
//# sourceMappingURL=KeychainTokenStorage.d.ts.map