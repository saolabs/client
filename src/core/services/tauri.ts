export type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

/** Calls a command of the Tauri app this page runs in; null in a plain browser. */
export function tauriInvoke(): Invoke | null {
    const tauri = (globalThis as { __TAURI_INTERNALS__?: { invoke?: Invoke } }).__TAURI_INTERNALS__;
    return typeof tauri?.invoke === 'function' ? tauri.invoke.bind(tauri) : null;
}
