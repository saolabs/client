/**
 * Regression — layout gốc dùng chung bởi nhiều chuỗi (`base` và `base>shell`)
 * chỉ có MỘT instance. Rời sang layout khác rồi về bằng chuỗi khác, cache tra
 * theo cả chuỗi nên không thấy, `base` vẫn paused → trang trắng.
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

/** Layout gốc: một khung + outlet 'content'. */
function rootLayout(name: string) {
    return () => {
        const view = new View(name, 'layout');
        view.__ctrl__.setup({
            superView: null, data: {}, commitConstructorData() {}, updateVariableData() {}, prerender() { return null; },
            render(this: any) {
                return this.wrapper((p: any) => [this.html(`${name}-shell`, 'main', p, {}, (p2: any) => [
                    this.text(`[${name}]`), this.blockOutlet(`${name}-outlet`, 'content', p2),
                ])]);
            },
        } as any);
        return view;
    };
}

/** Layout con: đổ vào 'content' của probe.base, mở outlet 'inner'. */
function childLayout() {
    return () => {
        const view = new View('probe.shell', 'layout');
        view.__ctrl__.setup({
            superView: 'probe.base', data: {}, commitConstructorData() {}, updateVariableData() {}, prerender() { return null; },
            render(this: any) {
                this.block('b-shell', 'content', (pe: any) => [this.html('shell-box', 'section', pe, {}, (p2: any) => [
                    this.text('[shell]'), this.blockOutlet('shell-outlet', 'inner', p2),
                ])]);
                this.superViewPath = 'probe.base';
                return this.extendView(this.superViewPath, {});
            },
        } as any);
        return view;
    };
}

function page(name: string, layout: string, block: string) {
    return () => {
        const view = new View(name, 'view');
        view.__ctrl__.setup({
            superView: layout, data: {}, commitConstructorData() {}, updateVariableData() {}, prerender() { return null; },
            render(this: any) {
                this.block(`b-${name}`, block, (pe: any) => [this.html(`p-${name}`, 'p', pe, {}, () => [this.text(`<${name}>`)])]);
                this.superViewPath = layout;
                return this.extendView(this.superViewPath, {});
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

/** home: chỉ base · list: base>shell · other: layout gốc khác. */
async function visit(...names: string[]) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const vm = new ViewManager(app() as any);
    vm.setApp(app() as any);
    (app() as any).set('View', vm);
    vm.init({ container, registry: {
        'probe.base': rootLayout('probe.base'), 'probe.other': rootLayout('probe.other'), 'probe.shell': childLayout(),
        home: page('home', 'probe.base', 'content'), list: page('list', 'probe.shell', 'inner'), other: page('other', 'probe.other', 'content'),
    } });
    const seen: string[] = [];
    for (const name of names) {
        await vm.mountView(name, {}, { $urlPath: `/${name}` } as any);
        seen.push(container.textContent ?? '');
    }
    return seen;
}

const HOME = '[probe.base]<home>';
const LIST = '[probe.base][shell]<list>';
const OTHER = '[probe.other]<other>';

describe('layout gốc dùng chung giữa nhiều chuỗi layout', () => {
    it('base>shell → layout khác → base', async () => {
        expect(await visit('list', 'other', 'home')).toEqual([LIST, OTHER, HOME]);
    });

    it('base → layout khác → base>shell → base', async () => {
        expect(await visit('home', 'other', 'list', 'home')).toEqual([HOME, OTHER, LIST, HOME]);
    });

    it('qua lại nhiều vòng không nhân đôi, không mất khung', async () => {
        expect(await visit('other', 'home', 'other', 'list', 'other', 'home', 'list', 'other'))
            .toEqual([OTHER, HOME, OTHER, LIST, OTHER, HOME, LIST, OTHER]);
    });
});
