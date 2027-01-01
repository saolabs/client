/**
 * State gán đồng bộ trong `mounted()` phải còn nguyên khi client tự dựng view.
 * Trước đây CSR commit state mặc định SAU `mounted()` nên phần vừa gán bị đặt lại; hydrate thì không.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { View } from '../../src/core/view/View';
import { ViewManager } from '../../src/core/view/ViewManager';
import { app } from '../../src/core/helpers/app';
import MarkerRegistry from '../../src/core/services/MarkerRegistry';
import BlockManager from '../../src/core/services/BlockManager';
import { StoreService } from '../../src/core/services/StoreService';
import { mount, nextFrame } from '../../src/testing';

if (!app.has('Registry')) app.instance('Registry', MarkerRegistry);

/** View có `@state name = 'mặc định'`, `mounted() { setName('đã gán') }` và `<p>{{ name }}</p>` + phần con tuỳ chỗ dùng. */
function makeView(path: string, where: 'root' | 'block' | 'layout', child?: string) {
    return () => {
        const view = new View(path, where === 'layout' ? 'layout' : 'view');
        const ctrl = view.__ctrl__;
        const manager: any = ctrl.states.__;
        let name: any = null;
        const set$name = manager.register('name');
        const setName = (v: any) => { name = v; set$name(v); };
        manager.setters.name = setName;
        (view as any).mounted = () => setName(`${path} đã gán`);
        ctrl.setup({
            superView: where === 'block' ? 'layouts.app' : null,
            data: {},
            commitConstructorData() {
                if (manager.canUpdateStateByKey) { manager.updateStateByKey('name', 'mặc định'); name = 'mặc định'; }
                manager.lockUpdateRealState();
            },
            updateVariableData() {},
            prerender() { return null; },
            render(this: any) {
                const body = (p: any) => [
                    this.html('name', 'p', p, {}, (p2: any) => [this.output('o-name', p2, true, ['name'], () => name)]),
                    ...(child ? [this.include('child', child, p, [], () => ({}))] : []),
                    ...(where === 'layout' ? [this.blockOutlet('ob', 'content', p)] : []),
                ];
                if (where === 'block') {
                    this.block('b', 'content', (p: any) => [this.html('page', 'section', p, {}, body)]);
                    return this.extendView('layouts.app');
                }
                return this.wrapper((p: any) => [this.html('root', 'main', p, {}, body)]);
            },
        } as any);
        return view;
    };
}

afterEach(() => {
    document.body.innerHTML = '';
    BlockManager.destroy();
    StoreService.instance('ViewManager').clear();
});

describe('mounted() gán state', () => {
    it.each([
        ['trang không layout', 'web.plain', ['web.plain', 'web.child']],
        ['trang có layout', 'web.page', ['layouts.app', 'web.page', 'web.child']],
    ])('%s: giá trị gán còn nguyên ở trang, layout và component con', async (_name, page, views) => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        const vm = new ViewManager(app() as any);
        vm.setApp(app() as any);
        (app() as any).set('View', vm);
        vm.init({
            container,
            registry: {
                'web.plain': makeView('web.plain', 'root', 'web.child'),
                'web.page': makeView('web.page', 'block', 'web.child'),
                'layouts.app': makeView('layouts.app', 'layout'),
                'web.child': makeView('web.child', 'root'),
            },
        } as any);
        await vm.mountView(page, {}, { $urlPath: '/', $uri: '/' } as any);
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        expect(Array.from(container.querySelectorAll('p')).map(p => p.textContent)).toEqual(views.map(v => `${v} đã gán`));
    });

    it('view dựng bằng @saolabs/client/testing cũng giữ', async () => {
        const view = mount(makeView('web.plain', 'root'));
        await nextFrame();
        expect(view.text()).toBe('web.plain đã gán');
    });
});
