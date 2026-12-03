/**
 * Compiler PHP (`--view-format=descriptor`) → client: đầu ra thật, không viết tay.
 * Biên dịch một .sao bằng `php compiler/bin/saoc`, nạp module sinh ra, đăng ký vào ViewManager.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ViewManager } from '../../src/core/view/ViewManager';
import { app } from '../../src/core/helpers/app';
import MarkerRegistry from '../../src/core/services/MarkerRegistry';

if (!app.has('Registry')) app.instance('Registry', MarkerRegistry);

const SAO = `<script setup>
const [count, setCount] = useState(0)
function inc() { setCount(count + 1) }
</script>
<div><h1>Đếm: {{ count }}</h1></div>
`;

function compile(format: 'class' | 'descriptor'): { js: string; blade: string } {
    const dir = mkdtempSync(join(tmpdir(), 'sao-desc-'));
    const file = join(dir, 'counter.sao');
    writeFileSync(file, SAO);
    const out = execFileSync('php', [resolve(__dirname, '../../../compiler/bin/saoc'), 'compile', file,
        '--view-path=web.counter', `--view-format=${format}`, '--json'], { encoding: 'utf8' });
    return JSON.parse(out);
}

async function load(js: string): Promise<any> {
    // Module không có import: nạp thẳng bằng data URL, đúng cách trình duyệt nạp một file build rời.
    const mod = await import(/* @vite-ignore */ 'data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
    return mod.default;
}

describe('đầu ra thật của compiler PHP dạng descriptor', () => {
    it('không import runtime, không extends; Blade y hệt dạng class (marker id không đổi)', () => {
        const d = compile('descriptor');
        expect(d.js).not.toMatch(/^import /m);
        expect(d.js).not.toContain('@saolabs/client');
        expect(d.js).not.toMatch(/\bextends\b/);
        expect(d.blade).toBe(compile('class').blade);
    });

    it('module nạp được, runtime dựng View mới cho mỗi lần gọi và truyền đúng App', async () => {
        const descriptor = await load(compile('descriptor').js);
        const vm = new ViewManager(app() as any);
        vm.setApp({ ...(app() as any), View: { generateViewId: (() => { let n = 0; return () => `t${++n}`; })() } } as any);
        vm.init({ container: document.body });
        vm.registerView('web.counter', descriptor);

        const a: any = await vm.view('web.counter', {}, false);
        const b: any = await vm.view('web.counter', {}, false);

        expect(a).not.toBeNull();
        expect(a.__ctrl__.path).toBe('web.counter');
        expect(a).not.toBe(b);
        expect(a.__ctrl__.states).not.toBe(b.__ctrl__.states);
        expect(a.__ctrl__.viewId).not.toBe(b.__ctrl__.viewId);
    });
});
