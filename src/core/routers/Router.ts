/**
 * Router — SPA Router cho SaoView v3.
 *
 * Port từ core/Router nhưng nhẹ hơn (~400 dòng thay vì 960),
 * tích hợp trực tiếp với ViewManager mới.
 *
 * Features:
 *   - History API / Hash mode
 *   - Laravel-style route patterns: {param}, {param?}
 *   - Navigation guards (beforeEach, afterEach)
 *   - Named routes + URL generation
 *   - Auto navigation (link interception)
 *   - Route caching (pattern match + ActiveRoute)
 *   - Browser back/forward handling
 */

import type { ViewManagerInterface } from "../contracts/ViewManagerInterface.js";
import {app as application} from '../helpers/app.js';
import {ClientMiddlewareRegistry, type ClientMiddlewareConfig} from './ClientMiddleware.js';
import {hrefPath} from './hrefPath.js';

// ─── Types ──────────────────────────────────────────────────────

export interface RouteDefinition {
    /** URL pattern: '/users/{id}', '/posts/{page?}' */
    path: string;
    /** View name: 'web.home', 'layouts.main' */
    component?: string;
    /** Worker-stable alias retained by the server route registry. */
    logicalComponent?: string;
    /** @deprecated Use component */
    view?: string;
    /** Named route identifier */
    name?: string;
    /** Route metadata (auth, roles, etc.) */
    meta?: Record<string, any>;
    /**
     * Route con — path nối vào path cha, `meta` kế thừa từ cha (con ghi đè khi
     * trùng key). Chỉ là tầng CẤU HÌNH: bảng route vẫn phẳng sau khi flatten.
     *
     * Việc giữ nguyên view cha khi chuyển giữa các con là do chuỗi layout lo
     * (`@extends` + `@useBlock`) — view con khai báo cha bằng `@extends`, và
     * `ViewManager` tái dùng đúng instance layout đang active thay vì render
     * lại. Xem docs/GAPS_AND_ROADMAP.md §2.17.
     */
    children?: RouteDefinition[];
}

export interface Route {
    path: string;
    component?: string;
    /** @deprecated */
    view?: string;
    name?: string;
    params?: Record<string, string>;
    query?: Record<string, string>;
    meta?: Record<string, any>;
}

export interface RouteMatch {
    route: Route;
    params: Record<string, string>;
}

export interface RouterConfig {
    mode?: 'history' | 'hash';
    base?: string;
    defaultRoute?: string;
    routes?: RouteDefinition[];
    allRoutes?: RouteDefinition[];
    beforeEach?: NavigationGuard;
    afterEach?: AfterNavigationHook;
    /** Context of this page (bootstrap `context`): the routes above belong to it. */
    context?: string;
    /** Linkable routes and local host overrides: full name → [context, path, optional host override]. */
    links?: Record<string, [string, string, string[]?]>;
    /** Every context: `as` (route name prefix, default the slug) and the hosts it claims (first = canonical). */
    contexts?: Record<string, { as?: string; hosts?: string[] }>;
    /** Primary origin for host-less contexts seen from a claimed host (`sao.primary_host`, else APP_URL). */
    primary?: string;
    /**
     * Where each context is served in this build (static/Tauri/mobile dist, from `productionUrl` / `apiUrl`): href() to another
     * context is `url` + path (`hash`: `url/#path` for a hash-router SPA); the same context stays a relative path.
     * When a context is listed here its host rules above are not used for links to it.
     */
    origins?: Record<string, { url: string; hash?: boolean }>;
}

export interface HrefOptions {
    /** Always an absolute URL, even in the same context. */
    absolute?: boolean;
}

/** href() could not resolve a route name or build its URL. */
export class HrefError extends Error {}

type HrefTarget = [context: string | null, path: string, hosts?: string[]];

export type NavigationGuard = (to: Route, from: ActiveRoute | null, urlPath: string, signal: AbortSignal) => boolean | Promise<boolean>;
export type AfterNavigationHook = (to: Route, from: ActiveRoute | null) => void;
type NavigationType = 'push' | 'replace' | 'pop' | 'initial';
type NavigationRequest = { id: number; path: string; type: NavigationType };

// ─── ActiveRoute ────────────────────────────────────────────────

export class ActiveRoute {
    public readonly $route: Route;
    public readonly $urlPath: string;
    /** Request URI = path + query string (KHÔNG gồm hash) — dùng làm cache key */
    public readonly $uri: string;
    public readonly $params: Record<string, string>;
    public readonly $query: Record<string, string>;
    public readonly $fragment: string;

    constructor(
        route: Route,
        urlPath: string,
        params: Record<string, string> = {},
        query: Record<string, string> = {},
        fragment: string = '',
        uri?: string
    ) {
        this.$route = route;
        this.$urlPath = urlPath;
        this.$uri = uri ?? urlPath;
        this.$params = params;
        this.$query = query;
        this.$fragment = fragment;

        // Dynamic param access: activeRoute.id → activeRoute.$params.id
        for (const key of Object.keys(params)) {
            Object.defineProperty(this, key, {
                get: () => this.$params[key],
                enumerable: true,
                configurable: false,
            });
        }
        for (const key of Object.keys(query)) {
            if (!(key in this)) {
                Object.defineProperty(this, key, {
                    get: () => this.$query[key],
                    enumerable: true,
                    configurable: true,
                });
            }
        }
    }

    setQuery(query: Record<string, string>): void {
        if (typeof query !== 'object' || query === null) return;
        for (const key in query) {
            this.$query[key] = query[key];
            if (!(key in this)) {
                Object.defineProperty(this, key, {
                    get: () => this.$query[key],
                    enumerable: true,
                    configurable: true,
                });
            }
        }
    }

    getPath(): string { return this.$urlPath; }
    getParams(): Record<string, string> { return this.$params; }
    getParam(name: string): string | null { return this.$params[name] ?? null; }
    getQuery(): Record<string, string> { return this.$query; }
    param(name: string): string | null { return this.$params[name] ?? null; }
    query(name: string): string | null { return this.$query[name] ?? null; }
}

// ─── Router ─────────────────────────────────────────────────────

export class Router {
    /** Global active route (static access) */
    public static activeRoute: ActiveRoute | null = null;

    /** ViewManager integration */
    private viewManager: ViewManagerInterface | null = null;

    /** App reference */
    private App: any = null;

    /** Route table */
    private routes: Array<{ path: string; component: string; options: any }> = [];

    /** Named routes config */
    private routeConfigs: Record<string, RouteDefinition> = {};

    /** Current active route (instance) */
    private currentRoute: ActiveRoute | null = null;

    /** Router mode */
    private mode: 'history' | 'hash' = 'history';

    /** Base path prefix */
    private base: string = '';

