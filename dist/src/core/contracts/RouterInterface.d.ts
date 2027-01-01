import type { ViewManagerInterface } from "./ViewManagerInterface.js";
import type { ClientMiddlewareConfig } from '../routers/ClientMiddleware.js';
export type RouterNavigationType = 'push' | 'pop';
export type RouterMode = 'history' | 'hash';
export interface RouteInterface {
    name: string;
    path: string;
    query?: Record<string, any>;
    params?: Record<string, any>;
    [key: string]: any;
}
export interface ActiveRouteInterface {
    route: RouteInterface;
    $query: Record<string, any>;
    $params: Record<string, any>;
    $urlPath: string;
    /** Request URI = path + query (không gồm hash) — cache key phía ViewManager */
    $uri?: string;
    $fragment: string;
    new (route: RouteInterface, urlPath: string, fragment: string): ActiveRouteInterface;
    setQuery(query: Record<string, any>): void;
    getParam(key: string, defaultValue?: any): any;
    getQuery(key: string, defaultValue?: any): any;
    getParams(): Record<string, any>;
    query(name: string): any;
    param(name: string): any;
    [key: string]: any;
}
export interface RouterInterface {
    /** Set DI container */
    setApp(app: any): this;
    /** Set ViewManager for view mounting */
    setViewManager(vm: ViewManagerInterface): this;
    /** Router mode: history or hash */
    setMode(mode: RouterMode): this;
    /** Add a route */
    addRoute(path: string, component: string, options?: any): this;
    /** Add multiple routes */
    addRoutes(routes: any[]): this;
    /** Navigate to a path */
    navigate(path: string): void;
    /** Navigate to a named route */
    navigateTo(routeName: string, params?: Record<string, any>): void;
    /** Replace current route */
    replace(path: string): void;
    /** Generate URL for a named route */
    getURL(name: string, params?: Record<string, any>): string | null;
    /** URL of a named route in any context: relative in this context, absolute on the right host otherwise ('' if unknown). */
    href(name: string, params?: Record<string, any>, options?: {
        absolute?: boolean;
    }): string;
    /** href() then navigate: SPA within this context, a page load otherwise. */
    go(name: string, params?: Record<string, any>): void;
    /** One step back in the history. */
    back(): void;
    /** One step forward in the history. */
    forward(): void;
    /** The open route, in the shape every platform shares; null before the first navigation. */
    current(): {
        name: string;
        path: string;
        params: Record<string, any>;
        query: Record<string, any>;
    } | null;
    /** Get current route */
    getCurrentRoute(): ActiveRouteInterface | null;
    /** The signal aborts when a newer navigation supersedes the current one. */
    beforeEach(guard: (to: ActiveRouteInterface, from: ActiveRouteInterface, urlPath: string, signal: AbortSignal) => boolean | Promise<boolean>): this;
    /** Add a guard next to the others; returning false stops the navigation. Returns a function that removes it. */
    addNavigationGuard(guard: (to: any, from: any, urlPath: string, signal: AbortSignal) => boolean | Promise<boolean>): () => void;
    useMiddleware(config: ClientMiddlewareConfig): () => void;
    /** Đăng ký hook sau điều hướng; trả về hàm huỷ đăng ký. Nhiều hook cùng sống được. */
    afterEach(hook: (to: ActiveRouteInterface, from: ActiveRouteInterface) => void): () => void;
    /** Start listening to URL changes */
    start(skipInitial?: boolean): void;
    /** Stop listening */
    stop(): void;
    /** Full destroy */
    destroy(): void;
    getFullUrl(): string;
}
//# sourceMappingURL=RouterInterface.d.ts.map