/**
 * Không tải được dữ liệu trang (`@await`), vì không tới được máy chủ hoặc bị máy chủ từ chối: trước đây chỉ ghi log, nên trang mà prerender không có block nào
 * (chỉ `meta:*`, như trang chat của lamson-rust) hiện ra trắng trơn và không tự hồi phục.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewManager } from '../../src/core/view/ViewManager';
import { View } from '../../src/core/view/View';
import { Router } from '../../src/core/routers/Router';
import { app } from '../../src/core/helpers/app';
import MarkerRegistry from '../../src/core/services/MarkerRegistry';

if (!app.has('Registry')) app.instance('Registry', MarkerRegistry);

const layout = () => {
    const view = new View('layouts.app', 'layout');
    view.__ctrl__.setup({
        superView: null, data: {},
        render(this: any) {
            return this.wrapper((parent: any) => [
                this.html('l-main', 'main', parent, {}, (p: any) => [this.blockOutlet('ob', 'content', p)]),
            ]);
        },
    } as any);
    return view;
};

/** `prerender: true` → skeleton rỗng rồi thay (nhánh có prerender); `false` → đợi dữ liệu rồi mới dựng. */
const page = (name: string, config: { await?: boolean; prerender?: boolean; onError?: any; fetch?: any } = {}) => () => {
    const view = new View(name, 'view');
    view.__ctrl__.setup({
        superView: 'layouts.app', data: {},
        hasAwaitData: config.await ?? false,
        hasPrerender: config.prerender ?? false,
        onError: config.onError,
        fetch: 'fetch' in config ? config.fetch : { url: '/' + name },
        prerender(this: any) { return this.extendView('layouts.app'); },
        render(this: any) {
            this.block('b', 'content', (parent: any) => [this.html('real', 'div', parent, {}, () => [this.text(`CONTENT ${name}`)])]);
            return this.extendView('layouts.app');
        },
    } as any);
    return view;
};

const route = (url: string) => ({ $urlPath: url } as any);
const settle = () => new Promise<void>(resolve => setTimeout(resolve, 20));
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
/** Trả lời sau một nhịp như mạng thật: tới lúc đó trang đã gắn xong. */
const answered = (statusCode: number, data: any = {}) => () => new Promise((_, reject) => setTimeout(() =>
    reject(Object.assign(new Error(`HTTP ${statusCode}`), { response: { statusCode, data } })), 5));
const online = () => Promise.resolve({ data: { ready: true } });
const screen = () => document.querySelector<HTMLElement>('[role=alert]');
const button = (label: string) => [...document.querySelectorAll('button')].find(b => b.textContent === label)!;

let vm: ViewManager;
let container: HTMLElement;
let get: ReturnType<typeof vi.fn>;
let previousHttp: any;

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    document.documentElement.lang = 'vi';
    previousHttp = (app() as any).get('Http');
    get = vi.fn(offline);
    (app() as any).set('Http', { get });
    container = document.body.appendChild(document.createElement('div'));
    vm = new ViewManager(app() as any);
    vm.setApp(app() as any);
    (app() as any).set('View', vm);
    vm.init({ container, registry: {
        'layouts.app': layout,
        home: page('home'),
        chat: page('chat', { await: true, prerender: true }),
        plain: page('plain', { await: true }),
        'errors.not-found': page('errors.not-found'),
        'errors.awaiting': page('errors.awaiting', { await: true, prerender: true }),
    } });
});
afterEach(() => {
    vm.destroy();
    (app() as any).set('Http', previousHttp);
    document.body.innerHTML = '';
    document.documentElement.lang = '';
    vi.restoreAllMocks();
});

