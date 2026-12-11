import { ViewManager } from "../../view/index.js";
import { PROVIDER_NAMES } from "./provider-order.js";
import { ServiceProvider } from "./ServiceProvider.js";
export class ViewServiceProvider extends ServiceProvider {
    constructor() {
        super(...arguments);
        this.name = PROVIDER_NAMES.VIEW;
        this.dependsOn = [PROVIDER_NAMES.CORE];
    }
    register() {
        const view = new ViewManager(this.app);
        this.app.set("View", view, true);
        // Trang đã dựng/được cache thuộc về người dùng lúc dựng: danh tính đổi thì không được khôi phục cho người khác.
        if (this.app.has('Auth')) {
            const auth = this.app.get('Auth');
            auth.on('login', () => view.invalidateAuth());
            auth.on('logout', () => view.invalidateAuth());
        }
    }
    boot() {
        this.app.get("View").init(ViewServiceProvider.config);
    }
}
ViewServiceProvider.config = {};
//# sourceMappingURL=ViewServiceProvider.js.map