    /** Default route (fallback) */
    private defaultRoute: string = '/';

    /** Current URI for duplicate detection */
    private currentUri: string = '';

    /** Navigation guards */
    private _beforeEach: NavigationGuard | null = null;
    private navigationGuards = new Set<NavigationGuard>();
    private middleware = new ClientMiddlewareRegistry();
    private middlewareAbort: AbortController | null = null;
    private middlewareRedirects = 0;
    /**
     * NHIỀU hook, không phải một.
     *
     * Trước đây đây là một slot duy nhất, và mỗi layout muốn biết "đã điều hướng
     * xong" đều phải giành lấy nó: layout mới đăng ký đè hook của layout cũ, rồi
     * layout cũ destroy lại xoá hook của layout mới → không còn hook nào. Đúng
     * chuỗi docs → demo → docs. Hook giờ là tập hợp, `afterEach()` trả về hàm huỷ.
     */
    private afterHooks = new Set<AfterNavigationHook>();

    /** Caches */
    private routeCache: Map<string, RouteMatch | null> = new Map();

    /** href(): this page's context, the linkable routes of others, every context's hosts, the primary origin. */
    private context: string | null = null;
    private links: NonNullable<RouterConfig['links']> = {};
    private contexts: Record<string, { as?: string; hosts?: string[] }> = {};
    private primary = '';
    private origins: Record<string, { url: string; hash?: boolean }> = {};
    private hrefIndex: { routes: Map<string, HrefTarget>; short: Map<string, string[]> } | null = null;

    /** State */
    private isStarted = false;
    private isNavigating = false;
    private navigationSequence = 0;
    private activeNavigationUrl: string | null = null;

    /** Bound handlers for cleanup */
    private _handlePopState: () => void;
    private _handleAutoNavigation: (e: MouseEvent) => void;
    private _handleViewContextChange: (e: Event) => void;

    constructor(app?: any) {
        this.App = app || null;
        this.currentUri = typeof window !== 'undefined'
            ? window.location.pathname + window.location.search
            : '/';

        this._handlePopState = this.handlePopState.bind(this);
        this._handleAutoNavigation = this.handleAutoNavigation.bind(this);
        this._handleViewContextChange = this.handleViewContextChange.bind(this);
    }

    // ─── Configuration ──────────────────────────────────────────

    /**
     * init — nạp config và wire các dependency.
     * Gọi bởi RouteServiceProvider.boot() sau khi tất cả providers đã boot.
     *
     * Thực hiện:
     *   1. configure() — load routes, mode, guards từ config
     *   2. Wire ViewManager — lấy từ App.View nếu chưa set thủ công
     */
    init(config: RouterConfig): this {
        if (config && Object.keys(config).length > 0) {
            this.configure(config);
        }
        // Auto-wire ViewManager nếu App đã có View registered
        if (this.App && !this.viewManager) {
            try {
                const vm = (this.App as any).View ?? this.App.get?.('View') ?? null;
                if (vm) this.viewManager = vm;
            } catch (_) { /* View chưa sẵn sàng — sẽ fallback lúc handleRoute */ }
        }
        return this;
    }

    setApp(app: any): this {
        this.App = app;
        return this;
    }

    setViewManager(vm: ViewManagerInterface): this {
        this.viewManager = vm;
        return this;
    }

    setMode(mode: 'history' | 'hash'): this {
        this.mode = mode;
        return this;
    }

    setBase(base: string): this {
        this.base = base;
        return this;
    }

    setDefaultRoute(route: string): this {
        this.defaultRoute = route;
        return this;
    }

    // ─── Route Registration ─────────────────────────────────────

    /**
     * Add a single route.
     */
    addRoute(path: string, component: string, options: any = {}): this {
        this.routes.push({ path, component, options });
        this.routeCache.clear();
        return this;
    }

    /**
     * Add named route config.
     */
    addRouteConfig(config: RouteDefinition): this {
        if (config.name) {
            this.routeConfigs[config.name] = config;
            this.hrefIndex = null;
        }
        return this;
    }

    /**
     * Nối path con vào path cha. Con bắt đầu bằng '/' là ĐƯỜNG TUYỆT ĐỐI —
     * bỏ qua prefix cha (lối thoát cho route lệch khỏi cây, như Vue Router).
     * Con rỗng ('') = index route, trùng đúng path cha.
     */
    private static joinRoutePath(parent: string, child: string): string {
        if (child.startsWith('/')) return child;
        const base = parent.replace(/\/+$/, '');
        if (!child) return base || '/';
        return `${base}/${child}`.replace(/\/{2,}/g, '/');
    }

    /**
     * Trải cây route thành bảng phẳng — bảng phẳng là thứ `matchRoute()` duyệt,
     * và nó khớp THEO THỨ TỰ (first match wins), nên thứ tự emit ở đây chính là
     * độ ưu tiên: giữ nguyên thứ tự khai báo để `/users/profile` đứng trước
     * `/users/{id}` đúng như người viết mong đợi.
     *
     * Cha có `children` mà KHÔNG có `component` = nhóm thuần tuý (gom prefix +
     * meta dùng chung), không sinh route nào cho chính nó.
     *
     * Index child (`path: ''`) sinh ra đúng path của cha → khi đó bỏ route
     * riêng của cha, vì khai báo con là chỉ định cụ thể hơn cho URL đó.
     */
    private flattenRouteTree(
        routes: RouteDefinition[],
        parentPath = '',
        parentMeta: Record<string, any> = {},
    ): RouteDefinition[] {
        const flat: RouteDefinition[] = [];

        for (const route of routes) {
            const { children, ...own } = route;
            const path = Router.joinRoutePath(parentPath, route.path ?? '');
            const meta = { ...parentMeta, ...(route.meta ?? {}) };
            if (parentMeta.middleware && route.meta?.middleware) {
                meta.middleware = [...parentMeta.middleware, ...route.meta.middleware];
            }

            const flatChildren = children && children.length
                ? this.flattenRouteTree(children, path, meta)
                : [];

            const component = route.component || route.view || '';
            const coveredByIndexChild = flatChildren.some(c => c.path === path);
            if (component && !coveredByIndexChild) {
                flat.push({ ...own, path, meta });
            }
            flat.push(...flatChildren);
        }

        return flat;
    }

