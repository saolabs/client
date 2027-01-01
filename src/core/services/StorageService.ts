/**
 * StorageService — localStorage wrapper with TTL, events, import/export.
 *
 * Features:
 *   - get/set/remove/clear with TTL (seconds)
 *   - Event system: on('set', fn), on('set:key', fn), on('remove', fn)
 *   - Backup/restore, import/export (JSON)
 *   - Auto-cleans expired items on access
 *   - Without localStorage (blocked by the browser, Node) values live in memory for this page
 *
 * `App.Storage` is `StorageService.instance()`.
 */

// ─── Types ──────────────────────────────────────────────────────

interface StoredItem {
    value: any;
    timestamp: number;
    ttl?: number; // milliseconds
}

export type StorageEventCallback = (data?: any) => void;

// ─── StorageService ─────────────────────────────────────────────

export class StorageService {

    static instances: Map<string, StorageService> = new Map();

    static getInstance(key: string = 'default'): StorageService {
        if (!StorageService.instances.has(key)) {
            StorageService.instances.set(key, new StorageService(key));
        }
        return StorageService.instances.get(key)!;
    }

    static instance(key: string = 'default'): StorageService {
        return StorageService.getInstance(key);
    }

    static removeInstance(key: string = 'default'): void {
        StorageService.instances.delete(key);
    }

    private storageKey: string;
    private data: Record<string, StoredItem> = {};
    private listeners = new Map<string, StorageEventCallback[]>();
    private supported = false;
    /** The stored text `data` was read from or written as. */
    private raw: string | null = null;

    constructor(storageKey: string = 'saoview_storage') {
        this.storageKey = storageKey;
        // The app must start without it: reading the global throws when the browser blocks site data, Android WebView may
        // give null, and Node 25 an object without methods.
        try { this.supported = typeof localStorage !== 'undefined' && typeof localStorage?.getItem === 'function'; } catch { /* memory only */ }
        this.sync();
    }

    // ─── CRUD ───────────────────────────────────────────────────

    /**
     * Set value with optional TTL (in seconds).
     * Supports bulk set: set({ key1: val1, key2: val2 })
     * False: the value will not survive a reload (no localStorage, storage full) or cannot be written as JSON.
     */
    set(key: string | Record<string, any>, value?: any, ttl?: number | null): boolean {
        if (typeof key === 'object' && key !== null) {
            let ok = true;
            for (const [k, v] of Object.entries(key)) {
                if (!this.set(k, v, ttl)) ok = false;
            }
            return ok;
        }

        // Every write stores all keys: one value JSON cannot hold would block the others from then on.
        try { JSON.stringify(value); } catch (e) {
            console.error(`[StorageService] "${key}" cannot be stored as JSON:`, e);
            return false;
        }

        this.sync();
        const oldValue = this.data[key]?.value;
        const item: StoredItem = { value, timestamp: Date.now() };
        if (ttl != null && ttl > 0) item.ttl = ttl * 1000;

        this.data[key] = item;
        const saved = this.save();
        this.emit(`set:${key}`, { key, value, oldValue, ttl });
        this.emit('set', { key, value, oldValue, ttl });
        return saved;
    }

    /** Get value (null if expired or missing) */
    get<T = any>(key: string, defaultValue: T | null = null): T | null {
        this.sync();
        const item = this.data[key];
        if (!item) return defaultValue;

        if (this.isExpired(item)) {
            this.remove(key);
            return defaultValue;
        }

        return (item.value ?? defaultValue) as T;
    }

    /** Check if key exists and not expired */
    has(key: string): boolean {
        this.sync();
        const item = this.data[key];
        if (!item) return false;
        if (this.isExpired(item)) { this.remove(key); return false; }
        return true;
    }

    /** Remove key */
    remove(key: string): boolean {
        this.sync();
        if (!(key in this.data)) return false;
        const oldValue = this.data[key]?.value;
        delete this.data[key];
        this.save();
        this.emit(`remove:${key}`, { key, oldValue });
        this.emit('remove', { key, oldValue });
        return true;
    }

