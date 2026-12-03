/**
 * Bundle nạp rời — hợp đồng + loader.
 *
 * Bài toán: một gói build ĐỘC LẬP (theme) phải cắm được view / service /
 * helper / provider vào app đang chạy, mà không chia sẻ module graph với app.
 * Cầu nối là import map: `@saolabs/client` của gói đó resolve về đúng file
 * entry của app, nên hai bên dùng CHUNG một instance runtime. Xem
 * docs/EXTENSION_ARCHITECTURE.md §7.
 */
import type { ApplicationInterface } from "../contracts/ApplicationInterface.js";
import type { MergeOptions, MergedBundles, SaolaBundle } from "../contracts/BundleInterface.js";
/**
 * Khai báo một bundle. Chỉ là identity + kiểu — nó tồn tại để tên khoá là HỢP
 * ĐỒNG chứ không phải quy ước truyền miệng, và để IDE gợi ý được.
 *
 * @example
 * export default defineBundle({
 *     name: 'theme:aurora',
 *     views: { 'themes.aurora.modules.ping.index': factory },
 * });
 */
export declare function defineBundle(bundle: SaolaBundle): SaolaBundle;
/**
 * Gộp nhiều manifest theo ĐÚNG THỨ TỰ mảng — không theo thứ tự resolve của
 * mạng. Bundle sau ĐÈ bundle trước ở `views`/`services`/`helpers`; `providers`
 * thì CỘNG THÊM chứ không thay, để một bundle không gỡ được provider của app.
 *
 * `opts.strict` bật hàng rào của hợp đồng gói context: bundle trùng khoá không
 * có `overrides` hợp lệ, hoặc theme khai khoá ngoài phạm vi, bị BỎ NGUYÊN CẢ
 * BUNDLE và ghi vào `failed` (không làm sập boot). Provider trùng `name` bị bỏ.
 */
export declare function mergeBundles(bundles: Array<SaolaBundle | null | undefined>, opts?: MergeOptions): MergedBundles;
/**
 * Nạp danh sách URL bundle rồi gộp lại.
 *
 * Tải SONG SONG nhưng gộp theo thứ tự mảng — thứ tự URL là thứ tự ưu tiên do
 * server quyết định (`APP_CONFIGS.bundles`), không phải do mạng.
 *
 * Một URL hỏng KHÔNG làm sập boot: ghi vào `failed` rồi đi tiếp. Theme lỗi thì
 * site chạy bằng view gốc, còn hơn trắng trang.
 */
export declare function loadBundles(urls: string[] | null | undefined, opts?: MergeOptions): Promise<MergedBundles>;
/** Register middleware before any boot hook can navigate; then run the bundle hooks. */
export declare function bootBundles(merged: MergedBundles, app: ApplicationInterface): void;
/**
 * Gắn css của bundle vào `<head>` theo thứ tự mảng, sau mọi stylesheet đang có (theme đè app).
 * Link đã có sẵn (SSR phát trong HTML) thì dùng lại, không tải đôi. Resolve khi mọi link tải xong
 * hoặc lỗi hoặc quá `timeoutMs` — css hỏng/chậm không được chặn boot.
 */
export declare function applyBundleCss(urls: string[] | null | undefined, timeoutMs?: number): Promise<void>;
//# sourceMappingURL=bundle.d.ts.map