import type { ViewType } from "../contracts/ViewControllerInterface.js";
import { View } from "./View.js";
/**
 * View dạng mô tả thuần dữ liệu: module KHÔNG import gì từ `@saolabs/client`, KHÔNG kế thừa class nào.
 * Runtime sở hữu `View`/`ViewController` và truyền `App` vào lúc chạy, nên một gói build rời (theme,
 * zip cài từ admin) không thể kéo theo bản runtime thứ hai và không cần import map.
 *
 * `setup` chạy với `this` = View instance (cùng thân constructor mà compiler hiện sinh), nhận
 * `{ App, view, data, systemData }` (`view` = chính `this`, để code compile ra không phải đụng `this`).
 */
export interface ViewDescriptor {
    path: string;
    type?: ViewType;
    /** Cấu hình tĩnh (`__VIEW_CONFIG__`). */
    config?: Record<string, any>;
    setup(this: any, ctx: {
        App: any;
        view: any;
        data: Record<string, any>;
        systemData: Record<string, any>;
    }): void;
}
export declare const isViewDescriptor: (v: any) => v is ViewDescriptor;
/** Dựng factory `(data, systemData) => View` từ mô tả. `getApp` lấy App tại thời điểm tạo view. */
export declare function viewFactoryFromDescriptor(d: ViewDescriptor, getApp: () => any): (data?: Record<string, any>, systemData?: Record<string, any>) => View;
//# sourceMappingURL=ViewDescriptor.d.ts.map