    /**
     * Add multiple routes at once. Chấp nhận cây lồng qua `children` — mọi
     * đường vào (`configure`, `replaceRoutes`) đều đi qua đây nên chỉ cần
     * flatten một chỗ.
     */
    addRoutes(routes: RouteDefinition[]): this {
        // Route KHÔNG có component (API, redirect, fallback) vẫn cần TÊN để
        // sinh URL — chỉ không vào bảng khớp path. flattenRouteTree lọc chúng
        // ra khỏi nhánh khớp, nên đăng ký tên riêng ở đây.
        for (const route of routes) {
            if (route.name && !(route.component || route.view)) {
                this.addRouteConfig(route);
            }
        }
        for (const route of this.flattenRouteTree(routes)) {
            const component = route.component || route.view || '';
            // Preserve legacy flattened option keys while keeping the named route
            // and its actual meta object available to middleware and guards.
            this.addRoute(route.path, component, {...route.meta, name:route.name, meta:route.meta});
            if (route.name) {
                this.addRouteConfig(route);
            }
        }
        return this;
    }

    /** Atomically replace the materialized route table for a new context revision. */
    replaceRoutes(routes: RouteDefinition[]): this {
        this.routes = [];
        this.routeConfigs = {};
        this.routeCache.clear();
        this.hrefIndex = null;
        return this.addRoutes(routes);
    }

    /**
     * Configure router from a config object.
     */
    configure(config: RouterConfig): this {
        if (config.mode) this.mode = config.mode;
        if (config.base) this.base = config.base;
        if (config.defaultRoute) this.defaultRoute = config.defaultRoute;
        if (config.context) this.context = config.context;
        if (config.links) this.links = config.links;
        if (config.contexts) this.contexts = config.contexts;
        if (config.primary) this.primary = config.primary;
        if (config.origins) this.origins = config.origins;
        this.hrefIndex = null;
        // MỘT danh sách thôi. Server từng phát cả `routes` (chỉ route có
        // component) lẫn `allRoutes` (đủ) — tập con của nhau, nên đăng ký cả
        // hai là mỗi route vào bảng hai lần. `allRoutes` giữ lại làm bí danh
        // cho payload cũ.
        const routes = config.routes ?? config.allRoutes;
        if (routes) this.addRoutes(routes);
        if (config.beforeEach) this._beforeEach = config.beforeEach;
        if (config.afterEach) this.afterEach(config.afterEach);
        return this;
    }

    // ─── Guards ─────────────────────────────────────────────────

    beforeEach(guard: NavigationGuard): this {
        this._beforeEach = guard;
        return this;
    }

    /** Add a disposable guard without replacing the host's beforeEach guard. */
    addNavigationGuard(guard: NavigationGuard): () => void {
        this.navigationGuards.add(guard);
        return () => { this.navigationGuards.delete(guard); };
    }

    /** Register project aliases/groups/global middleware. Returns a disposer. */
    useMiddleware(config: ClientMiddlewareConfig): () => void { return this.middleware.register(config); }

    /** Đăng ký hook chạy sau mỗi lần điều hướng. Trả về hàm HUỶ đăng ký. */
    afterEach(hook: AfterNavigationHook): () => void {
        this.afterHooks.add(hook);
        return () => { this.afterHooks.delete(hook); };
    }

    // ─── Navigation ─────────────────────────────────────────────

    /**
     * Navigate to a URL path.
     * History chỉ được cập nhật SAU khi guard cho phép (trong handleRoute) —
     * guard chặn thì URL không đổi, tránh desync URL ↔ view.
     */
    navigate(path: string): void {
        this.open(path, 'push');
    }

    /** Alias for navigate */
    push(path: string): void {
        this.navigate(path);
    }

    /**
     * Navigate to a named route with params.
     */
    navigateTo(routeName: string, params: Record<string, any> = {}): void {
        const url = this.getURL(routeName, params);
        if (url) {
            this.navigate(url);
        } else {
            console.error(`[Router] Named route "${routeName}" not found`);
        }
    }

    /**
     * Replace current history entry without adding to stack.
     */
    replace(path: string): void {
        this.open(path, 'replace');
    }

    /**
     * Nhận đường dẫn hoặc tên route: runtime native nhận tên ở `push`/`replace`, nên cùng một script `.sao`
     * phải chạy được trên web. Chuỗi không bắt đầu bằng '/' và không phải tên route nào thì giữ nguyên.
     */
    private open(target: string, mode: 'push' | 'replace'): void {
        let url = target;
        if (!target.startsWith('/')) {
            try {
                url = this.resolveHref(target, {}, {}, new URL(window.location.href));
            } catch (e) {
                if (!(e instanceof HrefError)) throw e;
            }
        }
        // route ở context hoặc host khác: tải trang, như go()
        if (url !== target && !url.startsWith('/')) window.location[mode === 'push' ? 'assign' : 'replace'](url);
        else this.requestNavigation(url, mode);
    }

    /**
     * Go back in history.
     */
    back(): void {
        window.history.back();
    }

    /**
     * Go forward in history.
     */
    forward(): void {
        window.history.forward();
    }

    // ─── URL Generation ─────────────────────────────────────────

    /**
     * Generate URL for a named route.
     */
    getURL(name: string, params: Record<string, any> = {}): string | null {
        const config = this.routeConfigs[name];
        if (!config) return null;

        let url = this.generateUrl(config.path, params);
        if (!(url.startsWith('/') || url.startsWith('http'))) {
            url = this.base + url;
        }
        return url;
    }

    /**
     * URL of a named route without knowing its context or host — same rule as PHP href()
     * (docs/CONTEXT_DOMAINS_AND_HREF_PLAN_2026-11-18.md §2.5/2.6, shared cases core/tests/fixtures/href-cases.json).
     * Same context: a relative path. Another context or host: an absolute URL on the right host.
     * An unknown or ambiguous name or a missing required parameter logs an error and returns ''.
     */
    href(name: string, params: Record<string, any> = {}, options: HrefOptions = {}): string {
        try {
            return this.resolveHref(name, params, options, new URL(window.location.href));
        } catch (e) {
            if (!(e instanceof HrefError)) throw e;
            console.error(`[Router] ${e.message}`);
            return '';
        }
    }

    /** href() then go there: SPA navigation within this context, a page load otherwise. */
    go(name: string, params: Record<string, any> = {}): void {
        const url = this.href(name, params);
        if (!url) return;
        if (url.startsWith('/')) this.navigate(url);
        else window.location.assign(url);
    }

