import { ViewManager } from "../../view/index.js";
import type { AuthService } from "../../services/AuthService.js";
import { PROVIDER_NAMES } from "./provider-order.js";
import { ServiceProvider } from "./ServiceProvider.js";

export class ViewServiceProvider extends ServiceProvider {
    readonly name = PROVIDER_NAMES.VIEW;
    readonly dependsOn = [PROVIDER_NAMES.CORE];
    static config: Record<string, any> = {};

    register(): void {
        const view = new ViewManager(this.app);
        this.app.set<ViewManager>("View", view, true);
        // Trang đã dựng/được cache thuộc về người dùng lúc dựng: danh tính đổi thì không được khôi phục cho người khác.
        if (this.app.has('Auth')) {
            const auth = this.app.get<AuthService>('Auth');
            auth.on('login', () => view.invalidateAuth());
            auth.on('logout', () => view.invalidateAuth());
        }
    }

    boot(): void {
        this.app.get<ViewManager>("View").init(ViewServiceProvider.config);
    }
}
