/**
 * Màn báo phủ lên trang khi không tải được dữ liệu của nó.
 *
 * «Không kết nối được máy chủ» cùng chữ và kiểu với `startWithSite` trong `@saolabs/builder` (src/dist.js), màn báo lúc
 * app đóng gói chưa hỏi được máy chủ lần nào: sửa một bên thì sửa cả bên kia. Không dùng chung mã được vì bên đó chạy
 * trước khi nạp client.
 */
export type LoadErrorKind = 'unreachable' | 'missing' | 'forbidden' | 'refused';

const TEXTS: Record<'vi' | 'en', Record<LoadErrorKind, [title: string, hint: string]> & { retry: string; busy: string; back: string; home: string }> = {
    vi: {
        unreachable: ['Không kết nối được máy chủ', 'Hãy kiểm tra kết nối mạng rồi thử lại.'],
        missing: ['Không tìm thấy trang', 'Trang này không còn nữa hoặc địa chỉ chưa đúng.'],
        forbidden: ['Bạn không xem được trang này', 'Hãy đăng nhập bằng tài khoản có quyền rồi thử lại.'],
        refused: ['Không mở được trang này', 'Hãy đợi một lát rồi thử lại.'],
        retry: 'Thử lại', busy: 'Đang thử lại…', back: 'Quay lại', home: 'Về trang chủ',
    },
    en: {
        unreachable: ['Cannot reach the server', 'Check your internet connection, then try again.'],
        missing: ['Page not found', 'This page is gone, or the address is wrong.'],
        forbidden: ['You cannot view this page', 'Sign in with an account that has access, then try again.'],
        refused: ['Cannot open this page', 'Wait a moment, then try again.'],
        retry: 'Try again', busy: 'Trying again…', back: 'Go back', home: 'Go to the home page',
    },
};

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
export function openLoadErrorScreen(kind: LoadErrorKind, signal: AbortSignal, leave?: { to: 'back' | 'home'; go: () => void }): LoadErrorScreen {
    const lang = /^v[in]\b/i.test(document.documentElement.lang) ? 'vi' : 'en';
    const text = TEXTS[lang];
    const [title, hint] = text[kind];
    const add = (parent: HTMLElement, tag: string, css: string, content: string) => {
        const element = parent.appendChild(document.createElement(tag));
        element.style.cssText = css; // qua CSSOM: Content-Security-Policy chặt vẫn cho phép
        element.textContent = content;
        return element;
    };
    const panel = add(document.body, 'div', 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;font:16px/1.5 system-ui,sans-serif;color-scheme:light dark;background:Canvas;color:CanvasText;outline:0', '');
    panel.setAttribute('role', 'alert');
    panel.lang = lang;
    add(panel, 'strong', 'font-size:20px;font-weight:600', title);
    add(panel, 'span', 'opacity:.75', hint);
    const addButton = (css: string, label: string, click: () => void) => {
        const button = add(panel, 'button', `min-height:44px;padding:0 24px;border:0;border-radius:8px;font:inherit;font-weight:600;cursor:pointer;${css}`, label) as HTMLButtonElement;
        button.type = 'button';
        button.addEventListener('click', click);
        return button;
    };

    let resume: (() => void) | null = null; // null: đang thử, bấm thêm không có tác dụng
    const again = () => {
        if (!resume) return;
        button.textContent = text.busy;
        resume();
        resume = null;
    };
    const button = addButton('margin-top:8px;background:CanvasText;color:Canvas', text.retry, again);
    if (leave) addButton('background:none;color:inherit', text[leave.to], leave.go);
    const close = () => {
        window.removeEventListener('online', again);
        signal.removeEventListener('abort', close);
        panel.remove();
        again();
    };
    window.addEventListener('online', again);
    signal.addEventListener('abort', close);
    // Trang phía sau không còn dùng được: đưa tiêu điểm bàn phím vào đây.
    panel.tabIndex = -1;
    panel.focus();

    return {
        kind,
        retry: () => new Promise<void>(resolve => {
            if (!panel.isConnected) return resolve();
            button.textContent = text.retry;
            resume = resolve;
        }),
        close,
    };
}
