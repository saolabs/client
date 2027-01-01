import type { BlockInterface, BlockOutletInterface, BlockRenderFactory } from "../contracts/BlockInterface.js";
import type { FragmentInterface, HtmlInterface, SaoChildrenFactory, SaoChildrenFactoryOutput, SaoChildrenSlotContent, SaoElementEventHandler, SaoNodeInterface, OutputInterface, TextInterface, WrapperInterface, YieldInterface, EventModifier } from "../contracts/ElementInterface.js";
import type { LoopContextInterface } from "../contracts/LoopContextInterface.js";
import type { ReactiveChildrenFactory, ReactiveInterface } from "../contracts/ReactiveInterface.js";
import type { ViewControllerInterface, ViewType, ViewConfig, ViewRuntimeConfig, ViewControllerConfig, ErrorInfo, EventInvoker } from "../contracts/ViewControllerInterface.js";
import type { ViewInterface, ViewRenderFactory } from "../contracts/ViewInterface.js";
import type { SaoObjectType } from "../types/utils.js";
import { ViewState } from "./ViewState.js";
import { ResourceScope } from './ResourceScope.js';
import { LoopContext } from "./LoopContext.js";
import { Component } from "../elements/Component.js";
import type { ViewUserConfig } from "./View.js";
import { ApplicationInterface } from "../contracts/ApplicationInterface.js";
import { SectionContentRenderer, SectionContentType, SectionInterface, SectionItemType } from "../contracts/SectionInterface.js";
import { InitMode } from "../contracts/common.js";
import { FusedRow } from "../elements/FusedRow.js";
import { ComponentInterface } from "../contracts/ComponentInterface.js";
import { ForeachSlotCache } from "../elements/ForeachSlotCache.js";
type ElementChild = ReactiveInterface | ComponentInterface | HtmlInterface | TextInterface | FragmentInterface | OutputInterface | BlockOutletInterface | YieldInterface | SaoNodeInterface;
/**
 * ViewController — the brain behind a View.
 *
 * Manages:
 *   - Reactive state (ViewState) — useState, subscribe, batch flush
 *   - DOM element tree — via Html, Reactive, TextElement, Fragment
 *   - Events — addEventListener TRỰC TIẾP trên từng element (KHÔNG delegation),
 *     dọn hàng loạt bằng một AbortController chung. Giống React 17+/Vue/Svelte.
 *   - Loop contexts — @foreach, @for, @while with LoopContext stack
 *   - Block management — for layout views with @useBlock
 *   - Lifecycle — setup, render, destroy
 *   - Reactive scheduling — batched DOM updates via requestAnimationFrame
 *
 * KEY DIFFERENCE from core/ViewController:
 *   OLD: render() returns HTML string → innerHTML → scan DOM for bindings
 *   NEW: render() builds element tree directly → Reactive regions update in-place
 *
 * Compiled .one output calls methods like:
 *   this.__ctrl__.addEventListener(el, 'click', handlers)
 *   this.__ctrl__.states.__.useState(0, 'count')
 *   this.__ctrl__.__foreach(items, (item, key, index, loop) => [...])
 */
