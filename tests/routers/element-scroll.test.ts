// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Router } from '../../src/core/routers/Router';

describe('cuộn trong khung khi đổi route', () => {
    function setup() {
        document.body.innerHTML = '<div id="page"><aside id="side"></aside><main></main></div>';
        const page = document.getElementById('page')!;
        const side = document.getElementById('side')!;
        page.scrollTop = 400;
        side.scrollTop = 600;
        const router = Object.create(Router.prototype) as any;
        const saved = router.captureElementScroll();
        side.scrollTop = 0; // view bị gỡ: trình duyệt kẹp về 0
        return { page, side, router, saved };
    }

    it('push: khung chứa <main> về đầu, thanh bên giữ chỗ', () => {
        const { page, side, router, saved } = setup();
        router.applyElementScroll(saved, 'push', '');
        expect([page.scrollTop, side.scrollTop]).toEqual([0, 600]);
    });

    it('pop hoặc có #fragment: không đụng khung chứa <main>', () => {
        for (const [type, fragment] of [['pop', ''], ['push', 'muc-2']]) {
            const { page, side, router, saved } = setup();
            router.applyElementScroll(saved, type, fragment);
            expect([page.scrollTop, side.scrollTop]).toEqual([400, 600]);
        }
    });

    it('nội dung đổ muộn: đặt lại khi khung đủ cao', async () => {
        const el = document.createElement('div');
        let height = 0;
        let value = 0;
        Object.defineProperty(el, 'scrollTop', { get: () => value, set: (v) => { value = Math.min(v, height); } });
        (Object.create(Router.prototype) as any).restoreScrollTop(el, 600);
        expect(value).toBe(0);
        height = 900;
        el.appendChild(document.createElement('a'));
        await Promise.resolve();
        expect(value).toBe(600);
    });
});