    /** href() as seen from `here` (the page URL). Throws HrefError. Public for tests. */
    resolveHref(name: string, params: Record<string, any>, options: HrefOptions, here: URL): string {
        const { routes, short } = this.buildHrefIndex();
        const current = this.context;
        let full: string | undefined;
        if (routes.has(name)) {
            full = name;
        } else if (current !== null && routes.has(`${this.contextAs(current)}.${name}`)) {
            full = `${this.contextAs(current)}.${name}`;
        } else {
            const matches = short.get(name) ?? [];
            if (matches.length > 1) throw new HrefError(`href(«${name}») is ambiguous: ${matches.join(', ')}. Use the full name.`);
            if (matches.length === 0) throw new HrefError(`href(«${name}»): route not defined.`);
            full = matches[0];
        }
        const [target, pattern, hosts] = routes.get(full)!;
        const path = hrefPath(pattern, params, key => {
            throw new HrefError(`Missing required parameter for route «${full}»: ${key}.`);
        });

        const origin = target !== null ? this.origins[target] : undefined;
        if (origin) {
            if (target === current && !options.absolute) return path;
            return origin.url.replace(/\/+$/, '') + (origin.hash ? '/#' : '') + path;
        }

        const targetHosts = hosts ?? (target !== null ? this.contexts[target]?.hosts : undefined) ?? [];
        const host = here.hostname.toLowerCase();
        const sameHost = targetHosts.length === 0 || targetHosts.includes(host);
        if (target === current && sameHost && !options.absolute) return path;

        let use: string;
        let primary: URL | null = null;
        const claimed = Object.values(this.contexts).some(c => (c.hosts ?? []).includes(host));
        if (targetHosts.length) {
            use = targetHosts.includes(host) ? host : targetHosts[0];
        } else if (!claimed) {
            use = host;
        } else {
            primary = new URL(this.primary || here.origin);
            use = primary.hostname.toLowerCase();
        }
        const scheme = (primary ?? here).protocol.slice(0, -1);
        // Only a non-default port is carried; URL.port is '' for the scheme's default.
        const port = use === host ? here.port : (primary?.port || here.port);
        const isDefault = !port || (scheme === 'https' ? port === '443' : port === '80');
        return `${scheme}://${use}${isDefault ? '' : ':' + port}${path}`;
    }

    private contextAs(slug: string): string {
        return this.contexts[slug]?.as || slug;
    }

    private buildHrefIndex() {
        if (this.hrefIndex) return this.hrefIndex;
        const routes = new Map<string, HrefTarget>(Object.entries(this.links));
        for (const [full, config] of Object.entries(this.routeConfigs)) {
            routes.set(full, [this.context, config.path, routes.get(full)?.[2]]);
        }
        const short = new Map<string, string[]>();
        for (const [full, [ctx]] of routes) {
            const as = ctx !== null ? this.contextAs(ctx) + '.' : '';
            if (as && full.startsWith(as)) {
                const key = full.slice(as.length);
                short.set(key, [...(short.get(key) ?? []), full]);
            }
        }
        return (this.hrefIndex = { routes, short });
    }

    /**
     * Generate URL with parameters (Laravel route() style).
     *
     * - Required params {name}: must be provided
     * - Optional params {name?}: removed from URL if not provided
     * - Extra params: appended as query string
     *
     * @example
     * generateUrl('/cate/{slug}', { slug: 'demo', page: 2 })
     * // → '/cate/demo?page=2'
     */
    generateUrl(pattern: string, params: Record<string, any> = {}): string {
        let url = pattern;
        const usedKeys = new Set<string>();

        // Required params: {name}
        const requiredParams = [...pattern.matchAll(/\{([a-zA-Z0-9_]+)\}/g)]
            .filter(m => !m[0].endsWith('?}'))
            .map(m => m[1]);

        // Optional params: {name?}
        const optionalParams = [...pattern.matchAll(/\{([a-zA-Z0-9_]+)\?\}/g)]
            .map(m => m[1]);

        for (const name of requiredParams) {
            if (params[name] == null) {
                console.error(`[Router] Missing required param: ${name} in ${pattern}`);
                return url;
            }
            url = url.replace(`{${name}}`, encodeURIComponent(String(params[name])));
            usedKeys.add(name);
        }

        for (const name of optionalParams) {
            if (params[name] != null && params[name] !== '') {
                url = url.replace(`{${name}?}`, encodeURIComponent(String(params[name])));
                usedKeys.add(name);
            } else {
                url = url.replace(`/{${name}?}`, '');
                url = url.replace(`{${name}?}`, '');
            }
        }

        url = this.normalizePath(url);

        // Extra params → query string
        const queryParts: string[] = [];
        for (const [key, value] of Object.entries(params)) {
            if (!usedKeys.has(key) && value != null) {
                queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
            }
        }
        if (queryParts.length > 0) {
            url += '?' + queryParts.join('&');
        }

        return url;
    }

    // ─── Route Matching ─────────────────────────────────────────

    /**
     * Match a path against registered routes.
     */
    match(path: string): RouteMatch | null {
        return this.matchRoute(path);
    }

    getCurrentRoute(): ActiveRoute | null {
        return this.currentRoute;
    }

    /** Route đang mở ở dạng dùng chung mọi nền tảng (SaolaScript): cùng tên và hình dạng với app native. */
    current(): { name: string; path: string; params: Record<string, any>; query: Record<string, any> } | null {
        const active = this.currentRoute;
        return active ? { name: active.$route.name ?? '', path: active.$urlPath, params: active.$params, query: active.$query } : null;
    }

    // ─── Lifecycle ──────────────────────────────────────────────

    /**
     * Start the router — attach event listeners and handle initial route.
     */
    start(skipInitial: boolean = false): void {
        if (this.isStarted) {
            console.warn('[Router] Already started');
            return;
        }

        const initialPath = this.mode === 'history'
            ? (window.location.pathname + window.location.search + window.location.hash)
            : (window.location.hash.substring(1) || this.defaultRoute);

        // Set initial active route (without mounting view)
        this.setActiveRouteForPath(initialPath);

        // Attach listeners
        if (this.mode === 'history') {
            window.addEventListener('popstate', this._handlePopState);
        } else {
            window.addEventListener('hashchange', this._handlePopState);
        }
        document.addEventListener('click', this._handleAutoNavigation);
        window.addEventListener('saola:view-context', this._handleViewContextChange);

        // Handle initial route
        if (!skipInitial) {
            this.requestNavigation(initialPath, 'initial');
        }

        this.isStarted = true;
    }

    /**
     * Stop the router — remove event listeners.
     */
    stop(): void {
        this.middlewareAbort?.abort();
        window.removeEventListener('popstate', this._handlePopState);
        window.removeEventListener('hashchange', this._handlePopState);
        document.removeEventListener('click', this._handleAutoNavigation);
        window.removeEventListener('saola:view-context', this._handleViewContextChange);
        this.isStarted = false;
    }

