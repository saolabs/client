/**
 * ViewManager — Orchestrateur quản lý view lifecycle.
 *
 * Responsibilities:
 *   1. Load view modules (dynamic import hoặc registry)
 *   2. Invoke factory → get View instance
 *   3. Resolve layout chain (if hasSuperView)
 *   4. commitData cho all views in chain (trước mount: `mounted()` gán state thì giá trị còn nguyên)
 *   5. Mount vào container
 *   6. Start all views (activate reactivity)
 *   7. Track active views for cleanup
 *
 * Khác core/ ViewManager:
 *   - Nhẹ hơn (~300 dòng thay vì 1145)
 *   - Tách rõ concern: ViewManager chỉ orchestrate, không render HTML string
 *   - Element tree rendering → ViewController.render()
 *   - Section system → Block/BlockOutlet
 */
import { type ViewDescriptor } from "./ViewDescriptor.js";
import type { ApplicationInterface } from "../contracts/ApplicationInterface.js";
import { ActiveRouteInterface, RouterNavigationType } from "../contracts/RouterInterface.js";
import { HtmlInterface } from "../contracts/utils.js";
import type { ViewInterface } from "../contracts/ViewInterface.js";
import type { ViewManagerInterface } from "../contracts/ViewManagerInterface.js";
import { BlockManagerService } from "../services/BlockManager.js";
import { SectionManagerService } from "../services/SectionManager.js";
import { PageCacheService } from "../services/PageCache.js";
import { StoreService } from "../services/StoreService.js";
import { InitMode } from "../contracts/common.js";
/**
 * SSR boot info — server nhúng sau khi render xong (RUNTIME_CONTRACT §6).
 * `view` = registry path của page entry, `viewId` = id server đã dùng để prefix
 * markers/classes của page. viewId của layout chain được client discover từ DOM.
 */
