import { describe, it, expect, vi, afterEach } from 'vitest';
import { HttpService } from '../../src/core/services/HttpService.js';

afterEach(() => vi.unstubAllGlobals());

const sse = (...chunks: string[]) => new Response(new ReadableStream({
    start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); },
}));

describe('HttpService.listen', () => {
    it('ghép dòng bị cắt giữa chừng, bỏ dòng khác, và đóng khi được bảo', async () => {
        const signals: AbortSignal[] = [];
        vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
            signals.push(init.signal!);
            return sse(': ping\n\ndata: [1,', '2]\n\ndata: {"a":1}\n');
        }));
        const got: unknown[] = [];
        const http = new HttpService();
        http.listen('/s', data => got.push(data));
        const stop = http.listen('/s', data => got.push(data)); // thay luồng cũ
        await vi.waitFor(() => expect(got).toEqual([[1, 2], { a: 1 }]));
        expect(signals[0].aborted).toBe(true);
        stop();
        expect(signals.at(-1)!.aborted).toBe(true);
    });
});
