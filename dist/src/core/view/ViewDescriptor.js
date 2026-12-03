import { View } from "./View.js";
import { ViewController } from "./ViewController.js";
export const isViewDescriptor = (v) => !!v && typeof v === 'object' && typeof v.path === 'string' && typeof v.setup === 'function';
/** Dựng factory `(data, systemData) => View` từ mô tả. `getApp` lấy App tại thời điểm tạo view. */
export function viewFactoryFromDescriptor(d, getApp) {
    const type = d.type ?? 'view';
    class DescribedController extends ViewController {
        constructor(view) {
            super(view, d.path, type);
            if (d.config)
                this.setStaticConfig(d.config);
        }
    }
    class DescribedView extends View {
        constructor(data = {}, systemData = {}) {
            super(d.path, type, DescribedController);
            d.setup.call(this, { App: getApp(), view: this, data, systemData });
        }
    }
    return (data = {}, systemData = {}) => new DescribedView(data, systemData);
}
//# sourceMappingURL=ViewDescriptor.js.map