export type SSRBootInfo = {
    view: string;
    viewId: string;
    container?: string;
};
type RenderPageViewSuccess = {
    type: 'success';
    message: string;
    view: ViewInterface;
    result: ViewInterface | unknown;
    superView: ViewInterface | null;
    finalView: ViewInterface;
    /** Origin → outermost: [page, inner layout, ..., root layout]. */
    chain: ViewInterface[];
};
type RenderPageViewError = {
    type: 'error';
    message: string;
    view: ViewInterface;
    result: null;
    superView: null;
    finalView: ViewInterface;
    chain: ViewInterface[];
};
type RenderPageViewCancelled = {
    type: 'cancelled';
    message: string;
    /** Máy chủ trả lời URL này bằng một view khác (trang 404 của app): mountView dựng view đó. */
    instead?: {
        view: string;
        data: Record<string, any>;
    };
    view: ViewInterface;
    result: null;
    superView: null;
    finalView: ViewInterface;
    chain: ViewInterface[];
};
type RenderPageViewResult = RenderPageViewSuccess | RenderPageViewError | RenderPageViewCancelled;
export declare class ViewManager implements ViewManagerInterface {
    /** DI container */
    private App;
    private systemData;
    /**
     * Data the server shares with every view of the context (ViewContextManager::share).
     * It arrives once with the document and again only when the context revision changes,
     * so page-data never has to repeat it.
     */
    private sharedData;
    private contextRevision;
    private contextViews;
    /** ROOT DOM container where views mount */
    private container;
    private rootElement;
    /** View module registry: name → factory or async loader */
    private viewRegistry;
    /** Currently mounted views (keyed by path) */
    /** The outermost active view (layout or page) */
    private currentView;
    /** Current layout path — for layout reuse detection */
    private currentLayoutPath;
    private currentLayoutView;
    /** Mounted layouts ordered outermost → innermost. */
    private currentLayoutChain;
    private currentPageView;
    private currentViewType;
    /**
     * SSR boot info — view entry (page) + viewId server đã render. Set ở init()
     * từ config.ssr (đọc từ DOM lúc boot). Router consume 1 lần cho route đầu
     * tiên → hydrateView; các route sau là CSR (SPA takeover).
     */
    private ssrBoot;
    /** Standalone SPA: Laravel data requests may live on a different host. */
    private dataEndpoint;
    private fetchOptions;
    /** Exact Page/Layout instance relationships exported by Blade for hydration. */
    private ssrViewData;
    /** Current layout view info — reused if same layout */
    private currentLayout;
    /** All views in the current mount chain (outermost → innermost) */
    private viewStack;
    /** Whether the manager has been initialized */
    private _isInitialized;
    /** Render counter for debugging */
    private renderCount;
    /** Invalidates fire-and-forget render work when a newer navigation begins. */
    /**
     * Số lượt render `@await` đang bay.
     *
     * Nhánh "có prerender" cố ý fire-and-forget: nó trả skeleton về NGAY rồi
     * mới fetch, nên người gọi không có promise nào để đợi và không có cách
     * nào biết nội dung thật đã vào chưa. Đếm ở đây để {@link isSettled} trả
     * lời được câu đó — công cụ đo, chụp ảnh trang, hay test parity SSR↔CSR
     * đều cần một tín hiệu THẬT thay vì đoán bằng "DOM đứng yên": trang đang
     * chờ dữ liệu thì DOM cũng đứng yên y như đã xong.
     */
    private pendingAsyncRenders;
    /** Không còn render `@await` nào đang bay — nội dung thật đã vào DOM. */
    get isSettled(): boolean;
    private navigationGeneration;
    /** Huỷ khi điều hướng khác bắt đầu: đóng màn báo mất kết nối của lượt cũ. */
    private navigationAbort;
    /** Trang `@await` chưa có dữ liệu: rời đi thì huỷ. Cất vào PageCache thì lần sau quay lại là trang trống, không ai tải nữa. */
    private unloadedPages;
    store: StoreService;
    blockManager: BlockManagerService;
    sectionManager: SectionManagerService;
    constructor(app?: ApplicationInterface);
    /**
     * Kiểm tra một view có đang mount (active) không.
     * Dùng để guard duplicate mount hoặc kiểm tra trạng thái từ bên ngoài.
     */
    isViewMounted(path: string): boolean;
    /** Invalidate async render/fetch work owned by the current navigation. */
    cancelNavigation(): void;
    private nextNavigation;
    /**
     * Destroy ViewManager hoàn toàn — dọn sạch mọi view, DOM, state.
     * Gọi khi teardown app (hot reload, test cleanup, unmount root).
     */
    destroy(): void;
    /**
     * Set the DI container reference.
     */
    setApp(app: ApplicationInterface): void;
    /**
     * Set the root DOM container.
     */
    setContainer(container: HTMLElement): void;
    /**
     * Get the root container element.
     */
    getContainer(): HTMLElement | null;
    /**
     * Register view modules.
     *
     * @example
     * viewManager.setViewRegistry({
     *   'web.home': () => import('./views/web/home.js'),
     *   'web.about': () => import('./views/web/about.js'),
     *   'layouts.main': () => import('./views/layouts/main.js'),
     * });
     */
    setViewRegistry(registry: Record<string, ((...args: any[]) => any) | (() => Promise<any>) | ViewDescriptor>): void;
    /** View mô tả thuần dữ liệu (không import runtime) → factory; mọi dạng khác giữ nguyên. */
    private adaptViewEntry;
    /**
     * Register a single view module.
     */
    registerView(name: string, loader: ((...args: any[]) => any) | (() => Promise<any>) | ViewDescriptor): void;
    /**
     * Initialize the ViewManager.
     */
    init(config?: {
        container?: HTMLElement | string;
        registry?: Record<string, any>;
        ssr?: SSRBootInfo | null;
        systemData?: Record<string, any>;
        sharedData?: Record<string, any>;
        ssrData?: Record<string, any>;
        revision?: string;
        contextViews?: string;
        dataEndpoint?: string;
        fetchOptions?: Record<string, any>;
    }): void;
    /**
     * Phương án CUỐI khi không error boundary nào xử lý (xem ViewController.onError):
     * ghi đè cả container. Dựng bằng DOM API + textContent — message/details có thể
     * mang nội dung từ server/URL, nội suy vào innerHTML là đường tiêm HTML.
     */
    showError(message: string, details?: any): void;
    /**
     * Khoá registry thật sự dùng cho `name`.
     *
     * Server có ThemeAwareViewFinder nên một view theme không đè vẫn render
     * được từ base. Client không có đường đó: `__layout__` là tiền tố của CẢ
     * context, nên `@extends(__layout__ + "workspace")` sinh khoá
     * `themes.{slug}.layouts.workspace` dù registry chỉ có bản của base.
     * Server gửi kèm cặp `__view_fallback_from__/to__` trong systemData; ở đây
     * chỉ đổi tiền tố khi khoá gốc không có.
     */
    private resolveRegistryKey;
    hasView(name: string): boolean;
    exists(name: string): boolean;
    /** Read compiler/builder metadata without invoking setup or importing a lazy chunk. */
    getViewMiddleware(name: string): readonly string[];
    /**
     * generateViewId — tạo unique ID cho mỗi view instance.
     *
     * Compiled output gọi:
     *   const __VIEW_ID__ = __data__.__SSR_VIEW_ID__ || App.View.generateViewId();
     *
     * Dùng trong constructor của compiled View class để gán viewId
     * (tránh hai instance cùng view path dùng chung ID gây clobber registry).
     */
    generateViewId(): string;
    /**
     * Bộ đếm cho view do CLIENT tạo (CSR / điều hướng SPA).
     *
     * Tiền tố 'c' — server dùng 'v' (ViewContextServiceProvider) — nên hai nguồn
     * id không thể trùng nhau theo cấu trúc, không phải nhờ may mắn ngẫu nhiên.
     * View hydrate từ SSR KHÔNG đi qua đây: nó nhận thẳng __SSR_VIEW_ID__ của
     * server, nên hai phía luôn khớp.
     */
    private viewSeq;
    /** Factory đã unwrap của các view lazy — tránh await + unwrap lại mỗi lần navigate. */
    private resolvedFactories;
    /**
     * Tạo View instance. Hỗ trợ registry lazy (`() => import('./x.js')`) — dùng
     * cho view cấp ROUTE (mountView/hydrateView). `@include`/`@extends` chạy
     * trong render tree đồng bộ nên dùng `resolveViewSync()`.
     */
    view(name: string, data: Record<string, any>, cache: boolean): Promise<any>;
    /**
     * Bản đồng bộ cho `@include`/`@extends` — render tree không await được.
     * View lazy CHƯA preload → null + hướng dẫn, thay vì trả Promise làm vỡ
     * ngầm ở `view.__ctrl__` phía sau.
     */
    resolveViewSync(name: string, data: Record<string, any>, cache: boolean): any;
    /** Nạp trước một view lazy để `@include`/`@extends` dùng được đồng bộ sau đó. */
    preloadView(name: string): Promise<boolean>;
    private viewFromStore;
    /**
     * Truyền data PHẲNG cho factory: compiled factory nhận __data__ là chính
     * object data (đọc __data__.__SSR_VIEW_ID__, setup({data:__data__})).
     * Trước đây bọc { data } → __data__.__SSR_VIEW_ID__ = undefined và ctrl.data
     * bị lồng (vỡ route-param). Xem docs/HYDRATION.md §9.2.
     */
    /** Shared data sits underneath a view's own data, the way the server merges it before rendering. */
    private withSharedData;
    /** `__site`: nhóm thiết lập công khai của website, cùng bản mà mọi view nhận. */
    getSite(): Readonly<Record<string, any>>;
    private buildSystemData;
    private finalizeView;
    /**
     * Chuẩn hoá kết quả resolve của registry lazy về factory `(data, sys) => View`.
     * Chấp nhận: module namespace (`{ default: factory }`), factory trần, hoặc
     * View instance — người viết registry không phải tự `.then(m => m.default)`.
     */
    private unwrapLazyFactory;
    private createRenderPageViewError;
    private createRenderPageViewCancelled;
    private isNavigationCurrent;
    private createRenderPageViewSuccess;
    private getRenderResultType;
    callViewRenderFactory(view: ViewInterface, method?: 'render' | 'prerender', data?: Record<string, any>, mountRoot?: HtmlInterface | null, initMode?: InitMode, cache?: boolean, renderLevel?: number, navigationGeneration?: number): Promise<RenderPageViewResult>;
    /**
     * Discover viewId của một layout/superView từ SSR DOM (hydration).
     *
     * Page gọi extendView() KHÔNG truyền viewId của layout (server tự sinh id),
     * nên client lấy lại id từ quan hệ instance mà Blade export. Nếu output cũ
     * chưa có quan hệ này, client mới discover từ metadata/marker trong DOM.
     *
     * Nested chain ưu tiên quan hệ parent chính xác trong APP_CONFIGS.view.ssrData,
     * sau đó mới tới `data-view-name`/`data-view-id`; marker scan là fallback.
     */
    private discoverChainViewId;
    /**
     * Tải dữ liệu của view `@await`/`@fetch`. Không tải được mà view không tự xử lý lỗi (`onError`) thì:
     *   - máy chủ từ chối kèm một view: đó là câu trả lời — chính view này thì dựng với dữ liệu kèm theo, view khác
     *     (trang 404 của app) thì trả `instead`;
     *   - còn lại: hiện màn báo và chờ ở đây tới khi tải được, nên nơi gọi dựng tiếp như chưa có gì xảy ra.
     *
     * `back` được hỏi lúc màn báo mở ra: cách rời đi, nếu có chỗ để về.
     * `null`: không tải được và đừng chờ — đã có điều hướng khác, view đã tự xử lý lỗi, request bị chủ động huỷ, hoặc
     * bản build không có máy chủ nào để hỏi.
     */
    private fetchViewData;
    /** Bản tĩnh hay `file://` không khai báo `apiUrl` thì dữ liệu trang vốn không có, không phải là đang mất kết nối. */
    private hasServer;
    renderPageView(view: ViewInterface, data: Record<string, any>, mountRoot?: HtmlInterface | null, initMode?: InitMode, cache?: boolean, renderLevel?: number, navigationGeneration?: number): Promise<RenderPageViewResult>;
    /**
     * Mount view khi navigate — luồng chuẩn (ROUTE_RENDER_FLOW.md):
     *   sweep TTL → duplicate guard → pause+cache trang cũ (standalone LẪN
     *   page thuộc layout) → thử restore từ PageCache (theo view name + URI,
     *   trong TTL, mọi navigation type) → mount mới
     *   (render → commitData → mount DOM → start).
     *
     * Lifecycle khi RỜI trang (deactivatePage):
     *   - page cacheable  → pause (pausing/paused) + detach DOM → PageCache
     *   - page cache:false → destroy (stopping/stopped → unmounting/unmounted → destroyed)
     *   - layout KHÔNG đổi → không hook nào fire trên layout (giữ nguyên DOM + subscription)
     *   - layout đổi/về standalone → destroy layout chain
     */
    private localeInvalidated;
    /** Trang dựng dưới danh tính đăng nhập cũ: rời đi thì huỷ, không cất vào PageCache. */
    private authStalePages;
    /** Lượt điều hướng đang chạy bắt đầu từ một trang còn dùng được (không phải lần mở đầu). */
    private hasPageBehind;
    /**
     * Danh tính đăng nhập đổi (đăng nhập, đăng xuất, đổi người dùng): mọi trang đã dựng mang dữ liệu của người trước.
     * Xoá PageCache, và trang đang hiển thị — vẫn để nguyên cho tới khi rời — sẽ bị huỷ thay vì được cất, để quay lại
     * URL đó luôn tải dữ liệu của người hiện tại.
     */
    invalidateAuth(): void;
    invalidateLocale(): void;
    mountView(name: string, data?: Record<string, any>, route?: ActiveRouteInterface, navigationType?: RouterNavigationType): Promise<any>;
    /** Commit the successfully mounted/hydrated chain as the only active route state. */
    private commitActiveChain;
    /**
     * Common post-render transaction. Rendering decides the Page/Layout chain;
     * this step applies the DOM strategy, activates it, then publishes one
     * coherent active-chain state.
     */
    private activateRenderedChain;
    /** CSR strategy: insert new DOM, while preserving/reusing a compatible Layout. */
    private activateCreatedChain;
    /**
     * Đưa `@section` của page tới `@yield` của layout.
     *
     * `mountViewSections` lọc yield theo `yieldEl.ctx.viewId`, mà YIELD THUỘC
     * LAYOUT khai báo nó chứ không thuộc page — nên gọi riêng với viewId của
     * page thì không yield nào khớp. Chỉ quét các layout MỚI cũng không đủ:
     * điều hướng giữa hai trang dùng chung một layout thì `common` phủ hết
     * chuỗi, vòng lặp mount layout không chạy lần nào, và section của trang mới
     * không bao giờ tới nơi.
     *
     * Quét cả chuỗi là an toàn: mountViewSections chỉ áp lại `activeSections`
     * hiện hành vào từng yield, gọi thừa không đổi kết quả.
     */
    private mountSectionsAcrossChain;
    /** Hydration strategy: claim Blade DOM without insert/clear mutations. */
    private activateHydratedChain;
    /**
     * Destroy layout cũ (đổi layout hoặc về standalone).
     * Page cũ đã rời ở Phase 1 (deactivatePage) — không destroy tại đây.
     */
    private destroyLayoutView;
    private destroyLayoutChain;
    /** bfcache-style cache cho trang đã ghé (ROUTE_RENDER_FLOW.md §8) */
    pageCache: PageCacheService;
    /**
     * Cache key = `${viewName}::${requestUri}` — URI gồm path + query,
     * KHÔNG gồm hash (strip defensive tại đây).
     */
    private cacheKey;
    /**
     * Cache key cho layout — namespace riêng, không đụng key page (name::uri).
     * Theo layout GỐC: instance gốc là duy nhất dù đứng đầu nhiều chuỗi
     * (`base`, `base>shell`), nên chỉ có một bản DOM của nó trong cache.
     */
    private layoutCacheKey;
    private layoutChainIdentity;
    /**
     * Rời một layout (đổi layout / về standalone): pause + detach toàn vùng DOM
     * → PageCache (key `__layout__::{path}`). KHÁC destroy ở 2 điểm:
     *   1. Instance GIỮ NGUYÊN trong store — extendView của page sau trả lại
     *      đúng instance này (đang paused) → resumeLayoutFromCache nhận ra.
     *   2. Outlets gỡ khỏi BlockManager registry (không destroy) — tránh
     *      mountAll đụng outlet trùng tên của layout đang nằm trong cache.
     * Layout khai cache:false (hoặc ttl 0) → destroy như cũ.
     */
    private deactivateLayout;
    private deactivateLayoutChain;
    /**
     * Layout gốc lấy từ store đang PAUSED (đã vào cache trước đó) → reattach
     * fragment + resume cả chuỗi đã cất thay vì mount lại. Trả chuỗi vừa gắn,
     * rỗng nếu gốc là instance mới hoặc cache đã hết.
     */
    private resumeLayoutChainFromCache;
    /** Đăng ký lại outlets của layout vừa resume vào BlockManager registry */
    private reregisterLayoutOutlets;
    /**
     * Navigate rời một page: pause + detach DOM → PageCache.
     *   - Standalone: detach toàn vùng wrapper (markers + content).
     *   - Page thuộc layout: detach block content THEO OUTLET — layout giữ nguyên,
     *     không hook nào fire trên layout.
     * View khai cache:false (hoặc ttl 0) → destroy luôn.
     */
    private deactivatePage;
    /** Roll back an early Layout-page detach when prepare/render did not commit. */
    private restoreDeactivatedPage;
    /**
     * Cache hit: gắn lại DOM + resume — không render, không gọi API.
     *   - Entry standalone: layout cũ (nếu còn) pause+cache → gắn fragment vào container.
     *   - Entry layout-page: layout đang mount trùng layoutPath → restore thẳng
     *     vào outlets. Không trùng → thử resurrect layout từ layout cache
     *     (bfcache đầy đủ: restore CẢ layout LẪN page trong một lần). Layout
     *     cũng không có trong cache → putBack entry (còn TTL thì lần điều hướng
     *     sau restore được), trả null để caller mount tươi.
     * Scroll: pop → khôi phục vị trí cũ; push → về đầu trang.
     */
    private restoreFromCache;
    unmountAll(): void;
    /**
     * Apply an atomic context update received from a JSON response before the
     * Router retries navigation with the newly materialized route table.
     */
    requiresReloadForViewContext(state: Record<string, any>): boolean;
    applyViewContext(state: Record<string, any>): boolean;
    getContextRevision(): string | null;
    private extractAsyncData;
    /**
     * hydrateView — Hydrate một view đã được server-side render.
     *
     * SSR flow:
     *   1. Laravel render Blade template → HTML gửi về client
     *   2. Blade dùng $__VIEW_ID__ để prefix class của mỗi element (e.g. "v12345-af0882bc")
     *   3. Laravel truyền $__VIEW_ID__ về client qua page data (__SSR_VIEW_ID__)
     *   4. Client gọi hydrateView() — view được tạo với cùng viewId
     *   5. Html elements tìm server-rendered DOM nodes bằng class {viewId}-{elementId}
     *   6. Reactive regions claim server markers via markerRegistry.claim()
     *   7. Event handlers và state subscriptions được gắn vào DOM đã có
     *
     * Lưu ý: Không gây layout shift vì cấu trúc DOM được reuse (Html claim),
     * chỉ text nodes và markers được re-tạo (nội dung giống nhau nên không thấy được).
     *
     * @param name - View registry key (e.g. 'web.home')
     * @param data - View data, PHẢI chứa __SSR_VIEW_ID__ từ server
     * @param route - Active route (optional)
     *
     * Tham chiếu: COMPILER_CONTRACT.md §hydration, Html.ts §constructor
     */
    /**
     * hydrateView — Hydrate một view đã được server-side render (SSR).
     *
     * Flow:
     *   1. Server (Laravel) render Blade → HTML gửi về client
     *   2. Blade dùng $__VIEW_ID__ prefix class mỗi element ("v12345-af0882bc")
     *   3. Client gọi hydrateView() với __SSR_VIEW_ID__ = cùng viewId
     *   4. Html elements claim server DOM nodes bằng class {viewId}-{elementId}
     *   5. Output claim comment markers + text nodes giữa markers
     *   6. Event handlers và state subscriptions gắn vào DOM có sẵn
     *
     * Khác mountView:
     *   - Không xoá DOM cũ, không tạo HTML element mới (claim cái đã có)
     *   - Markers (Reactive, Output) vẫn được tạo mới nếu server không emit
     *   - Sau hydrate, SPA navigation dùng mountView bình thường (CSR)
     */
    hydrateView(name: string, data: Record<string, any> & {
        __SSR_VIEW_ID__: string;
    }, route?: ActiveRouteInterface): Promise<any>;
    getCurrentLayout(): ViewInterface | null;
    getCurrentView(): ViewInterface | null;
    /** Layout chain đang mount, ngoài → trong (devtools/debug). */
    getLayoutChain(): ViewInterface[];
    /** Còn SSR boot chưa consume? (route đầu tiên nên hydrate thay vì mount) */
    hasSSRBoot(): boolean;
    /** The page the server rendered, before it is consumed: what a URL outside the route table (a 404) still hydrates. */
    ssrBootView(): string | null;
    /**
     * `view` là trang lỗi (nằm trong thư mục `errors`, như Laravel) mà máy chủ vẽ cho URL đang mở, và client có nó để hydrate.
     * Trang tĩnh (không có revision) không tính: host tĩnh trả cùng một `404.html` cho mọi URL không có tệp, kể cả URL có route.
     */
    isServerErrorView(view: string): boolean;
    /**
     * Bản dist mở thẳng một URL ngoài bảng route: view này không có nội dung, chỉ để `fetchViewData` hỏi máy chủ rồi nhường chỗ
     * cho view máy chủ trả lời hoặc màn báo.
     */
    unroutedView(): string | null;
    /**
     * Lấy viewId SSR cho một view name nếu nó là entry server đã render, rồi
     * CONSUME (xoá) — đảm bảo chỉ route ĐẦU TIÊN hydrate; navigate sau là CSR.
     * Trả null nếu không có SSR boot hoặc view không khớp entry.
     */
    consumeSSRViewId(viewName: string): string | null;
    getViewStack(): ViewInterface[];
    isInitialized(): boolean;
}
/** Remap only implicit page-data requests; explicit @await URLs keep their meaning. */
export declare function resolveViewDataUrl(routeUrl: string, dataEndpoint?: string | null): string;
export {};
//# sourceMappingURL=ViewManager.d.ts.map