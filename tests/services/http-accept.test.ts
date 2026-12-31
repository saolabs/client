import { describe, it, expect, vi, afterEach } from 'vitest';
import { HttpService } from '../../src/core/services/HttpService.js';

afterEach(() => vi.unstubAllGlobals());

describe('HttpService: Accept', () => {
    it('yêu cầu ghi mặc định xin JSON; GET và lựa chọn của người gọi giữ nguyên', async () => {
        const sent: (string | undefined)[] = [];
        vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
            const headers = init.headers as Record<string, string>;
            sent.push(headers.Accept ?? headers.accept);
            return new Response('{}', { headers: { 'Content-Type': 'application/json' } });
        }));
        const http = new HttpService();
        await http.post('/a', { x: 1 });
        await http.delete('/a');
        await http.get('/a');
        await http.post('/a', null, { headers: { accept: 'text/html' } });
        expect(sent).toEqual(['application/json', 'application/json', undefined, 'text/html']);
    });
});
