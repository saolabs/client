/**
 * Màn báo phủ lên trang khi không tải được dữ liệu của nó.
 *
 * «Không kết nối được máy chủ» cùng chữ và kiểu với `startWithSite` trong `@saolabs/builder` (src/dist.js), màn báo lúc
 * app đóng gói chưa hỏi được máy chủ lần nào: sửa một bên thì sửa cả bên kia. Không dùng chung mã được vì bên đó chạy
 * trước khi nạp client.
 */
export type LoadErrorKind = 'unreachable' | 'missing' | 'forbidden' | 'refused';
export interface LoadErrorScreen {
    readonly kind: LoadErrorKind;
    /** Chờ tới lượt thử tiếp: người dùng bấm «Thử lại», máy có mạng lại, hoặc màn đã đóng. */
    retry(): Promise<void>;
    close(): void;
}
/**
 * @param signal huỷ thì màn tự đóng (điều hướng khác đã bắt đầu)
 * @param leave nút rời đi: màn che cả thanh điều hướng, và app đóng gói không có nút Back của trình duyệt
 */
export declare function openLoadErrorScreen(kind: LoadErrorKind, signal: AbortSignal, leave?: {
    to: 'back' | 'home';
    go: () => void;
}): LoadErrorScreen;
//# sourceMappingURL=loadErrorScreen.d.ts.map