describe.each(['chat', 'plain'])('không tới được máy chủ — trang %s', (name) => {
    it('hiện màn báo; thử lại chưa được thì vẫn ở đó, được thì vào trang', async () => {
        const mounted = vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(screen()?.textContent).toContain('Không kết nối được máy chủ');

        button('Thử lại').click();
        button('Đang thử lại…').click(); // bấm dồn không gửi thêm request
        await settle();
        expect(get).toHaveBeenCalledTimes(2);
        expect(button('Thử lại')).toBeTruthy();

        get.mockImplementation(online);
        button('Thử lại').click();
        await settle();
        await mounted;
        expect(screen()).toBeNull();
        expect(container.textContent).toContain(`CONTENT ${name}`);
        expect(vm.isSettled).toBe(true);
    });

    it('tự thử lại khi máy có mạng, và thôi nghe sau khi đã vào trang', async () => {
        void vm.mountView(name, {}, route('/' + name));
        await settle();
        get.mockImplementation(online);
        window.dispatchEvent(new Event('online'));
        await settle();
        expect(screen()).toBeNull();
        expect(container.textContent).toContain(`CONTENT ${name}`);

        window.dispatchEvent(new Event('online'));
        await settle();
        expect(get).toHaveBeenCalledTimes(2);
    });

    it('sang trang khác thì màn báo đóng; quay lại thì tải lại chứ không lấy trang trống trong PageCache', async () => {
        const left = vm.mountView(name, {}, route('/' + name));
        await settle();
        await vm.mountView('home', {}, route('/home'));
        await left;
        expect(screen()).toBeNull();
        expect(container.textContent).toBe('CONTENT home');

        get.mockImplementation(online);
        await vm.mountView(name, {}, route('/' + name), 'pop');
        await settle();
        expect(container.textContent).toBe(`CONTENT ${name}`);
    });

    it.each([
        ['5xx', answered(502), 'Không kết nối được máy chủ'],
        ['quá giờ', () => Promise.reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError', timedOut: true })), 'Không kết nối được máy chủ'],
        ['404', answered(404), 'Không tìm thấy trang'],
        ['403', answered(403), 'Bạn không xem được trang này'],
        ['429', answered(429), 'Không mở được trang này'],
        ['404 kèm view mà app không có', answered(404, { data: {}, view: 'errors.khong-co' }), 'Không tìm thấy trang'],
        ['request bị chủ động huỷ', () => Promise.reject(Object.assign(new Error('Request cancelled'), { name: 'AbortError', timedOut: false })), undefined],
    ])('%s → màn báo: %3$s', async (_label, answer, shown) => {
        get.mockImplementation(answer);
        void vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(screen()?.querySelector('strong')?.textContent).toBe(shown);
    });

    it('view có onError nhận lỗi thì không hiện gì thêm', async () => {
        const onError = vi.fn(() => []);
        vm.registerView(name, page(name, { await: true, prerender: name === 'chat', onError }));
        await vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(onError).toHaveBeenCalledTimes(1);
        expect(screen()).toBeNull();
    });

    it('đã có token mà lúc mở app chưa hỏi được là của ai: hỏi lại trước khi dựng trang', async () => {
        const auth = { check: () => false, restore: vi.fn(async () => { expect(container.textContent).toBe(''); return true; }) };
        const previous = app.has('Auth') ? (app() as any).get('Auth') : null;
        (app() as any).set('Auth', auth);
        try {
            void vm.mountView(name, {}, route('/' + name));
            await settle();
            expect(auth.restore).not.toHaveBeenCalled();
            get.mockImplementation(online);
            button('Thử lại').click();
            await settle();
            expect(auth.restore).toHaveBeenCalledTimes(1);
            expect(container.textContent).toContain(`CONTENT ${name}`);
        } finally {
            (app() as any).set('Auth', previous);
        }
    });
});

describe.each(['chat', 'plain'])('máy chủ từ chối (4xx) — trang %s', (name) => {
    it('kèm view lỗi của app: dựng view đó thay cho trang, đi rồi về thì hỏi lại', async () => {
        await vm.mountView('home', {}, route('/home'));
        get.mockImplementation(answered(404, { data: { gone: 1 }, view: 'errors.not-found' }));
        await vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(screen()).toBeNull();
        expect(container.textContent).toBe('CONTENT errors.not-found');
        expect(vm.getCurrentView()?.__ctrl__.urlPath).toBe('/' + name);
        expect(vm.isSettled).toBe(true);

        await vm.mountView('home', {}, route('/home'), 'pop');
        expect(container.textContent).toBe('CONTENT home');
        get.mockImplementation(online);
        await vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(container.textContent).toBe(`CONTENT ${name}`);
    });

    it('view lỗi cũng @await: máy chủ trả chính nó, không lặp vô hạn', async () => {
        get.mockImplementation(answered(404, { data: {}, view: 'errors.awaiting' }));
        await vm.mountView(name, {}, route('/' + name));
        await settle();
        await settle();
        expect(container.textContent).toBe('CONTENT errors.awaiting');
        expect(get).toHaveBeenCalledTimes(2);
    });

    it('kèm dữ liệu cho chính trang này: dựng trang với dữ liệu đó', async () => {
        get.mockImplementation(answered(404, { data: { empty: true }, view: name }));
        await vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(screen()).toBeNull();
        expect(container.textContent).toBe(`CONTENT ${name}`);
    });

    it('mất mạng rồi có mạng lại mà trang không còn: màn báo đổi sang đúng lỗi', async () => {
        void vm.mountView(name, {}, route('/' + name));
        await settle();
        get.mockImplementation(answered(410));
        button('Thử lại').click();
        await settle();
        expect(document.querySelectorAll('[role=alert]')).toHaveLength(1);
        expect(screen()!.textContent).toContain('Không tìm thấy trang');
    });

    it('trang mở đầu không có gì phía sau: có đường về trang chủ', async () => {
        vi.spyOn(window.history, 'length', 'get').mockReturnValue(1);
        const previous = (app() as any).get('Router');
        const navigate = vi.fn();
        (app() as any).set('Router', { match: () => ({}), navigate });
        try {
            get.mockImplementation(answered(403));
            void vm.mountView(name, {}, route('/' + name));
            await settle();
            button('Về trang chủ').click();
            expect(navigate).toHaveBeenCalledWith('/');
        } finally {
            (app() as any).set('Router', previous);
        }
    });
});

describe('bản đóng gói mở thẳng địa chỉ ngoài bảng route', () => {
    let router: Router;
    let previous: any;
    const open = async (dataEndpoint?: string) => {
        vm.init({ container, dataEndpoint });
        window.history.pushState({}, '', '/studio/xyz');
        router.start();
        await settle();
    };
    beforeEach(() => {
        previous = (app() as any).get('Router');
        router = new Router(app() as any);
        router.setViewManager(vm);
        router.configure({ mode: 'history', routes: [{ path: '/', component: 'home' }] });
        (app() as any).set('Router', router);
    });
    afterEach(() => {
        router.stop();
        (app() as any).set('Router', previous);
        window.history.pushState({}, '', '/');
    });

    it('hỏi máy chủ rồi dựng trang 404 của app; đi tiếp được', async () => {
        get.mockImplementation(answered(404, { data: {}, view: 'errors.not-found' }));
        await open('https://api.test');
        expect(get.mock.calls.map(call => call[0])).toEqual(['https://api.test/studio/xyz']);
        expect(screen()).toBeNull();
        expect(container.textContent).toBe('CONTENT errors.not-found');
        expect(router.getCurrentRoute()!.$urlPath).toBe('/studio/xyz');

        router.navigate('/');
        await settle();
        expect(container.textContent).toBe('CONTENT home');
    });

    it('máy chủ có trang đó mà app cũ chưa có route: dựng nếu app có view', async () => {
        get.mockResolvedValue({ statusCode: 200, data: { data: {}, view: 'home' } });
        await open('https://api.test');
        expect(container.textContent).toBe('CONTENT home');
    });

    it.each([
        ['404 trơn', answered(404), 'Không tìm thấy trang'],
        ['200 với view app không có', () => Promise.resolve({ statusCode: 200, data: { data: {}, view: 'moi' } }), 'Không tìm thấy trang'],
        ['mất mạng', offline, 'Không kết nối được máy chủ'],
    ])('%s → màn báo, có đường về trang chủ khi trang không có', async (_label, answer, title) => {
        get.mockImplementation(answer);
        await open('https://api.test');
        expect(screen()?.querySelector('strong')?.textContent).toBe(title);
        expect(!!button('Về trang chủ')).toBe(title === 'Không tìm thấy trang');
    });

    it('trang web thường (không dataEndpoint): để yên nội dung có sẵn, không hỏi gì', async () => {
        container.innerHTML = '<p>nội dung tĩnh</p>';
        await open();
        expect(get).not.toHaveBeenCalled();
        expect(screen()).toBeNull();
        expect(container.textContent).toBe('nội dung tĩnh');
    });
});

it.each(['chat', 'plain'])('bản build không có máy chủ (không apiUrl): giữ như cũ, không hiện màn báo — trang %s', async (name) => {
    const previous = (app() as any).get('Router');
    (app() as any).set('Router', { getFullUrl: () => 'file:///dist/index.html' });
    try {
        vm.registerView(name, page(name, { await: true, prerender: name === 'chat', fetch: undefined }));
        await vm.mountView(name, {}, route('/' + name));
        await settle();
        expect(screen()).toBeNull();
        expect(container.textContent).toBe(name === 'plain' ? 'CONTENT plain' : '');
    } finally {
        (app() as any).set('Router', previous);
    }
});

it('«Quay lại» khi trang mới còn đang đợi dữ liệu: bỏ lượt đó, trang cũ còn nguyên', async () => {
    await vm.mountView('home', {}, route('/home'));
    const pending = vm.mountView('plain', {}, route('/plain'));
    await settle();
    button('Quay lại').click();
    expect(await pending).toBeNull();
    expect(screen()).toBeNull();
    expect(container.textContent).toBe('CONTENT home');
    expect(vm.getCurrentView()?.__ctrl__.path).toBe('home');
});

it('«Quay lại» khi trang mới đã vào lịch sử (Router ghi URL sau khi skeleton hiện): là Back của trình duyệt', async () => {
    const length = vi.spyOn(window.history, 'length', 'get').mockReturnValue(1);
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    get.mockImplementation(() => new Promise((_, reject) => setTimeout(() => reject(new TypeError('Failed to fetch')), 5)));
    await vm.mountView('chat', {}, route('/chat'));
    length.mockReturnValue(2);
    await settle();
    button('Quay lại').click();
    expect(back).toHaveBeenCalledTimes(1);
});

it('trang mở đầu không có gì phía sau thì không có «Quay lại»; chữ theo ngôn ngữ trang', async () => {
    document.documentElement.lang = 'en';
    void vm.mountView('plain', {}, route('/plain'));
    await settle();
    expect([...screen()!.querySelectorAll('button')].map(b => b.textContent)).toEqual(['Try again']);
    expect(screen()!.textContent).toContain('Cannot reach the server');
});
