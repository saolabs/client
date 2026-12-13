import { describe, it, expect, vi } from 'vitest';
import { Router } from '../../src/core/routers/Router';

describe('push/replace nhận tên route', () => {
    it('đổi tên thành đường dẫn, đường dẫn thì giữ nguyên', () => {
        const router = new Router();
        router.configure({ routes: [{ name: 'mobile.device', path: '/mobile/device', component: 'd' }] });
        const go = vi.spyOn(router as any, 'requestNavigation').mockImplementation(() => {});
        router.replace('mobile.device');
        router.push('mobile.device');
        router.replace('/mobile');
        router.push('khong-phai-ten');
        expect(go.mock.calls).toEqual([
            ['/mobile/device', 'replace'],
            ['/mobile/device', 'push'],
            ['/mobile', 'replace'],
            ['khong-phai-ten', 'push'],
        ]);
    });
});
