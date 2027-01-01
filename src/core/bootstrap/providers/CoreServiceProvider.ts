import { MarkerRegistryInterface } from "../../contracts/MarkerInterface.js";
import { app } from "../../helpers/app.js";
import { MarkerRegistry, MarkerRegistryService } from "../../services/index.js";
import { EventService } from "../../services/EventService.js";
import { HttpService } from "../../services/HttpService.js";
import { AuthClient } from '../../services/AuthClient.js';
import { AuthTabSync } from '../../services/AuthTabSync.js';
import { AuthService } from "../../services/AuthService.js";
import { StoreService } from "../../services/StoreService.js";
import { StorageService } from "../../services/StorageService.js";
import logger, { LoggerService } from "../../services/LoggerService.js";
import HeadService from "../../services/HeadService.js";
import { NativeService } from "../../services/NativeService.js";
import { Devtools } from "../../devtools/index.js";
import type { HeadServiceInterface } from "../../contracts/HeadServiceInterface.js";
import { PROVIDER_NAMES } from "./provider-order.js";
import { ServiceProvider } from "./ServiceProvider.js";

export class CoreServiceProvider extends ServiceProvider {
    readonly name = PROVIDER_NAMES.CORE;

    register(): void {
        const auth = this.app.has('Auth') ? this.app.get<AuthService>('Auth') : new AuthService();
        const snapshot = this.app.shared('auth');
        if (snapshot !== undefined) auth.initialize(snapshot);
        const authClient = this.app.shared('authClient');
        const bearer = this.app.shared('authBearer');
        if (bearer !== undefined) void auth.useBearer(bearer).restore().catch(() => {});
        else if (authClient !== undefined) (auth.client as AuthClient).configure(authClient);
        this.app.set<AuthService>('Auth', auth, true);
        // Cookie sessions: notice a logout/login in another tab, an expired session or a restored back-forward page.
        if (bearer === undefined && authClient !== undefined && this.app.shared('authSync') !== false) new AuthTabSync(auth).start();
        this.app.set<StoreService>("Store", StoreService.instance(), true);
        this.app.set<StorageService>("Storage", StorageService.instance(), true);
        this.app.set<EventService>("Event", EventService.instance(), true);
        this.app.set<HttpService>("Http", HttpService.instance(), true);
        this.app.set<MarkerRegistryInterface>("Registry", MarkerRegistry, true);
        this.app.set<HeadServiceInterface>("Head", HeadService, true);
        this.app.set("Devtools", Devtools, true);
        // không khoá: dự án có thể đăng ký Logger riêng qua config.services
        if (!this.app.has("Logger")) this.app.set<LoggerService>("Logger", logger);
        // không khoá: Tauri/Electron có thể thay bằng bản gọi thẳng hệ điều hành
        if (!this.app.has("Native")) this.app.set<NativeService>("Native", new NativeService());
    }
}
