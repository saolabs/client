/** Calls a command of the Tauri app this page runs in; null in a plain browser. */
export function tauriInvoke() {
    const tauri = globalThis.__TAURI_INTERNALS__;
    return typeof tauri?.invoke === 'function' ? tauri.invoke.bind(tauri) : null;
}
//# sourceMappingURL=tauri.js.map