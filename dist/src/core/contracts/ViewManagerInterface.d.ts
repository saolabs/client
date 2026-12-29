import type { ViewInterface } from "./ViewInterface.js";
import type { ApplicationInterface } from "./ApplicationInterface.js";
import { RouterNavigationType } from "./RouterInterface.js";
export interface ActiveViewInfo {
    view: ViewInterface;
    path: string;
    isLayout: boolean;
    isActive: boolean;
}
export interface ViewManagerInterface {
    [key: string]: any;
    /** Set DI container */
    setApp(app: ApplicationInterface): void;
    /** Set root DOM container */
    setContainer(container: HTMLElement): void;
    /** Get root container */
    getContainer(): HTMLElement | null;
    /** Register view modules by name */
    setViewRegistry(registry: Record<string, ((...args: any[]) => any) | (() => Promise<any>)>): void;
    /** Register a single view module */
    registerView(name: string, loader: ((...args: any[]) => any) | (() => Promise<any>)): void;
    /** Static middleware aliases for a routed view, available before factory execution. */
    getViewMiddleware?(name: string): readonly string[];
    /** Initialize with optional config */
    init(config?: {
        container?: HTMLElement | string;
        registry?: Record<string, any>;
        systemData?: Record<string, any>;
        sharedData?: Record<string, any>;
        revision?: string;
        contextViews?: string;
        dataEndpoint?: string;
        fetchOptions?: Record<string, any>;
    }): void;
    /** Apply a newer server-authoritative view context. Returns true when changed. */
    applyViewContext?(state: Record<string, any>): boolean;
    /** A changed view namespace needs a full document load before it can be applied safely. */
    requiresReloadForViewContext?(state: Record<string, any>): boolean;
    /** Current server view-context fingerprint. */
    getContextRevision?(): string | null;
    getSite?(): Readonly<Record<string, any>>;
    /** Mount a view by name — main entry point */
    mountView(name: string, data?: Record<string, any>, route?: any, navigationType?: RouterNavigationType): any;
    /**
     * Hydrate a server-side rendered view.
     * data PHẢI có __SSR_VIEW_ID__ — viewId mà Blade dùng để prefix element classes.
     */
    hydrateView(name: string, data: Record<string, any> & {
        __SSR_VIEW_ID__: string;
    }, route?: any): any;
    /** Còn SSR boot chưa consume? (route đầu tiên nên hydrate thay vì mount) */
    hasSSRBoot?(): boolean;
    /** View the server rendered for the first page, not consumed */
    ssrBootView?(): string | null;
    /** `view` is the error page of a live server, and this app can hydrate it */
    isServerErrorView?(view: string): boolean;
    /** Dist build: the view that asks the server what a URL outside the route table is; null when there is no server to ask */
    unroutedView?(): string | null;
    /** Lấy + consume viewId SSR cho view name (chỉ trả 1 lần, cho route đầu) */
    consumeSSRViewId?(viewName: string): string | null;
    /** Unmount all active views */
    unmountAll(): void;
    /** Unmount a specific view by path */
    /** Get currently active page view */
    getCurrentView(): ViewInterface | null;
    /** Get current layout view */
    getCurrentLayout(): ViewInterface | null;
    /** Get full view stack */
    getViewStack(): ViewInterface[];
    /** Check if a view is mounted */
    isViewMounted(path: string): boolean;
    /** Invalidate async work of the navigation currently being rendered. */
    cancelNavigation?(): void;
    /** Full destroy */
    destroy(): void;
    /**
     * generateViewId — tạo unique ID cho mỗi view instance.
     * Compiled output gọi: App.View.generateViewId()
     */
    generateViewId(): string;
    /**
     * exists — kiểm tra view đã đăng ký trong registry chưa.
     * Dùng bởi @includeIf directive.
     */
    exists(name: string): boolean;
    /**
     * view — lấy view instance từ registry, có thể cache.
     */
    /** Tạo View instance; hỗ trợ registry lazy (`() => import(...)`) — dùng cho view cấp route. */
    view(name: string, data: Record<string, any>, cache: boolean): Promise<any>;
    /** Bản đồng bộ cho `@include`/`@extends`; view lazy chưa preload → null. */
    resolveViewSync(name: string, data: Record<string, any>, cache: boolean): any;
    /** Nạp trước view lazy để dùng được đồng bộ sau đó. */
    preloadView(name: string): Promise<boolean>;
}
//# sourceMappingURL=ViewManagerInterface.d.ts.map