    private handleViewContextChange(event: Event): void {
        const state = (event as CustomEvent<Record<string, any>>).detail;
        if (!state || state.changed !== true) return;

        const vm = this.viewManager ?? this.App?.View;
        const target = this.activeNavigationUrl || this.currentUri
            || (typeof window !== 'undefined'
                ? window.location.pathname + window.location.search + window.location.hash
                : '/');

        if (vm?.requiresReloadForViewContext?.(state)) {
            vm.cancelNavigation?.();
            this.reloadForViewContext(target, state);
            return;
        }

        const applied = vm?.applyViewContext?.(state) ?? false;
        if (!applied) return;

        if (Array.isArray(state.routes)) {
            this.replaceRoutes(state.routes);
        }
        // href() follows the page into its new context (server ≥ core H5 sends these with the routes).
        if (typeof state.context === 'string') {
            this.configure({ context: state.context, links: state.links ?? {}, contexts: state.contexts, primary: state.primary });
        }

        // If a fetch discovered the change mid-navigation, requestNavigation
        // queues the same target and invalidates the old render generation.
        if (target) this.requestNavigation(target, 'replace');
    }

    /**
     * Switch to a coherent server-rendered document when the view namespace
     * changes. A short-lived token prevents a bad deployment from reloading the
     * same URL/revision forever.
     */
    private reloadForViewContext(target: string, state: Record<string, any>): void {
        if (typeof window === 'undefined') return;

        const url = new URL(target || '/', window.location.href);
        const revision = typeof state.revision === 'string' ? state.revision : 'unknown';
        const token = `${revision}:${url.pathname}${url.search}`;
        const storageKey = 'saola:view-context-reload';
        const now = Date.now();

        try {
            const previousRaw = window.sessionStorage.getItem(storageKey);
            const previous = previousRaw ? JSON.parse(previousRaw) : null;
            if (previous?.token === token && typeof previous.at === 'number' && now - previous.at < 15_000) {
                const message = 'Không thể đồng bộ view context sau khi tải lại. Vui lòng kiểm tra revision và asset đã triển khai.';
                console.error(`[Router] ${message}`, { revision, target: url.href });
                (this.viewManager ?? this.App?.View)?.showError?.(message, {
                    revision,
                    target: url.href,
                });
                return;
            }
            window.sessionStorage.setItem(storageKey, JSON.stringify({ token, at: now }));
        } catch {
            // Storage có thể bị chặn; coherence vẫn quan trọng hơn loop guard.
        }

        window.dispatchEvent(new CustomEvent('saola:view-context-reload', {
            detail: { ...state, target: url.href },
        }));
        window.location.replace(url.href);
    }

    /**
     * Full destroy — cleanup everything.
     */
    destroy(): void {
        this.stop();
        this.navigationSequence++;
        this.pendingNavigation = null;
        this.activeNavigationUrl = null;
        this.viewManager?.cancelNavigation?.();
        this.routes = [];
        this.routeConfigs = {};
        this.routeCache.clear();
        this._beforeEach = null;
        this.navigationGuards.clear();
        this.middleware.clear();
        this.afterHooks.clear();
        this.currentRoute = null;
        this.liveRegion?.remove();
        this.liveRegion = null;
        Router.activeRoute = null;
    }

    // ─── Helper ────────────────────────────────
    getFullUrl(): string {
        if (typeof window === 'undefined') return '';
        if (this.activeNavigationUrl) {
            return new URL(this.activeNavigationUrl, window.location.href).href;
        }
        return window.location.href;
    }
    // ─── Internal: Route Handling ────────────────────────────────

    /** Kiểu navigation nội bộ — quyết định thao tác history + nav type xuống ViewManager */
    private pendingNavigation: NavigationRequest | null = null;

    /**
     * Tách một URL string thành pathname / query string / fragment.
     * PHẢI tách query + hash TRƯỚC khi match route — pattern chỉ match pathname.
     */
    private splitLocation(raw: string): { pathname: string; queryString: string; fragment: string } {
        let rest = raw ?? '';
        let fragment = '';
        const hashIdx = rest.indexOf('#');
        if (hashIdx !== -1) {
            fragment = rest.slice(hashIdx + 1);
            rest = rest.slice(0, hashIdx);
        }
        let queryString = '';
        const queryIdx = rest.indexOf('?');
        if (queryIdx !== -1) {
            queryString = rest.slice(queryIdx + 1);
            rest = rest.slice(0, queryIdx);
        }
        return { pathname: rest, queryString, fragment };
    }

    /**
     * Điểm vào duy nhất cho mọi navigation (navigate/replace/popstate/initial).
     * Đang navigate dở → ghi nhận request MỚI NHẤT, xử lý sau khi xong
     * (không drop im lặng như trước).
     */
    private requestNavigation(path: string, type: NavigationType, middlewareRedirect = false): void {
        this.middlewareAbort?.abort();
        if (!middlewareRedirect) this.middlewareRedirects = 0;
        const request: NavigationRequest = { id: ++this.navigationSequence, path, type };
        if (this.isNavigating) {
            this.pendingNavigation = request;
            // Cho ViewManager thoát sớm khỏi fetch/render cũ. Request mới nhất
            // sẽ được chạy trong finally, không commit DOM/history trung gian.
            (this.viewManager ?? this.App?.View)?.cancelNavigation?.();
            return;
        }
        void this.handleRoute(path, type, request.id);
    }

