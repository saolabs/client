import { afterEach, expect, it, vi } from 'vitest';
import { HttpService } from '../../src/core/services/HttpService';
import { app } from '../../src/core/helpers/app';

afterEach(() => vi.unstubAllGlobals());

it('gửi tệp đã lưu kèm trường chữ dưới dạng multipart, hai lần song song không hủy nhau', async () => {
    app('Native', { blob: async (name: string) => new Blob([`noi dung ${name}`]) });
    const bodies: FormData[] = [];
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, config: RequestInit) => {
        bodies.push(config.body as FormData);
        signals.push(config.signal!);
        return { ok: true, status: 200, headers: new Headers(), json: async () => ({ id: 'n1' }) };
    }));
    const http = new HttpService().setBaseUrl('https://api.test').setHeader('Content-Type', 'application/json');

    const [res] = await Promise.all([
        http.upload('/uploads', 'file', 'a.txt', { parent_id: 'p1', skip: null }),
        http.upload('/uploads', 'file', 'b.txt'),
    ]);

    expect(res.data).toEqual({ id: 'n1' });
    expect(signals.some((signal) => signal.aborted)).toBe(false);
    expect(bodies[0].get('parent_id')).toBe('p1');
    expect(bodies[0].has('skip')).toBe(false);
    expect((bodies[0].get('file') as File).name).toBe('a.txt');
    const sent = await new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsText(bodies[0].get('file') as File);
    });
    expect(sent).toBe('noi dung a.txt');
    http.destroy();
});
