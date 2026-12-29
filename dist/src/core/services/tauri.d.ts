export type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;
/** Calls a command of the Tauri app this page runs in; null in a plain browser. */
export declare function tauriInvoke(): Invoke | null;
//# sourceMappingURL=tauri.d.ts.map