    /**
     * Core route handler — prepare/guard/render trước, chỉ commit history +
     * active route sau khi ViewManager đã mount/hydrate thành công.
     */
    private async handleRoute(
        path: string,
        type: NavigationType = 'push',
        requestId: number = ++this.navigationSequence,
    ): Promise<void> {
        this.isNavigating = true;
        // Khai ngoài try: `finally` phải nhả được kể cả khi render ném giữa chừng.
        let releaseHeight: () => void = () => {};
        const middlewareAbort = new AbortController();
        this.middlewareAbort = middlewareAbort;

        try {
            const { pathname, queryString, fragment } = this.splitLocation(path);
            const normalizedPath = this.normalizePath(pathname);
            // Request URI = path + query, KHÔNG gồm hash — cache key của ViewManager
            const uri = queryString ? `${normalizedPath}?${queryString}` : normalizedPath;
            const query = this.parseQuery(queryString);

            // popstate/hashchange echo về đúng URI đang đứng → bỏ qua
            if (type === 'pop' && uri === this.currentUri) return;

            let match = this.matchRoute(normalizedPath);
            const views = type === 'initial' ? this.viewManager ?? this.App?.View : null;
            const served = views?.ssrBootView?.();
            if (match && served && served !== (match.route.component || match.route.view) && views?.isServerErrorView?.(served)) {
                // The page exists but not this record of it: the server answered with its error page. Hydrate that one.
                match = { route: { ...match.route, component: served, view: served }, params: match.params };
            }
            if (!match) {
                // Not a page of this context. The first page is whatever the server answered for that URL (its 404, an
                // error page): hydrate that view; a dist build has no such answer yet, so its unrouted view asks. A
                // navigation goes to the server, which knows the other contexts' pages and answers the rest with its
                // 404 — swallowing the click left the person on the old page.
                const view = served || views?.unroutedView?.();
                if (view) {
                    match = { route: { path: normalizedPath, component: view, view, params: {} }, params: {} };
                } else {
                    if (type === 'initial' || this.mode !== 'history') console.warn(`[Router] No route matched: ${path}`);
                    else if (type === 'pop') window.location.replace(path);
                    else window.location.assign(path);
                    return;
                }
            }

            const { route: matchedRoute, params } = match;
            let route = matchedRoute;
            const from = this.currentRoute;

            const viewName = route.component || route.view;
            const vm = this.viewManager ?? this.App?.View;
            const viewMiddleware = viewName ? vm?.getViewMiddleware?.(viewName) ?? [] : [];
            if (viewMiddleware.length) {
                const declared = route.meta?.middleware ?? [];
                if (!Array.isArray(declared)) throw new TypeError('Route meta.middleware must be an array.');
                route = {...route, meta:{...route.meta, middleware:[...declared, ...viewMiddleware]}};
            }

            // Create ActiveRoute
            const activeRoute = new ActiveRoute(route, normalizedPath, params, query, fragment, uri);

            // Run before any page fetch, factory, mount/hydration or history commit.
            if (this.middleware.has(route)) {
                const result = await this.middleware.run({app:this.App ?? application(), router:this,
                    to:{...route, params, query}, from, url:path, signal:middlewareAbort.signal});
                if (middlewareAbort.signal.aborted || requestId !== this.navigationSequence) return;
                if (result !== true) {
                    if (type === 'pop') this.restoreUrlAfterFailedPop(from);
                    if (result && typeof result === 'object') {
                        const url = new URL(result.redirect, window.location.origin);
                        if (url.origin !== window.location.origin || url.username || url.password) throw new Error('Client middleware redirects must stay on the current origin.');
                        const destination = url.pathname + url.search + url.hash;
                        if (destination === path || ++this.middlewareRedirects > 8) throw new Error('Client middleware redirect loop.');
                        this.requestNavigation(destination, result.replace === false ? 'push' : 'replace', true);
                    }
                    return;
                }
            }

            // Before guard — chạy TRƯỚC khi đụng vào history: guard chặn thì URL giữ nguyên
            if (this._beforeEach) {
                const allow = await this._beforeEach(route, from, normalizedPath, middlewareAbort.signal);
                if (middlewareAbort.signal.aborted) return;
                if (allow === false) {
                    if (type === 'pop') this.restoreUrlAfterFailedPop(from);
                    return;
                }
            }
            for (const guard of [...this.navigationGuards]) {
                if (!this.navigationGuards.has(guard)) continue;
                if (requestId !== this.navigationSequence) return;
                const allow = await guard(route, from, normalizedPath, middlewareAbort.signal);
                if (middlewareAbort.signal.aborted) return;
                if (allow === false) {
                    if (type === 'pop') this.restoreUrlAfterFailedPop(from);
                    return;
                }
            }
            if (requestId !== this.navigationSequence) return;

            const historyTarget = fragment ? `${uri}#${fragment}` : uri;
            this.activeNavigationUrl = historyTarget;

            // Mount view via ViewManager.
            // Route ĐẦU TIÊN sau SSR: nếu view khớp entry server đã render →
            // hydrateView (claim DOM) thay vì mountView. consumeSSRViewId() chỉ
            // trả id 1 lần → các navigate sau là CSR (SPA takeover).
            const viewComponent = route.component || route.view;
            let transitionSucceeded = true;
            // View cũ bị gỡ trước khi cây mới dựng xong, nên tài liệu sập chiều
            // cao trong vài frame — footer nhảy vọt lên, thanh cuộn biến mất,
            // trình duyệt kẹp lại scrollY. Giữ chiều cao cũ tới khi thay xong.
            releaseHeight = this.freezeDocumentHeight();
            const scrolled = this.captureElementScroll();
            if (viewComponent) {
                const vm = this.viewManager ?? this.App?.View;
                if (vm) {
                    const ssrViewId = vm.consumeSSRViewId?.(viewComponent) ?? null;
                    let result: any;
                    if (ssrViewId) {
                        result = await vm.hydrateView(viewComponent, { __SSR_VIEW_ID__: ssrViewId, ...params }, activeRoute);
                    } else {
                        result = await vm.mountView(viewComponent, params, activeRoute, type === 'pop' ? 'pop' : 'push');
                    }
                    // mountView(null) có thể là duplicate no-op; xác nhận chain
                    // active đang thật sự thuộc URI đích trước khi commit Router.
                    transitionSucceeded = result != null
                        || vm.getCurrentView?.()?.__ctrl__?.urlPath === uri;
                } else {
                    transitionSucceeded = false;
                }
            }
            if (requestId !== this.navigationSequence) return;
            if (!transitionSucceeded) {
                if (type === 'pop') this.restoreUrlAfterFailedPop(from);
                return;
            }

            // Commit point: từ đây URL, Router state và mounted view cùng
            // đại diện cho một navigation duy nhất.
            if (this.mode === 'history') {
                if (type === 'push') window.history.pushState({}, '', historyTarget);
                else if (type === 'replace') window.history.replaceState({}, '', historyTarget);
            } else if (type === 'push' || type === 'replace') {
                window.location.hash = historyTarget;
            }

            Router.activeRoute = activeRoute;
            this.currentRoute = activeRoute;
            this.currentUri = uri;
            this.applyScroll(type, fragment);
            this.applyElementScroll(scrolled, type, fragment);
            this.announceNavigation(type);

            // After hook — chạy trên BẢN SAO: hook được phép tự huỷ đăng ký trong
            // lúc chạy. Bọc try/catch từng hook: một hook hỏng (view đã destroy
            // chẳng hạn) không được phép làm chết điều hướng của tất cả phần còn lại.
            for (const hook of [...this.afterHooks]) {
                try {
                    hook({ ...route, path: normalizedPath }, from);
                } catch (error) {
                    console.error('[Router] afterEach hook lỗi:', error);
                }
            }
        } catch (error) {
            if (!middlewareAbort.signal.aborted) {
                if (type === 'pop') this.restoreUrlAfterFailedPop(this.currentRoute);
                console.error('[Router] Navigation error:', error);
            }
        } finally {
            if (this.middlewareAbort === middlewareAbort) this.middlewareAbort = null;
            releaseHeight();
            this.isNavigating = false;
            if (requestId === this.navigationSequence) this.activeNavigationUrl = null;
            // Có navigation đến trong lúc đang xử lý → chạy request mới nhất
            const pending = this.pendingNavigation;
            this.pendingNavigation = null;
            if (pending) {
                void this.handleRoute(pending.path, pending.type, pending.id);
            }
        }
    }

