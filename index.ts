/**
 * OneJS V2 - Main Export
 * TypeScript Core with Optimizations
 */

// App
export { Application } from './src/core/app/Application.js';
export { app } from './src/core/helpers/app.js';
export { auth } from './src/core/helpers/auth.js';
export { href, go, text, trans } from './src/core/helpers/shortcuts.js';
export { default as App } from './src/core/bootstrap/app.js';

// Bundle nạp rời (theme / gói mở rộng)
export { defineBundle, loadBundles, mergeBundles, bootBundles, applyBundleCss } from './src/core/bootstrap/bundle.js';
export type { SaolaBundle, MergedBundles, ViewFactory, ServiceFactory, MergeOptions } from './src/core/contracts/BundleInterface.js';

// Service Provider — lớp base + hằng tên, để app và theme viết provider của mình.
// KHÔNG export thì cả tính năng "người dùng thêm provider" chỉ dùng được nội bộ.
export { ServiceProvider } from './src/core/bootstrap/providers/ServiceProvider.js';
export { PROVIDER_NAMES, resolveProviderOrder } from './src/core/bootstrap/providers/provider-order.js';
export type { NamedServiceProvider, ProviderName } from './src/core/bootstrap/providers/provider-order.js';
export type { ServiceProviderInterface } from './src/core/contracts/ServiceProviderInterface.js';

// Services
export { EventService } from './src/core/services/EventService.js';
export { HttpService } from './src/core/services/HttpService.js';
export { StoreService } from './src/core/services/StoreService.js';
export { StorageService } from './src/core/services/StorageService.js';
export { LoggerService } from './src/core/services/LoggerService.js';
export { HelperService, CollectionProxy } from './src/core/services/HelperService.js';
export { AuthService } from './src/core/services/AuthService.js';
export { AuthClient } from './src/core/services/AuthClient.js';
export { NativeService, type NativeResult } from './src/core/services/NativeService.js';
export { BearerAuthClient, MemoryTokenStorage } from './src/core/services/BearerAuthClient.js';
export type { BearerAuthConfig, TokenStorage } from './src/core/services/BearerAuthClient.js';
export { KeychainTokenStorage } from './src/core/services/KeychainTokenStorage.js';
export { ElectronSafeStorage, type SecureStorageBridge } from './src/core/services/ElectronSafeStorage.js';
export type { AuthClientConfig, AuthClientOptions, AuthProviderInfo } from './src/core/services/AuthClient.js';
export { trackDependency } from './src/core/services/ReactiveDependency.js';
export type { ReactiveDependency } from './src/core/services/ReactiveDependency.js';
export type { AuthUser, AuthSnapshot, AuthEvent, AuthChange } from './src/core/services/AuthService.js';
export { BlockManagerService, BlockManager } from './src/core/services/BlockManager.js';
export { MarkerRegistry, MarkerRegistryService } from './src/core/services/MarkerRegistry.js';
export { PageCache, PageCacheService, detachWrapperDOM } from './src/core/services/PageCache.js';
export type { PageCacheEntry, PageCacheSetOptions } from './src/core/services/PageCache.js';
export { SectionManager, SectionManagerService } from './src/core/services/SectionManager.js';
export { HeadService } from './src/core/services/HeadService.js';

// DevTools — tắt mặc định, xem docs/DEVTOOLS.md
export { Devtools, devtools, inspector } from './src/core/devtools/index.js';
export type { DevtoolsEvent, DevtoolsEventType, DevtoolsViewNode } from './src/core/devtools/index.js';

// View System
export { View, ViewController, ViewManager, ViewState, StateManager, LoopContext } from './src/core/view/index.js';
export type { ViewUserConfig } from './src/core/view/View.js';
export { isViewDescriptor, viewFactoryFromDescriptor } from './src/core/view/ViewDescriptor.js';
export type { ViewDescriptor } from './src/core/view/ViewDescriptor.js';
export { ResourceScope } from './src/core/view/ResourceScope.js';
export type { WatchCallback, WatchContext, WatchOptions, Cleanup } from './src/core/view/ResourceScope.js';

// Router
export { Router, ActiveRoute, HrefError, useRoute, useParams, useQuery } from './src/core/routers/Router.js';
export {authMiddleware, guestMiddleware} from './src/core/routers/ClientMiddleware.js';
export type {ClientMiddlewareContext, ClientMiddlewareResult, ClientMiddleware, ClientMiddlewareHandler,
    ClientMiddlewareRef, ClientMiddlewareConfig, AuthMiddlewareOptions} from './src/core/routers/ClientMiddleware.js';

// Elements
export { Reactive } from './src/core/elements/Reactive.js';
export { Block } from './src/core/elements/Block.js';
export { BlockOutlet } from './src/core/elements/BlockOutlet.js';
export { Html } from './src/core/elements/Html.js';
export { Fragment } from './src/core/elements/Fragment.js';
export { Component } from './src/core/elements/Component.js';
export { TextElement } from './src/core/elements/TextElement.js';
export { Output } from './src/core/elements/Output.js';
export { Wrapper } from './src/core/elements/Wrapper.js';
export { ElementManager } from './src/core/elements/ElementManager.js';


// DOM
export { Dom, DomService } from './src/core/services/DomService.js';

// Helpers
export { ApiClient } from './src/core/helpers/ApiClient.js';

// Contracts (type-only exports)
export type { ApplicationInterface } from './src/core/contracts/ApplicationInterface.js';
export type { HelperInterface, CollectionProxyInterface } from './src/core/contracts/HelperInterface.js';
export type { EventServiceInterface } from './src/core/contracts/EventServiceInterface.js';
export type { HttpServiceInterface, HttpRequestConfig, HttpResponse, HttpInterceptor } from './src/core/contracts/HttpServiceInterface.js';
export type { StoreServiceInterface } from './src/core/contracts/StoreServiceInterface.js';
export type { StorageServiceInterface } from './src/core/contracts/StorageServiceInterface.js';
export type { LoggerServiceInterface, LoggerConfig, LogLevel } from './src/core/contracts/LoggerServiceInterface.js';
export type { ViewInterface } from './src/core/contracts/ViewInterface.js';
export type { ViewControllerInterface } from './src/core/contracts/ViewControllerInterface.js';
// Compiler emit `function(this: ViewConfigThis)` trong view .ts — kiểu này phải
// công khai, nếu không view đã compile không typecheck được ở app người dùng.
export type { ViewConfigThis, ViewRuntimeConfig } from './src/core/contracts/ViewControllerInterface.js';
export type { ViewManagerInterface } from './src/core/contracts/ViewManagerInterface.js';
export type { ReactiveInterface } from './src/core/contracts/ReactiveInterface.js';
export type { RouterInterface } from './src/core/contracts/RouterInterface.js';
export type { RouteDefinition, Route, RouteMatch, RouterConfig, HrefOptions } from './src/core/routers/Router.js';
export type { MarkerTagName } from './src/core/contracts/MarkerInterface.js';
export type { APIEndpoints } from './src/core/helpers/ApiClient.js';
