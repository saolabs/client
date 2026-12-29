/** `import { href, go, text, trans } from '@saolabs/client'` are the running app's own App.Router / App.Helper methods. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app, go, href, HelperService, Router, text, trans } from '../../index';

afterEach(() => app().flush());

describe('shortcuts for .ts files', () => {
    it('resolve the application at call time, with every argument', () => {
        const router = new Router();
        router.configure({
            context: 'web', routes: [{ name: 'web.todos', path: '/todos', component: 'x' }, { name: 'web.todo', path: '/todos/{id}', component: 'x' }],
        } as any);
        const helper = new HelperService();
        helper.initTranslations({ scope: 'web', locale: 'vi', catalogs: { vi: { scope: 'web', revision: 1, messages: { chat: { hi: 'Chào :name' } } } } });
        app().instance('Router', router);
        app().instance('Helper', helper);

        expect(href('web.todo', { id: 7 })).toBe('/todos/7');
        expect(href('web.todos', {}, { absolute: true })).toBe(`${location.origin}/todos`);
        expect(text('chat.hi', { name: 'An' })).toBe('Chào An');
        expect(text('chat.missing', 'Mặc định')).toBe('Mặc định');
        const translate = vi.spyOn(helper, 'trans');
        expect(trans('chat.hi', { name: 'Bình' }, 'en')).toBe('chat.hi');
        expect(translate).toHaveBeenCalledWith('chat.hi', { name: 'Bình' }, 'en');

        const navigate = vi.spyOn(router, 'navigate').mockImplementation(() => undefined as any);
        go('web.todo', { id: 9 });
        expect(navigate).toHaveBeenCalledWith('/todos/9');
    });
});