    /** Pop đã đổi address bar; render fail thì đưa URL về chain còn active. */
    private restoreUrlAfterFailedPop(from: ActiveRoute | null): void {
        if (!from) return;
        const target = from.$fragment ? `${from.$uri}#${from.$fragment}` : from.$uri;
        window.history.replaceState(window.history.state, '', this.mode === 'hash' ? '#' + target : target);
    }

    /**
     * Ghim chiều cao tài liệu bằng đúng chiều cao hiện tại, trả về hàm nhả.
     * Chỉ chạm `min-height` của body nên không đụng layout khi đã nhả.
     */
    private freezeDocumentHeight(): () => void {
        if (typeof document === 'undefined' || !document.body) return () => {};
        const body = document.body;
        const previous = body.style.minHeight;
        try {
            body.style.minHeight = `${document.documentElement.scrollHeight}px`;
        } catch {
            return () => {};
        }
        return () => { try { body.style.minHeight = previous; } catch { /* noop */ } };
    }

    /**
     * Khung cuộn trong trang (app shell, thanh bên) không theo `window.scrollTo`.
     * Ghi lại trước khi thay view: nội dung bị gỡ làm trình duyệt kẹp scrollTop về 0.
     */
    private captureElementScroll(): Array<[Element, number]> {
        if (typeof document === 'undefined' || !document.body) return [];
        return Array.from(document.body.querySelectorAll('*'))
            .filter((el) => el.scrollTop > 0)
            .map((el) => [el, el.scrollTop]);
    }

    /**
     * Khung chứa `<main>` là khung cuộn của trang: sang route mới thì về đầu.
     * Khung còn lại (thanh bên…) giữ nguyên chỗ người dùng đang đứng.
     */
    private applyElementScroll(scrolled: Array<[Element, number]>, type: NavigationType, fragment: string): void {
        if (typeof document === 'undefined') return;
        const main = document.querySelector('main');
        const toTop = (type === 'push' || type === 'replace') && !fragment;
        for (const [el, top] of scrolled) {
            if (!el.isConnected) continue;
            if (!main || !el.contains(main)) this.restoreScrollTop(el, top);
            else if (toTop) el.scrollTop = 0;
        }
    }

    /** View `@await` đổ nội dung sau khi route đã commit: chờ đủ cao rồi đặt lại. */
    private restoreScrollTop(el: Element, top: number): void {
        el.scrollTop = top;
        if (el.scrollTop >= top || typeof MutationObserver === 'undefined') return;
        const observer = new MutationObserver(() => {
            el.scrollTop = top;
            if (el.scrollTop >= top) observer.disconnect();
        });
        observer.observe(el, { childList: true, subtree: true });
        setTimeout(() => observer.disconnect(), 3000);
    }

    private applyScroll(type: NavigationType, fragment: string): void {
        if (typeof window === 'undefined') return;
        if (fragment) {
            let id = fragment;
            try { id = decodeURIComponent(fragment); } catch { /* malformed fragment */ }
            const target = document.getElementById(id) || document.getElementsByName(id)[0];
            target?.scrollIntoView?.();
            return;
        }
        // PageCache tự khôi phục pop position; initial giữ vị trí SSR/browser.
        if (type === 'push' || type === 'replace') {
            // scrollTo(0,0) tuân theo `html { scroll-behavior: smooth }` nếu trang
            // có đặt — biến cú nhảy về đầu thành cuộn chậm ~0.4s chạy SAU khi nội
            // dung đã thay xong, nhìn như treo. Đổi route phải tức thì; smooth để
            // dành cho anchor trong trang (nhánh fragment ở trên).
            try {
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
            } catch {
                // Engine cũ chưa biết 'instant' sẽ ném khi validate enum.
                try { window.scrollTo(0, 0); } catch { /* non-browser/test runtime */ }
            }
        }
    }

    /** Live region dùng lại giữa các lần điều hướng — tạo lười, chỉ 1 node. */
    private liveRegion: HTMLElement | null = null;

    /**
     * A11y sau khi điều hướng xong (SPA không tự làm được như full page load):
     *   1. Đưa focus về container view — không làm thì bàn phím vẫn ở link cũ
     *      của trang TRƯỚC, Tab tiếp tục từ vị trí không còn tồn tại.
     *   2. Đọc tên trang mới qua live region — screen reader không hề biết
     *      nội dung đã đổi vì document không reload.
     *
     * `preventScroll` để không phá `applyScroll()` vừa chạy. Bỏ qua `initial`:
     * lần paint đầu/hydrate không được cướp focus khỏi thứ user đang thao tác.
     */
    private announceNavigation(type: NavigationType): void {
        if (typeof document === 'undefined' || type === 'initial') return;

        const container = (this.viewManager ?? this.App?.View)?.getContainer?.();
        if (container instanceof HTMLElement) {
            // tabindex=-1: focus được bằng script nhưng KHÔNG chen vào thứ tự Tab.
            if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
            try { container.focus({ preventScroll: true }); } catch { /* jsdom/older browsers */ }
        }

        if (!this.liveRegion || !this.liveRegion.isConnected) {
            const region = document.createElement('div');
            region.setAttribute('aria-live', 'polite');
            region.setAttribute('aria-atomic', 'true');
            // Ẩn khỏi mắt nhưng KHÔNG display:none / visibility:hidden —
            // hai cái đó làm screen reader bỏ qua luôn.
            region.style.cssText =
                'position:absolute;width:1px;height:1px;margin:-1px;padding:0;'
                + 'overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0';
            document.body.appendChild(region);
            this.liveRegion = region;
        }
        // Ghi ở frame sau: nội dung mới phải khác nội dung cũ thì AT mới đọc lại.
        const label = document.title || this.currentUri || '';
        this.liveRegion.textContent = '';
        requestAnimationFrame(() => {
            if (this.liveRegion) this.liveRegion.textContent = label;
        });
    }

    /**
     * Handle browser back/forward.
     */
    private handlePopState(): void {
        const path = this.mode === 'history'
            ? window.location.pathname + window.location.search + window.location.hash
            : window.location.hash.slice(1) || this.defaultRoute;
        this.requestNavigation(path, 'pop');
    }