export declare class ViewController implements ViewControllerInterface {
    saoType: SaoObjectType;
    viewId: string;
    path: string;
    viewType: ViewType;
    /** The View instance this controller manages */
    view: ViewInterface;
    /** Reactive state manager */
    states: ViewState;
    /** App container reference (set later by framework) */
    private __App;
    /** Parent view controller (for nested views) */
    parent: ViewControllerInterface | null;
    /** Child view controllers (for nested views) */
    children: ViewControllerInterface[];
    /** Layout (super) view's controller */
    superView: ViewControllerInterface | null;
    /** Path to layout (super) view — e.g. 'layouts.main' */
    superViewPath: string | null;
    /** Data last passed to the layout by `@extends` — re-applied when the page is restored from PageCache (render() does not run then). */
    superViewData: Record<string, any> | null;
    /** Whether this controller IS a layout */
    isSuperView: boolean;
    /** For layouts: the original page view's controller (for block mounting) */
    originView: ViewControllerInterface | null;
    /** Raw input data from route/parent */
    data: Record<string, any>;
    /**
     * Component (@include) đã dựng view này — null với view gốc của route.
     *
     * Đây là lớp trung gian cha↔con: cha khai báo listener tại thẻ, Component
     * giữ bảng đó, con phát qua {@link emit}.
     */
    ownerComponent: ComponentInterface | null;
    /** User-defined config from setup() */
    private config;
    /** Typed runtime config from compiled $__setup__ */
    private runtimeConfig;
    /** Track own properties to avoid conflicts when setting user config */
    private ownProperties;
    /** Root Html element — the container this view renders into */
    private rootElement;
    private parentElement;
    /** Root element tree returned by renderFactory (Fragment, Html, etc.) */
    private _rootTree;
    /** Compiled render factory — produces the element tree */
    private renderFactory;
    /** Compiled prerender factory — produces the prerender element tree */
    private prerenderFactory;
    childrenFactory: SaoChildrenFactory | null;
    /** Stored render output for lifecycle management */
    renderOutput: any;
    /** Stored prerender output for hydration or caching */
    prerenderOutput: any;
    /** DOM children — for compatibility with HtmlInterface */
    domChildren: Node[];
    /** Flag: currently in a virtual render (for hydration or caching) */
    isVirtualRendering: boolean;
    initMode: InitMode;
    /** Pending reactive updates — deduped, flushed in one RAF */
    private pendingReactiveUpdates;
    private reactiveFrame;
    /** Centralized AbortController for all event listeners */
    /** Exact listener references for cleanup when an individual Html node dies. */
    elementEventHandlers: Map<HTMLElement, Map<string, EventInvoker>>;
    /** Current loop context stack (@foreach, @for, @while) */
    loopContext: LoopContext | null;
    /**
     * Active ForeachSlotCache — được set bởi Reactive.renderForeach() trước khi
     * gọi childrenFactory. __foreach() đọc cache này để quyết định reuse hay create.
     * Reset về null ngay sau khi childrenFactory trả về.
     */
    _currentForeachCache: ForeachSlotCache | null;
    /** State key của vùng @foreach đang render (Reactive đặt quanh factory). */
    _foreachMemoKeys: readonly string[] | null;
    /** Lượt render này có được giữ nguyên dòng không đổi không. */
    _foreachMemoSkip: boolean;
    /** Tăng mỗi lần cha đẩy data mới xuống — biến data không có version riêng. */
    private _dataEpoch;
    /** Công tắc tắt việc bỏ qua dòng không đổi của @foreach (để khoanh lỗi). */
    static foreachMemo: boolean;
    /** Công tắc tắt nhân bản khuôn dòng của @foreach (để khoanh lỗi). */
    static rowCloning: boolean;
    /** Khuôn của dòng đang dựng — Html gốc của dòng lấy bản sao từ đây. */
    _rowProto: Node[] | null;
    _rowProtoIndex: number;
    /** Đang nhận lại node con từ một cây vừa nhân bản; con trỏ tới node kế tiếp. */
    _adoptActive: boolean;
    _adoptCursor: Node | null;
    _adoptOk: boolean;
    /** Đang dựng thử dòng đầu để làm khuôn; gặp thứ không nhân bản được thì dừng. */
    _probing: boolean;
    /** Có vòng lặp chạy bên trong phạm vi đang xét (số dòng con thay đổi → không có khuôn cố định). */
    _structDirty: boolean;
    _foreachSkipRegistry: boolean;
    foreachRegistry: Map<string, any> | null;
    private htmlArgs;
    private inlineForeachCaches;
    /** Deferred child factories retain the row scope in which they were created. */
    private scopeFactory;
    private inForeachScope;
    /** Section management across views */
    sections: Map<string, SectionInterface>;
    /** Block slots in layout views */
    blocks: Map<string, BlockInterface>;
    elements: Map<string, ElementChild>;
    preloadElement: WrapperInterface | null;
    mainElement: WrapperInterface | null;
    /** Wrapper instance RIÊNG cho render/prerender — dùng chung sẽ làm
     *  preloadElement === mainElement → swap skeleton→main destroy nhầm chính nó */
    private wrapperInstances;
    /** Whether this view is currently active (mounted in DOM) */
    isActive: boolean;
    /** Whether initial data has been committed */
    private _isDataCommitted;
    /** Whether the view has been mounted */
    private _isMounted;
    /** Whether the reactive element tree has been started. */
    private _isStarted;
    /** Whether the view has been fully destroyed */
    private _isDestroyed;
    /** Whether this instance's styles/scripts are currently counted in AssetManager
     *  (true = đang góp 1 ref vào real DOM). Giữ acquire/release cân bằng. */
    private _assetsLive;
    /** For future use: scanning DOM for bindings */
    protected isScanMode: boolean;
    urlPath: string | null;
    callingMethod: string | null;
    constructor(view: ViewInterface, path?: string, viewType?: ViewType, viewId?: string | null);
    private _scope?;
    get scope(): ResourceScope;
    private afterDomCallbacks;
    private afterDomRAF;
    private afterDomRevision;
    /** One-shot callback after this view's state and DOM queues settle. */
    afterDom(callback: () => void): () => void;
    private flushAfterDom;
    private cancelAfterDom;
    /**
     * Setup — called by compiled $__setup__ with full config.
     *
     * Lưu config, extract metadata, lưu render factory.
     * CHƯA gọi commitConstructorData — đợi ViewManager gọi commitData().
     */
    setup(config: ViewRuntimeConfig): void;
    getConfig(key?: string, defaultValue?: any): ViewControllerConfig | any;
    /** Set static view config shared by all instances of a compiled view class. */
    setStaticConfig(config: ViewConfig): void;
    /** Đang chạy onError của chính controller này — chặn đệ quy nếu handler tự throw. */
    private _handlingError;
    /**
     * Error boundary: tìm handler gần nhất theo chuỗi `parent`, gọi nó, trả fallback.
     *
     * Bất biến:
     *   - handler trả undefined → coi như KHÔNG xử lý, bubble tiếp lên cha
     *     (cho phép chỉ log mà không đổi UI).
     *   - handler tự throw → bỏ qua boundary đó, bubble tiếp (không lặp vô hạn).
     *   - không boundary nào xử lý → { handled:false }, caller giữ hành vi cũ.
     */
    handleError(err: unknown, info: ErrorInfo): {
        handled: boolean;
        fallback?: any;
    };
    /** Set user-defined properties/methods on the View instance */
    setUserDefinedConfig<T extends object>(userConfig: ViewUserConfig<T>): void;
    /** Set the compiled render factory */
    setRenderFactory(factory: ViewRenderFactory): void;
    /** Set root element — the container this view renders into */
    setRootElement(rootElement: HtmlInterface): void;
    setParentElement(parent: HtmlInterface | null): void;
    /** Render the view's element tree into rootElement.
     *
     * The compiled render factory (bound to this ViewController) returns
     * the root element tree (typically a Fragment). We set its parent
     * to rootElement, call render() to build DOM, and store the reference
     * for start/stop lifecycle management.
     */
    render(): any;
    prerender(): any;
    hydrate(): any;
    hydrateRender(): any;
    hydratePrerender(): any;
    /** Gọi an toàn một lifecycle hook nếu user có định nghĩa trên View. */
    private callHook;
    /**
     * Mount — instance vào real DOM.
     *   - root != null: gắn DOM tree (mainElement/preloadElement) vào root.
     *   - root == null: nội dung đã được đặt sẵn (block outlets / component markers),
     *     chỉ fire hook + acquire asset.
     * Fire mounting/mounted MỘT lần mỗi vòng đời; pause→resume dùng resuming/resumed.
     */
    mount(root?: HtmlInterface | null): void;
    /** Unmount — gỡ instance khỏi real DOM (fire hook + release asset). */
    unmount(): void;
    /** Đăng ký style/script của component vào real DOM (insert khi ref 0→1). */
    private acquireAssets;
    /** Gỡ đăng ký style/script (remove khi ref 1→0). */
    private releaseAssets;
    /** Các Element gốc của instance (giữa markers của Wrapper) — để tag scoped style. */
    private getSubtreeRoots;
    /**
     * Start — activate reactive subscriptions throughout the element tree.
     * Called AFTER render() and commitData().
     *
     * Flow: render() → commitData() → start()
     * This ensures initial state values are set before subscriptions fire.
     */
    start(): void;
    private _lifecycleState;
    /** Data nhận được trong lúc paused (async fetch về muộn) — apply khi resume */
    private _bufferedData;
    /** Only children paused by this controller may be resumed by it. */
    private _pausedChildren;
    get lifecycleState(): string;
    /**
     * Pause — tạm dừng để vào PageCache:
     *   1. Flush nốt RAF pending (không mất update đang chờ)
     *   2. State listeners → dirty-mode (KHÔNG unsubscribe — ghi sổ key đổi)
     *   3. Hook onPause cho user dọn tài nguyên thô
     * DOM event listeners giữ nguyên — DOM sẽ bị detach nên vô hại.
     */
    pause(): void;
    /**
     * Resume — khôi phục từ PageCache:
     *   1. Apply buffered data (async về trong lúc paused)
     *   2. Thoát dirty-mode → flush đúng các vùng phụ thuộc dirty keys
     *   3. Hook onResume — nơi user quyết định refetch (theo TTL riêng...)
     */
    resume(): void;
    /** Flush đồng bộ các reactive update đang chờ RAF */
    flushReactiveUpdatesNow(): void;
    /**
     * Stop — deactivate reactive subscriptions (for caching/deactivation).
     * DOM stays intact but reactive updates are paused.
     */
    stop(): void;
    /** Full destroy — cleanup everything */
    destroy(): void;
    active(): void;
    deactive(): void;
    /**
     * `this` context cho các hàm compiled config (updateVariableData dùng
     * this.config.updateVariableItemData và this.data).
     */
    private makeConfigThis;
    /**
     * Commit initial data — set initial state values.
     * Called by ViewManager AFTER render + block mounting.
     *
     * Flow: commitConstructorData() → update$xxx(initial) → lockUpdateRealState()
     * FIX(Phase2): trước đây method này RỖNG — compiled commitConstructorData
     * không bao giờ được gọi.
     */
    commitData(): void;
    /**
     * Update data from external source (navigate same view, props từ parent...).
     *
     * Contract data vs state (mô hình React — data:props từ ngoài, state:của instance):
     *   - TRƯỚC commitData (constructor phase): chỉ merge vào this.data. Factory
     *     đã destructure __data__ lúc khởi tạo; state sẽ do commitData() init MỘT
     *     lần. KHÔNG chạy updateVariableData ở đây — nếu chạy, sequence
     *     unlock→lock của nó làm commitConstructorData về sau thành no-op
     *     (update$xxx bị lock chặn) → state init phụ thuộc data rỗng hay không.
     *   - SAU commitData: đường props-update chuẩn — unlock → updateVariableData
     *     (trait cập nhật biến data + notify các key dẫn xuất từ data) → lock.
     *     Instance state (init bằng literal) KHÔNG được reset ở đây — đó là
     *     trách nhiệm của compiled updateVariableData (COMPILER_CONTRACT).
     * Khi paused: buffer lại, apply lúc resume (ROUTE_RENDER_FLOW §8.2).
     */
    updateData(newData: Record<string, any>): void;
    /**
     * Con phát sự kiện lên ĐÚNG cha đã include nó: `emit('edit', card['id'])`.
     *
     * Kênh trực tiếp, không qua App.Event — hai instance cùng view không nghe
     * nhầm của nhau, và không có gì để gỡ đăng ký lúc destroy. Không ai lắng
     * nghe thì im lặng, đúng như một DOM event không listener.
     *
     * Trả về giá trị handler trả về, nên con hỏi cha được (`if (!emit('close'))`).
     */
    emit(event: string, ...args: any[]): any;
    /** Áp data vào biến data (trait) từng key — không đụng state, không đụng lock */
    private applyDataTrait;
    /**
     * Update single data item — cùng contract với updateData (xem trên).
     */
    updateDataItem(key: string, value: any): void;
    /**
     * Register event listeners on an element.
     * All listeners are tracked via AbortController for centralized cleanup.
     *
     * Handlers can be:
     *   - Direct function: (event) => { ... }
     *   - Object with handler + params: { handler: fn, params: [...] }
     *   - Object with string handler (method name on view): { handler: 'handleClick' }
     */
    /**
     * Bọc handler theo modifier của `@click.prevent.stop(...)`.
     * `self` kiểm TRƯỚC: event từ element con thì coi như không xảy ra, nên
     * cũng không được preventDefault/stopPropagation (giống Vue).
     * `once` KHÔNG xử lý ở đây — nó là option của addEventListener.
     */
    private wrapEventModifiers;
    /** Chạy danh sách handler compiler khai báo cho MỘT event. */
    invokeEventHandlers(handlers: SaoElementEventHandler, event: Event): void;
    addEventListener(element: HTMLElement, event: string, handlers: SaoElementEventHandler, modifiers?: EventModifier[]): void;
    removeEventListener(element: HTMLElement, event: string): void;
    /**
     * Schedule a reactive region for re-render.
     * Multiple calls in the same frame are batched into a single RAF.
     */
    scheduleUpdate(reactive: ReactiveInterface): void;
    /**
     * Có vùng reactive nào đang chờ re-render trong frame này không?
     *
     * StateManager dùng để phân biệt "factory ném vì vùng bọc nó sắp bị dựng
     * lại" với lỗi thật (xem StateManager.retryAfterReactiveFlush).
     */
    hasPendingReactiveUpdate(): boolean;
    private flushReactiveUpdates;
    pushBlockAndSections(): void;
    /**
     * @section(name, ...) — registers content for a matching @yield(name) to
     * consume (possibly in a different controller — page declares, layout
     * yields, same cross-controller relationship as @block/@useBlock).
     */
    section(name: string, config: {
        type: SectionItemType;
        contentType?: SectionContentType;
        stateKeys?: string[];
        [key: string]: any;
    }, contentRenderFactory: SectionContentRenderer): SectionInterface;
    /** `this.yieldContent(name, default)` — synchronous resolve, used inside attribute/prop binding factories. */
    yieldContent(name: string, defaultValue?: any): any;
    /** Decode a raw SSR echo as RCDATA, preserving literal angle brackets. */
    decodeTextContent(value: string): string;
    block(id: string | null, name: string, contentRenderFactory: BlockRenderFactory): BlockInterface;
    blockOutlet(id: string | null | undefined, name: string, parentElement: HtmlInterface | null): BlockOutletInterface;
    mountBlock(id: string | null | undefined, name: string, parent: HtmlInterface | null): BlockOutletInterface;
    /**
     * @useBlock(name) — register a block slot in the layout.
     * Creates a Reactive region between markers that will hold the block content.
     * BlockManager.mountAll() later inserts the page view's block content here.
     */
    useBlock(id: string | null | undefined, name: string, parent: HtmlInterface): BlockOutletInterface;
    yield(id: string, name: string, defaultValue?: any, parentElement?: HtmlInterface | null): YieldInterface;
    wrapper(factory: SaoChildrenFactory): WrapperInterface;
    fragment(id: string | null | undefined, parentElement: HtmlInterface | null, childrenFactory: SaoChildrenFactory): FragmentInterface;
    /**
     * Template and Directive Helpers
     * These methods are called by the compiled output for loops, conditionals, and other directives.
     */
    html(id: string | null | undefined, tagName: string, parentElement: HtmlInterface | null, config: any, childrenFactory?: SaoChildrenFactory): SaoNodeInterface;
    reactive(id: string | null, type: string, parentReactive: ReactiveInterface | null, parentElement: HtmlInterface | null, stateKeys: string[], childrenFactory: ReactiveChildrenFactory): ReactiveInterface;
    output(id: string | null, parent: HtmlInterface | null, isEscapeHTML?: boolean, stateKeys?: string[], contentFactory?: () => string): OutputInterface;
    /**
     * Dòng gộp của `@foreach` (compiler ≥ 3.8): MỘT element cho cả cây con của
     * một phần tử gốc trong thân vòng lặp. `desc` là khuôn tĩnh compiler hoist,
     * `suffix` là phần đuôi id theo vòng lặp, `get(i)` trả giá trị động thứ i
     * của dòng này. Xem FusedRow.
     */
    __fused(desc: any, suffix: string, parentElement: HtmlInterface | null, get: (index: number) => any): FusedRow;
    /**
     * FIX(baseline#2): trả về TextElement (có saoType) thay vì raw Text node.
     * Raw Text node bị mountElementList/Reactive.render bỏ qua → text tĩnh biến mất.
     */
    text(text: string): TextInterface;
    /**
     * Ghi element vào registry + nhớ key để destroy() gỡ lại được.
     * Key là id THÔ; `element.id` phần lớn đã prefix viewId (`${viewId}-${id}`)
     * nên element KHÔNG tự suy ra key được — WeakMap giữ ánh xạ, không giữ
     * element sống.
     */
    private registerElement;
    /**
     * Element tự gỡ khỏi registry trong destroy() — nếu không, `elements` chỉ
     * co lại lúc destroy view, còn id sinh theo item (`{hash}-${item.id}`) thì
     * mỗi trang/mỗi lần refresh lại thêm một corpse vĩnh viễn (đo được:
     * 32 → 182 entry sau 6 trang trong khi DOM vẫn 10 item).
     *
     * Guard `=== el` là bắt buộc: pass mới đã ghi element MỚI vào cùng id TRƯỚC
     * khi prunePass destroy element cũ — xoá vô điều kiện sẽ gỡ nhầm bản mới.
     */
    releaseElement(el: object): void;
    /**
     * Registry guard: element đã destroy không được reuse — trả về corpse
     * (events đã abort, markers đã gỡ) gây render rỗng / stale closure.
     * Xem docs/RUNTIME_CONTRACT.md §2.
     */
    private aliveFromRegistry;
    /** Deterministic fallback counter for the (contract-violating) missing-id path. */
    private _missingIncludeIdCounter;
    /**
     * Resolve the hydrate id for an @include component.
     *
     * The compiler ALWAYS emits a deterministic id (md5[:8] of the position-based
     * base id) so the client marker `s:c:{viewId}-{id}` matches the server-rendered
     * one. A missing id therefore means a compiler/runtime contract violation — and
     * in HYDRATE mode it guarantees a marker mismatch (claimSSRMarkers finds nothing
     * → silent CSR re-render / duplicated DOM).
     *
     * Never invent a RANDOM id here: a random id also makes every `elements.get(id)`
     * lookup miss, so the component is recreated on each render (cache broken). We
     * surface the violation loudly and fall back to a render-stable deterministic id
     * so behaviour stays idempotent even in the broken case.
     */
    private resolveIncludeId;
    include(id: string | null | undefined, path: string | undefined, parentElement: HtmlInterface | null, stateKeys: string[], dataFactory: (parentElement: HtmlInterface | null) => Record<string, any>, listeners?: Record<string, (...args: any[]) => any>): Component;
    includeIf(id: string | null | undefined, path: string, parentElement: HtmlInterface | null, stateKeys: string[], dataFactory: (parentElement: HtmlInterface | null) => Record<string, any>, listeners?: Record<string, (...args: any[]) => any>): Component;
    includeWhen(id: string | null, condition: {
        stateKeys: string[];
        checker: () => any;
    }, path: string, parentElement: HtmlInterface | null, stateKeys: string[], dataFactory: (parentElement: HtmlInterface | null) => Record<string, any>, listeners?: Record<string, (...args: any[]) => any>): Component;
    extendView(path: string, data?: Record<string, any>): ViewInterface | null;
    /** Create and push a new LoopContext onto the stack */
    __setLoopContext(length: number): LoopContext;
    /** Pop the current LoopContext, restore parent */
    __resetLoopContext(): LoopContext | null;
    /** Thẻ đang chứa `@children`/`@slot` của view này; `null` = khe nằm ngay ở gốc view. */
    private slotHosts;
    private slotsStale;
    /**
     * Cha vừa chạy lại chỗ đặt component này (dòng `@foreach` giữ khoá, nhánh `@if`): nội dung khe là closure mới, mang
     * biến của lượt đó, nên thẻ chứa khe phải dựng lại. Phần phụ thuộc state của cha thì tự theo dõi, không qua đây.
     */
    refreshSlots(): void;
    /**
     * @foreach directive — iterate over array or object.
     * Returns array of children (not HTML string like the old system).
     *
     * # Cache-aware re-render (Phase 5 + 5b)
     * Khi `_currentForeachCache` được set (bởi Reactive), __foreach claim slot
     * cho từng item:
     *   - Hit (key khớp + item ref giống) → reuse elements cũ (không recreate DOM)
     *   - Miss → gọi callback → tạo elements mới → store vào cache
     *
     * Cache key:
     *   - `keyFn` (compiler emit từ @key(expr)) → field keying (`item.id`)
     *   - không có → object reference của item (identity keying)
     * Duplicate keys/primitive items phân biệt bằng occurrence (ForeachSlotCache).
     * Ref đổi nhưng key trùng → recreate (closure đóng gói item cũ) — slot cũ
     * được Reactive.prunePass destroy.
     *
     * @example Compiled output (@key(item.id)):
     * ctrl.__foreach(items, (item, key, index, loop) => [
     *     this.html(`id-${item.id}`, 'div', p, {}, () => [this.text(item.name)])
     * ], (item) => item.id)
     */
    /**
     * @children / {{ $children }} — materialize slot content from the parent
     * include only when render traversal reaches ChildrenNode (compiler emit:
     * `...this.__children(__ONE_CHILDREN_CONTENT__, parentElement)`).
     *
     * content có 2 dạng (xem COMPILER _gen_children_slot):
     *   - function `(parentElement) => elements` — element factory từ
     *     @importInclude/custom tag phía parent. Factory đóng gói `this` của
     *     PARENT ctrl → elements thuộc parent scope (state/registry parent),
     *     giống React children.
     *   - string — SSR data hoặc default '' → render text tĩnh (rỗng → []).
     */
    __children(content: SaoChildrenSlotContent, parentElement: HtmlInterface | null): SaoChildrenFactoryOutput;
    __foreach<T>(list: T[] | Record<string, T>, callback: (item: T, key: string, index: number, loop: LoopContextInterface, identity: number) => any, keyFn?: (item: T, index: number) => any, reconcile?: boolean, scopeId?: string, memo?: 0 | 1 | 2, memoDeps?: readonly string[]): any[];
    /**
     * Dựng thử dòng đầu tiên NGAY (chưa gắn vào trang) để lấy khuôn cho các
     * dòng sau. Chỉ dòng gồm toàn Html / chữ tĩnh / `{{ }}` mới làm khuôn được:
     * component, khối @if, vòng lặp lồng… có vòng đời riêng và số node thay đổi.
     * Gặp thứ như vậy thì dừng dựng thử — phần chưa dựng sẽ đi đường thường.
     */
    private captureRowProto;
    /** Dòng vừa nhân bản: nhận node con và ghi nội dung trước khi gắn vào trang. */
    private prerenderClonedRow;
    __forelse<T>(list: T[], callback: (item: T, key: string, index: number, loop: LoopContextInterface) => any, emptyCallback?: () => any): any[];
    __each<T>(list: T[], callback: (item: T, key: string, index: number, loop: LoopContextInterface) => any): any[];
    /**
     * @for directive
     */
    __for(loopType?: 'increment' | 'decrement', start?: number, end?: number, execute?: (loop: LoopContext) => any): any;
    /**
     * @while directive
     */
    __while(execute: (loop: LoopContext) => any, maxIterations?: number): any;
    /**
     * __styleBinding — tính inline CSS style string cho @style directive.
     *
     * Compiler emit (pre-process trước AST):
     *   @style(['color' => $textColor, 'font-size' => $fontSize])
     *   →  ${this.__styleBinding(['textColor', 'fontSize'], [['color', textColor], ['font-size', fontSize]])}
     *
     * Hành vi:
     *   - Lọc bỏ entries có value null / undefined / false / '' (không set prop đó)
     *   - Join thành "prop: value; prop: value" string
     *
     * @param _stateKeys - Danh sách state keys (đã encode trong config, không dùng ở đây)
     * @param styles     - Mảng [cssProperty, value] pairs
     *
     * @example
     *   __styleBinding([], [['color', 'red'], ['font-size', null], ['display', 'block']])
     *   // → "color: red; display: block"
     */
    __styleBinding(_stateKeys: string[], styles: [string, any][]): string;
    /**
     * __classBinding — tính CSS class string cho @class binding (legacy template path).
     *
     * Chỉ được gọi bởi OLD template_processor (flat compiler) fallback path.
     * New AST path (RenderGenerator) emit class config trực tiếp vào options.classes[]
     * → Html.initializeClasses() xử lý, KHÔNG dùng __classBinding.
     *
     * Format input (từ class_binding_handler.py):
     *   [{ type: 'static', value: 'foo' },
     *    { type: 'binding', value: 'is-active', states: ['isActive'], checker: () => isActive }]
     *
     * @param configs - Mảng class config objects
     * @returns Space-joined class string
     *
     * @example
     *   __classBinding([
     *     { type: 'static', value: 'btn' },
     *     { type: 'binding', value: 'btn-primary', checker: () => isPrimary }
     *   ])
     *   // isPrimary = true → "btn btn-primary"
     *   // isPrimary = false → "btn"
     */
    __classBinding(configs: Array<{
        type: 'static' | 'binding';
        value: string;
        states?: string[];
        checker?: () => any;
    }>): string;
    setApp(app: ApplicationInterface): void;
    getParentView(): ViewInterface | null;
    getChildrenViews(): ViewInterface[];
    getSuperView(): ViewInterface | null;
    getOriginView(): ViewInterface | null;
    setOriginView(origin: ViewControllerInterface): void;
    setSuperView(superView: ViewControllerInterface): void;
    setIsSuperView(isSuper: boolean): void;
    setParent(parent: ViewControllerInterface | null): void;
    addChild(child: ViewControllerInterface): void;
    removeChild(child: ViewControllerInterface): void;
    /**
     * For nested views: set the chain of super views up to the root, so each view has a reference to its layout parents.
     * Called by ViewManager after creating the view and its super view(s).
     */
    setChainFromOrigin(): void;
    /**
     * When a view is destroyed, it should eject itself from the origin chain to prevent memory leaks.
     */
    ejectOriginChain(): void;
    get App(): ApplicationInterface;
    get isMounted(): boolean;
    get isDestroyed(): boolean;
    /** Whether this view has a super view (layout) */
    get hasSuperView(): boolean;
    private generateViewId;
}
export {};
//# sourceMappingURL=ViewController.d.ts.map