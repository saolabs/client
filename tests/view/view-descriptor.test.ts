/**
 * View mô tả thuần dữ liệu: module KHÔNG import runtime, KHÔNG kế thừa class; runtime truyền App lúc chạy.
 * `setup` dưới đây là thân constructor mà compiler hiện sinh (useState, setup({...render})), chỉ khác
 * là App/data/systemData đến từ `ctx` và `this` là View do runtime dựng.
 */
import { describe, it, expect } from 'vitest';
import { ViewManager } from '../../src/core/view/ViewManager';
import { isViewDescriptor } from '../../src/core/view/ViewDescriptor';
import { app } from '../../src/core/helpers/app';
import MarkerRegistry from '../../src/core/services/MarkerRegistry';

if (!app.has('Registry')) app.instance('Registry', MarkerRegistry);

let seq = 0;
const counter = {
    path: 'web.counter',
    type: 'view' as const,
    config: { hasSuperView: false, viewType: 'view', sections: {} },
    setup({ App, view, data }: any) {
        const __STATE__ = view.__ctrl__.states;
        const [count] = __STATE__.__useState(0);
        const seen = { app: App, label: data.label ?? 'none' };
        view.__ctrl__.setup({
            superView: null,
            data,
            viewId: data.__SSR_VIEW_ID__ || App.View?.generateViewId?.() || `t${++seq}`,   // App thật có View.generateViewId(); bản test chưa bootstrap nên tự đánh số
            
            path: 'web.counter',
            render: function (this: any) {
                return this.wrapper((parent: any) => [
                    this.html('c1', 'p', parent, {}, () => [this.text(`${seen.label}:${count}`)]),
                ]);
            },
        } as any);
        view.__seen = seen;
    },
};

function manager() {
    const vm = new ViewManager(app() as any);
    vm.setApp(app() as any);
    vm.init({ container: document.body });
    return vm;
}

describe('view dạng mô tả (không kế thừa class Saola)', () => {
    it('nhận diện đúng mô tả, loại hàm và object thường', () => {
        expect(isViewDescriptor(counter)).toBe(true);
        expect(isViewDescriptor(() => 1)).toBe(false);
        expect(isViewDescriptor({ path: 'x' })).toBe(false);
    });

    it('registerView nhận mô tả; runtime dựng View và truyền đúng App/data', async () => {
        const vm = manager();
        vm.registerView('web.counter', counter);

        const view: any = await vm.view('web.counter', { label: 'hi' }, false);

        expect(view.__ctrl__.path).toBe('web.counter');
        expect(view.__seen.label).toBe('hi');
        expect(view.__seen.app).toBe(app());   // App được runtime truyền vào, module không import
    });

    it('setViewRegistry và import() lazy trả module { default: mô tả } đều dùng được', async () => {
        const vm = manager();
        vm.setViewRegistry({ 'web.a': counter, 'web.b': (() => Promise.resolve({ default: counter })) as any });

        const a: any = await vm.view('web.a', { label: 'a' }, false);
        const b: any = await vm.view('web.b', { label: 'b' }, false);

        expect(a.__seen.label).toBe('a');
        expect(b.__seen.label).toBe('b');
    });

    it('mỗi lần gọi factory là một instance MỚI: View, controller, state và viewId riêng (như factory compile cũ)', async () => {
        const vm = manager();
        vm.registerView('web.counter', counter);

        const a: any = await vm.view('web.counter', { label: 'a' }, false);
        const b: any = await vm.view('web.counter', { label: 'b' }, false);

        expect(a).not.toBe(b);
        expect(a.__ctrl__).not.toBe(b.__ctrl__);
        expect(a.__ctrl__.states).not.toBe(b.__ctrl__.states);          // state không dùng chung
        expect(a.__seen).not.toBe(b.__seen);                            // biến khai trong setup là của instance
        expect(a.__ctrl__.viewId).not.toBe(b.__ctrl__.viewId);
        // cùng một lớp controller cho mọi instance của cùng view (như `class ViewViewController` ở module scope)
        expect(Object.getPrototypeOf(a.__ctrl__)).toBe(Object.getPrototypeOf(b.__ctrl__));
        // config tĩnh dùng chung như `__VIEW_CONFIG__` hằng của module cũ
        expect(a.__ctrl__.config ?? a.__ctrl__.getConfig?.()).toBeDefined();
    });

    it('cache=true trả lại ĐÚNG instance đã tạo, giống registry cũ', async () => {
        const vm = manager();
        vm.registerView('web.counter', counter);

        const first: any = await vm.view('web.counter', { label: 'x' }, true);
        const again: any = await vm.view('web.counter', { label: 'x' }, true);

        expect(again).toBe(first);
    });

    it('lazy import(): factory được bọc MỘT lần, các lần sau dùng lại lớp đã dựng', async () => {
        const vm = manager();
        let loads = 0;
        vm.registerView('web.lazy', (() => { loads++; return Promise.resolve({ default: counter }); }) as any);

        const a: any = await vm.view('web.lazy', { label: '1' }, false);
        const b: any = await vm.view('web.lazy', { label: '2' }, false);

        expect(a).not.toBe(b);
        expect(Object.getPrototypeOf(a)).toBe(Object.getPrototypeOf(b));
        expect(loads).toBe(1);   // loader chỉ chạy một lần, sau đó dùng resolvedFactories
    });

    it('registry kiểu cũ (factory hàm) không bị ảnh hưởng', async () => {
        const vm = manager();
        const legacy = vi_factory();
        vm.setViewRegistry({ 'web.old': legacy });
        expect(await vm.view('web.old', {}, false)).toBe('legacy-view');
    });
});

function vi_factory() {
    return () => 'legacy-view';
}
