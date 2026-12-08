/**
 * SSR boot detection — đọc thông tin server nhúng để hydrate route đầu tiên.
 * Tham chiếu: RUNTIME_CONTRACT.md §6 (Hydration boot).
 */

/** Thông tin boot server nhúng cho trang server-rendered. */
export interface SSRBootInfo {
    /** Registry path của page entry (vd 'web.modules.home'). */
    view: string;
    /** viewId server đã dùng prefix markers/classes của page. */
    viewId: string;
    /** CSS selector container chứa SSR HTML (mặc định '#app-root'). */
    container?: string;
}

/**
 * Đọc SSR boot info từ DOM:
 *
 *   <script type="application/json" data-ref="saola-ssr">
 *     { "container": "#app-root", "view": "web.modules.home", "viewId": "v_abc" }
 *   </script>
 *
 * viewId của layout chain được đọc từ APP_CONFIGS.view.ssrData khi server có
 * cung cấp; DOM marker chỉ là fallback tương thích cho output cũ.
 * Trả null nếu không phải trang server-rendered → CSR boot bình thường.
 */
export function readSSRBoot(): SSRBootInfo | null {
    if (typeof document === 'undefined') return null;
    const el = document.querySelector('script[type="application/json"][data-ref="saola-ssr"]');
    if (!el || !el.textContent) return null;
    try {
        const info = JSON.parse(el.textContent);
        if (info && typeof info.view === 'string' && typeof info.viewId === 'string') {
            return {
                view: info.view,
                viewId: info.viewId,
                container: typeof info.container === 'string' ? info.container : undefined,
            };
        }
    } catch (e) {
        console.warn('[Bootstrap] SSR boot JSON không hợp lệ:', e);
    }
    return null;
}

/**
 * Đọc boot config server nhúng qua `window.APP_CONFIGS` (contract server hiện tại)
 * và map về shape config của client (`{ view, router, api }`).
 *
 * Server (`_system/page/end.blade.php`) đã emit:
 *   window.APP_CONFIGS = {
 *     container: '#app-root',
 *     router: { mode, base, allRoutes: [{name,path,params,component}], ... },
 *     ...
 *   }
 * `allRoutes` đã đúng shape `Router.addRoutes` cần ({path, component}).
 *
 * Trả null nếu không có APP_CONFIGS (→ app tự truyền config cho App.start).
 */
export function readBootConfig(): Record<string, any> | null {
    if (typeof window === 'undefined') return null;
    const cfg = (window as any).APP_CONFIGS;
    if (!cfg || typeof cfg !== 'object') return null;

    const out: Record<string, any> = {};
    if (cfg.i18n && typeof cfg.i18n === "object") out.i18n = cfg.i18n;

    // view.systemData (server: __layout__/__base__/__page__/...) PHẢI tới được
    // ViewManager: compiled factory destructure `__layout__` từ systemData để
    // resolve superView (`${__layout__+"base"}`). Thiếu → 'undefinedbase' →
    // "View not found in registry" + page render() trả rỗng.
    const view: Record<string, any> = {};
    if (typeof cfg.container === 'string') {
        view.container = cfg.container;
    }
    if (typeof cfg.view?.dataEndpoint === 'string') view.dataEndpoint = cfg.view.dataEndpoint;
    if (cfg.view?.fetchOptions && typeof cfg.view.fetchOptions === 'object') view.fetchOptions = cfg.view.fetchOptions;
    if (cfg.api && typeof cfg.api === 'object') out.api = cfg.api;
    // Dist builds (sao-dist) choose the token transport; a server-rendered page never sends this.
    if (cfg.auth && (cfg.auth.mode === 'bearer' || cfg.auth.mode === 'cookie')) {
        out.auth = { mode: cfg.auth.mode, ...(typeof cfg.auth.apiUrl === 'string' ? { apiUrl: cfg.auth.apiUrl } : {}), ...(cfg.auth.options && typeof cfg.auth.options === 'object' ? { options: cfg.auth.options } : {}) };
    }

    if (cfg.view?.systemData && typeof cfg.view.systemData === 'object') {
        view.systemData = cfg.view.systemData;
    }
    if (cfg.view?.sharedData && typeof cfg.view.sharedData === 'object') {
        view.sharedData = cfg.view.sharedData;
    }
    if (typeof cfg.view?.revision === 'string') {
        view.revision = cfg.view.revision;
    }
    if (typeof cfg.view?.contextViews === 'string') {
        view.contextViews = cfg.view.contextViews;
    }
    if (cfg.view?.ssrData && typeof cfg.view.ssrData === 'object') {
        view.ssrData = cfg.view.ssrData;
    }
    if (Object.keys(view).length > 0) {
        out.view = view;
    }

    // Danh sách bundle nạp rời (theme…) — server là chỗ DUY NHẤT biết theme nào
    // đang bật, nên client không đoán đường dẫn. Xem EXTENSION_ARCHITECTURE §8.
    // Dữ liệu package chia sẻ cho client (Saola::share phía PHP), đọc qua App.shared().
    if (cfg.shared && typeof cfg.shared === 'object' && !Array.isArray(cfg.shared)) {
        out.shared = cfg.shared;
    }

    if (Array.isArray(cfg.bundles)) {
        out.bundles = cfg.bundles.filter((u: unknown) => typeof u === 'string' && u !== '');
    }

    const routes = cfg.router?.allRoutes ?? cfg.router?.routes;
    if (Array.isArray(routes)) {
        out.router = {
            mode: cfg.router?.mode ?? 'history',
            base: cfg.router?.base,
            defaultRoute: cfg.router?.defaultRoute,
            routes,
            // href(): this page's context, linkable routes of other contexts, every context's hosts, primary origin.
            ...(typeof (cfg.router?.context ?? cfg.context) === 'string' ? { context: cfg.router?.context ?? cfg.context } : {}),
            ...(cfg.router?.links && typeof cfg.router.links === 'object' ? { links: cfg.router.links } : {}),
            ...(cfg.router?.contexts && typeof cfg.router.contexts === 'object' ? { contexts: cfg.router.contexts } : {}),
            ...(typeof cfg.router?.primary === 'string' ? { primary: cfg.router.primary } : {}),
            ...(cfg.router?.origins && typeof cfg.router.origins === 'object' ? { origins: cfg.router.origins } : {}),
        };
    }

    return Object.keys(out).length > 0 ? out : null;
}

/**
 * Merge nông 2 tầng config boot (base) với config app truyền (override).
 * Per top-level key (view/router/api): nếu cả hai là object thì merge nông,
 * ngược lại override thắng. Dùng để config app truyền có ưu tiên hơn boot.
 */
export function mergeBootConfig(
    base: Record<string, any>,
    override: Record<string, any>
): Record<string, any> {
    const out: Record<string, any> = { ...base };
    for (const key of Object.keys(override)) {
        const b = out[key];
        const o = override[key];
        if (b && o && typeof b === 'object' && typeof o === 'object'
            && !Array.isArray(b) && !Array.isArray(o)) {
            out[key] = { ...b, ...o };
        } else {
            out[key] = o;
        }
    }
    return out;
}
