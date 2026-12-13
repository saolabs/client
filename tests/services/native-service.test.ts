import { describe, it, expect } from 'vitest';
import { NativeService } from '../../src/core/services/NativeService.js';

describe('NativeService', () => {
    const native = new NativeService();

    it('chỉ mở liên kết vô hại', async () => {
        for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', '/x', '']) {
            expect((await native.openUrl(bad)).ok, bad).toBe(false);
        }
    });

    it('không nhận tên tệp đi ra ngoài', async () => {
        for (const bad of ['', '..', 'a/b', 'a\\b']) {
            expect(await native.writeFile(bad, 'x')).toEqual({ ok: false, error: 'Tên tệp không hợp lệ.' });
        }
    });

    it('thiếu Web API thì trả lỗi, không ném', async () => {
        for (const result of [await native.pickContact(), await native.share('x'), await native.stopRecording(), await native.location()]) {
            expect(result.ok).toBe(false);
            expect(result.error).not.toBe('');
        }
    });
});