    /** Clear all storage data */
    clear(): void {
        this.sync();
        const oldData = { ...this.data };
        this.data = {};
        this.save();
        this.emit('clear', { oldData });
    }

    // ─── Query ──────────────────────────────────────────────────

    /** Get all non-expired values as plain object */
    getAll(): Record<string, any> {
        this.cleanExpired();
        const result: Record<string, any> = {};
        for (const [k, item] of Object.entries(this.data)) {
            result[k] = item.value;
        }
        return result;
    }

    /** All non-expired keys */
    getAllKeys(): string[] {
        this.cleanExpired();
        return Object.keys(this.data);
    }

    /** Number of stored items */
    size(): number {
        this.cleanExpired();
        return Object.keys(this.data).length;
    }

    isEmpty(): boolean {
        return this.size() === 0;
    }

    // ─── Import / Export / Backup ───────────────────────────────

    /** Export all data as JSON string */
    export(): string {
        return JSON.stringify(this.getAll(), null, 2);
    }

    /** Import data from JSON string */
    import(json: string): boolean {
        try {
            const parsed = JSON.parse(json);
            this.sync();
            for (const [k, v] of Object.entries(parsed)) {
                this.data[k] = { value: v, timestamp: Date.now() };
            }
            this.save();
            this.emit('import', { data: parsed });
            return true;
        } catch {
            return false;
        }
    }

    /** Create backup snapshot */
    backup(): { timestamp: number; key: string; data: Record<string, any> } {
        return { timestamp: Date.now(), key: this.storageKey, data: this.getAll() };
    }

    /** Restore from backup */
    restore(backup: { data: Record<string, any> }): boolean {
        if (!backup?.data) return false;
        this.data = {};
        for (const [k, v] of Object.entries(backup.data)) {
            this.data[k] = { value: v, timestamp: Date.now() };
        }
        this.save();
        this.emit('restore', { data: backup.data });
        return true;
    }

    // ─── Event System ───────────────────────────────────────────

    /** Subscribe to storage events. Returns unsubscribe function. */
    on(event: string, callback: StorageEventCallback): () => void {
        if (!this.listeners.has(event)) this.listeners.set(event, []);
        this.listeners.get(event)!.push(callback);
        return () => this.off(event, callback);
    }

    /** Unsubscribe from event */
    off(event: string, callback: StorageEventCallback): void {
        const list = this.listeners.get(event);
        if (!list) return;
        const filtered = list.filter((cb) => cb !== callback);
        filtered.length > 0 ? this.listeners.set(event, filtered) : this.listeners.delete(event);
    }

    // ─── Lifecycle ──────────────────────────────────────────────

    destroy(): void {
        this.listeners.clear();
        this.data = {};
        this.raw = null;
    }

    // ─── Private ────────────────────────────────────────────────

    private isExpired(item: StoredItem): boolean {
        if (!item.ttl) return false;
        return Date.now() > item.timestamp + item.ttl;
    }

    private cleanExpired(): void {
        this.sync();
        const expired = Object.keys(this.data).filter((key) => this.isExpired(this.data[key]));
        if (expired.length === 0) return;
        for (const key of expired) delete this.data[key];
        this.save();
    }

    /** Another tab may have written since the last access, and a write stores all keys: always start from the stored text. */
    private sync(): void {
        if (!this.supported) return;
        const raw = localStorage.getItem(this.storageKey);
        if (raw === this.raw) return;
        this.raw = raw;
        try {
            const parsed = raw ? JSON.parse(raw) : null;
            this.data = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch {
            this.data = {};
        }
    }

    private save(): boolean {
        if (!this.supported) return false;
        try {
            const raw = JSON.stringify(this.data);
            localStorage.setItem(this.storageKey, raw);
            this.raw = raw;
            return true;
        } catch (e) {
            console.error('[StorageService] Failed to save:', e);
            return false;
        }
    }

    private emit(event: string, data?: any): void {
        const cbs = this.listeners.get(event);
        if (!cbs) return;
        for (const cb of cbs) {
            try { cb(data); } catch (e) { console.error(`[StorageService] Event listener error (${event}):`, e); }
        }
    }
}
