import { MarkerRegistry } from "../../services/index.js";
import { EventService } from "../../services/EventService.js";
import { HttpService } from "../../services/HttpService.js";
import { AuthTabSync } from '../../services/AuthTabSync.js';
import { AuthService } from "../../services/AuthService.js";
import { StoreService } from "../../services/StoreService.js";
import { StorageService } from "../../services/StorageService.js";
import logger from "../../services/LoggerService.js";
import HeadService from "../../services/HeadService.js";
import { NativeService } from "../../services/NativeService.js";
import { Devtools } from "../../devtools/index.js";
import { PROVIDER_NAMES } from "./provider-order.js";
import { ServiceProvider } from "./ServiceProvider.js";
export class CoreServiceProvider extends ServiceProvider {
    constructor() {
        super(...arguments);
        this.name = PROVIDER_NAMES.CORE;
    }
    register() {
        const auth = this.app.has('Auth') ? this.app.get('Auth') : new AuthService();
        const snapshot = this.app.shared('auth');
        if (snapshot !== undefined)
            auth.initialize(snapshot);
        const authClient = this.app.shared('authClient');
        const bearer = this.app.shared('authBearer');
        if (bearer !== undefined)
            void auth.useBearer(bearer).restore().catch(() => { });
        else if (authClient !== undefined)
            auth.client.configure(authClient);
        this.app.set('Auth', auth, true);
        // Cookie sessions: notice a logout/login in another tab, an expired session or a restored back-forward page.
        if (bearer === undefined && authClient !== undefined && this.app.shared('authSync') !== false)
            new AuthTabSync(auth).start();
        this.app.set("Store", StoreService.instance(), true);
        this.app.set("Storage", StorageService.instance(), true);
        this.app.set("Event", EventService.instance(), true);
        this.app.set("Http", HttpService.instance(), true);
        this.app.set("Registry", MarkerRegistry, true);
        this.app.set("Head", HeadService, true);
        this.app.set("Devtools", Devtools, true);
        // không khoá: dự án có thể đăng ký Logger riêng qua config.services
        if (!this.app.has("Logger"))
            this.app.set("Logger", logger);
        // không khoá: Tauri/Electron có thể thay bằng bản gọi thẳng hệ điều hành
        if (!this.app.has("Native"))
            this.app.set("Native", new NativeService());
    }
}
//# sourceMappingURL=CoreServiceProvider.js.map