    /**
     * Auto-navigation: intercept clicks on <a>, [data-nav-link], [data-navigate].
     */
    private handleAutoNavigation(e: MouseEvent): void {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const target = e.target as HTMLElement;
        if (!target?.closest) return;

        // 1. [data-nav-link] — highest priority
        const navLinkEl = target.closest('[data-nav-link]') as HTMLElement;
        if (navLinkEl) {
            if (navLinkEl.hasAttribute('data-nav-disabled')) return;
            const navPath = navLinkEl.getAttribute('data-nav-link');
            if (navPath && navPath.trim() !== '') {
                e.preventDefault();
                if (navPath !== this.currentUri) this.navigate(navPath);
                return;
            }
        }

        // 2. [data-navigate]
        const navigateEl = target.closest('[data-navigate]') as HTMLElement;
        if (navigateEl) {
            if (navigateEl.hasAttribute('data-nav-disabled')) return;
            const navPath = navigateEl.getAttribute('data-navigate');
            if (navPath && navPath.trim() !== '') {
                e.preventDefault();
                if (navPath !== this.currentUri) this.navigate(navPath);
                return;
            }
        }

        // 3. Standard <a> tags
        const link = target.closest('a[href]') as HTMLAnchorElement;
        if (!link) return;

        // Skip: target="_blank", disabled, special protocols
        if (link.target && link.target !== '_self') return;
        if (link.hasAttribute('download')) return;
        if (link.dataset.nav === 'disabled' || link.dataset.nav === 'false') return;
        const href = link.href;
        if (href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;

        // Check if same-origin
        try {
            const linkUrl = new URL(href);
            const currentUrl = new URL(window.location.href);
            if (linkUrl.host !== currentUrl.host) return; // External

            const path = linkUrl.pathname + linkUrl.search + linkUrl.hash;
            // Link trỏ về đúng route đang đứng vẫn phải nuốt click. Thoát sớm mà
            // không preventDefault là để browser tự điều hướng — reload cả tài
            // liệu, mất sạch state SPA. Đây là logo và mục menu đang active.
            e.preventDefault();
            if (path === this.currentUri && !linkUrl.hash) return; // Same page — no-op
            this.navigate(path);
        } catch {
            // Relative URL
            if (href && !href.startsWith('http') && !href.startsWith('//')) {
                e.preventDefault();
                if (href === this.currentUri) return; // Same page — no-op
                this.navigate(href);
            }
        }
    }

    // ─── Internal: Pattern Matching ─────────────────────────────

    private matchRoute(path: string): RouteMatch | null {
        // Defensive: strip query/hash nếu caller truyền URI đầy đủ
        const normalizedPath = this.normalizePath(this.splitLocation(path).pathname);

        if (this.routeCache.has(normalizedPath)) {
            return this.routeCache.get(normalizedPath)!;
        }

        for (const routeDef of this.routes) {
            const params = this.extractParams(routeDef.path, normalizedPath);
            if (params !== null) {
                const route: Route = {
                    path: routeDef.path,
                    component: routeDef.component,
                    view: routeDef.component,
                    params,
                    ...routeDef.options,
                };
                const match: RouteMatch = { route, params };
                this.routeCache.set(normalizedPath, match);
                return match;
            }
        }

        this.routeCache.set(normalizedPath, null);
        return null;
    }

    /**
     * Extract params from a Laravel-style route pattern.
     * Supports: {param}, {param?}, * (wildcard)
     */
    private extractParams(pattern: string, path: string): Record<string, string> | null {
        if (pattern.includes('*') || pattern === '{any}') {
            return { wildcard: path };
        }

        const normalizedPattern = this.normalizePath(pattern);
        const normalizedPath = this.normalizePath(path);

        const segments = normalizedPattern.split('/');
        let regexParts: string[] = [];
        const paramNames: string[] = [];

        for (const seg of segments) {
            if (!seg) continue;

            // Optional param: {name?}
            const optMatch = seg.match(/^\{([a-zA-Z0-9_]+)\?\}$/);
            if (optMatch) {
                paramNames.push(optMatch[1]);
                regexParts.push('(?:\\/([^\\/]+))?');
                continue;
            }

            // Required param: {name}
            const reqMatch = seg.match(/^\{([a-zA-Z0-9_]+)\}$/);
            if (reqMatch) {
                paramNames.push(reqMatch[1]);
                regexParts.push('\\/([^\\/]+)');
                continue;
            }

            // Static segment
            const escaped = seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            regexParts.push('\\/' + escaped);
        }

        // Root path '/' → mọi segment rỗng → regexParts rỗng. Phải khớp '\/'
        // (nếu để '^$' thì route '/' không bao giờ match — bug gốc).
        const regex = new RegExp(`^${regexParts.join('') || '\\/'}$`);
        const match = normalizedPath.match(regex);
        if (!match) return null;

        const params: Record<string, string> = {};
        paramNames.forEach((name, i) => {
            const value = match[i + 1];
            if (value !== undefined && value !== '') {
                params[name] = value;
            }
        });

        return params;
    }

    // ─── Internal: Helpers ──────────────────────────────────────

    private normalizePath(path: string): string {
        let normalized = path.startsWith('/') ? path : `/${path}`;
        if (normalized.length > 1 && normalized.endsWith('/')) {
            normalized = normalized.slice(0, -1);
        }
        return normalized || '/';
    }

    private parseQuery(search: string): Record<string, string> {
        const query: Record<string, string> = {};
        const params = new URLSearchParams(search);
        params.forEach((value, key) => { query[key] = value; });
        return query;
    }

    private setActiveRouteForPath(path: string): void {
        const { pathname, queryString, fragment } = this.splitLocation(path);
        const normalizedPath = this.normalizePath(pathname);
        const match = this.matchRoute(normalizedPath);
        if (match) {
            const uri = queryString ? `${normalizedPath}?${queryString}` : normalizedPath;
            const query = this.parseQuery(queryString || window.location.search);
            const activeRoute = new ActiveRoute(
                match.route, normalizedPath, match.params, query,
                fragment || window.location.hash.substring(1), uri
            );
            Router.activeRoute = activeRoute;
            this.currentRoute = activeRoute;
        }
    }

    // ─── Static Helpers ─────────────────────────────────────────

    static getActiveRoute(): ActiveRoute | null {
        return Router.activeRoute;
    }

    static getCurrentPath(): string {
        return typeof window !== 'undefined' ? window.location.pathname : '/';
    }

    static getCurrentQuery(): Record<string, string> {
        if (typeof window === 'undefined') return {};
        const query: Record<string, string> = {};
        const params = new URLSearchParams(window.location.search);
        params.forEach((value, key) => { query[key] = value; });
        return query;
    }

    static getCurrentHash(): string {
        return typeof window !== 'undefined' ? window.location.hash.substring(1) : '';
    }
}

// ─── Composables ────────────────────────────────────────────────

export function useRoute(): ActiveRoute | null {
    return Router.getActiveRoute();
}

export function useParams(): Record<string, string> {
    return useRoute()?.$params || {};
}

export function useQuery(): Record<string, string> {
    return Router.getCurrentQuery();
}

export default Router;
