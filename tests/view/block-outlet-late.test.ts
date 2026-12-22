/**
 * Regression — layout có `@useBlock('sidebar')` nằm trong `#if="drawer"`.
 * Khi điều hướng SPA từ trang `drawer: false` sang trang `drawer: true` (dùng lại layout):
 *   1. `updateData({ drawer: true })` chỉ hẹn re-render `#if` vào RAF.
 *   2. `ViewManager.activateCreatedChain` gọi `mountViewBlocks(page)` đồng bộ — lúc đó
 *      outlet `sidebar` chưa có trong DOM nên bị bỏ qua.
 *   3. Sang frame sau `#if` dựng `BlockOutlet` mới nhưng rỗng → sidebar mất nội dung.
 * Và khi đi `B → A → B`, `BlockOutlet.destroy()` không gỡ entry cũ khỏi `BlockManager.blockOutlets`
 * nên outlet mới trùng id không bao giờ được đăng ký.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { View } from '../../src/core/view/View';
import { ViewManager } from '../../src/core/view/ViewManager';
import { app } from '../../src/core/helpers/app';
import { HelperService } from '../../src/core/services/HelperService';
import MarkerRegistry from '../../src/core/services/MarkerRegistry';
import BlockManager from '../../src/core/services/BlockManager';
import { StoreService } from '../../src/core/services/StoreService';

window.scrollTo = () => {};
if (!app.has('Registry')) app.instance('Registry', MarkerRegistry);
if (!app.has('Helper')) app.instance('Helper', new HelperService(app() as any));

function flushFrame(): Promise<void> {
    return new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
}

function layoutWithConditionalSidebar() {
    return (__data__: any = {}) => {
        const view = new View('probe.site', 'layout');
        const ctrl: any = view.__ctrl__;
        const states = ctrl.states.__;
        let drawer = Boolean(__data__.drawer);
        states.register('drawer', drawer);
        const updateDrawer = (next: any) => {
            drawer = Boolean(next);
            states.updateStateByKey('drawer', drawer);
        };

        ctrl.setup({
            superView: null,
            data: {},
            commitConstructorData() {
                states.lockUpdateRealState();
            },
            updateVariableData(this: any, data: any) {
                for (const key in data) {
                    if (Object.prototype.hasOwnProperty.call(data, key)) {
                        this.config.updateVariableItemData?.call(this, key, data[key]);
                    }
                }
                states.lockUpdateRealState();
            },
            updateVariableItemData(this: any, key: string, value: any) {
                (this.data ??= {})[key] = value;
                if (key === 'drawer') updateDrawer(value);
            },
            prerender() {
                return null;
            },
            render(this: any) {
                return this.wrapper((parent: any) => [
                    this.html('shell', 'div', parent, {}, (p: any) => [
                        this.reactive('r-sidebar', 'if', null, p, ['drawer'], (pr: any, pe: any) => {
                            if (drawer) {
                                return [
                                    this.html('aside-sb', 'aside', pe, { attrs: { class: { type: 'static', value: 'shell-sidebar' } } }, (ap: any) => [
                                        this.blockOutlet('sb', 'sidebar', ap),
                                    ]),
                                ];
                            }
                            return [];
                        }),
                        this.html('main-el', 'main', p, {}, (mp: any) => [
                            this.blockOutlet('ct', 'content', mp),
                        ]),
                    ]),
                ]);
            },
        } as any);
        return view;
    };
}

function homePageFactory() {
    return () => {
        const view = new View('probe.home', 'view');
        view.__ctrl__.setup({
            superView: 'probe.site',
            data: {},
            commitConstructorData() {},
            updateVariableData() {},
            prerender() {
                return null;
            },
            render(this: any) {
                this.block('b-home-content', 'content', (pe: any) => [
                    this.html('p-home', 'p', pe, {}, () => [this.text('HOME_CONTENT')]),
                ]);
                this.superViewPath = 'probe.site';
                return this.extendView(this.superViewPath, { drawer: false });
            },
        } as any);
        return view;
    };
}

function docsPageFactory(name: string, label: string) {
    return () => {
        const view = new View(name, 'view');
        view.__ctrl__.setup({
            superView: 'probe.site',
            data: {},
            commitConstructorData() {},
            updateVariableData() {},
            prerender() {
                return null;
            },
            render(this: any) {
                this.block(`b-${name}-content`, 'content', (pe: any) => [
                    this.html(`p-${name}`, 'p', pe, {}, () => [this.text(`${label}_CONTENT`)]),
                ]);
                this.block(`b-${name}-sidebar`, 'sidebar', (pe: any) => [
                    this.html(`nav-${name}`, 'nav', pe, {}, () => [this.text(`${label}_SIDEBAR`)]),
                ]);
                this.superViewPath = 'probe.site';
                return this.extendView(this.superViewPath, { drawer: true });
            },
        } as any);
        return view;
    };
}

function setupVM() {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const vm = new ViewManager(app() as any);
    vm.setApp(app() as any);
    (app() as any).set('View', vm);
    vm.init({
        container,
        registry: {
            'probe.site': layoutWithConditionalSidebar(),
            'probe.home': homePageFactory(),
            'probe.docs': docsPageFactory('probe.docs', 'DOCS'),
            'probe.ui': docsPageFactory('probe.ui', 'UI'),
        },
    });
    const go = (name: string, url: string) => vm.mountView(name, {}, { $urlPath: url } as any) as Promise<any>;
    return { container, vm, go };
}

afterEach(() => {
    document.body.innerHTML = '';
    BlockManager.destroy();
    StoreService.instance('ViewManager').clear();
});

describe('BlockOutlet nằm trong #if (mount muộn khi tái sử dụng layout)', () => {
    it('A (drawer:false) → B (drawer:true): sidebar được đổ sau khi #if render', async () => {
        const { container, go } = setupVM();

        await go('probe.home', '/');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')).toBeNull();
        expect(container.textContent).toContain('HOME_CONTENT');

        await go('probe.docs', '/docs');
        await flushFrame();
        const sidebar = container.querySelector('.shell-sidebar');
        expect(sidebar).not.toBeNull();
        expect(sidebar?.textContent).toContain('DOCS_SIDEBAR');
        expect(container.textContent).toContain('DOCS_CONTENT');
    });

    it('A → B → A → B (từ PageCache): sidebar vẫn còn khi quay lại B', async () => {
        const { container, go } = setupVM();

        await go('probe.home', '/');
        await flushFrame();

        await go('probe.docs', '/docs');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')?.textContent).toContain('DOCS_SIDEBAR');

        await go('probe.home', '/');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')).toBeNull();

        const back = await go('probe.docs', '/docs');
        await flushFrame();
        expect(back?.type).toBe('restored');
        const sidebar = container.querySelector('.shell-sidebar');
        expect(sidebar).not.toBeNull();
        expect(sidebar?.textContent).toContain('DOCS_SIDEBAR');
        expect(container.textContent).toContain('DOCS_CONTENT');
    });

    it('B (docs) → C (ui) → A (home) → C (ui): outlet bị destroy không chắn outlet mới', async () => {
        const { container, go } = setupVM();

        await go('probe.docs', '/docs');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')?.textContent).toContain('DOCS_SIDEBAR');

        await go('probe.ui', '/ui');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')?.textContent).toContain('UI_SIDEBAR');

        await go('probe.home', '/');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')).toBeNull();

        await go('probe.ui', '/ui');
        await flushFrame();
        expect(container.querySelector('.shell-sidebar')?.textContent).toContain('UI_SIDEBAR');
    });
});
