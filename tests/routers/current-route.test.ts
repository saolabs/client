import { describe, it, expect } from 'vitest';
import { Router } from '../../src/core/routers/Router';

describe('App.Router.current()', () => {
    it('cùng hình dạng với app native: name, path, params, query', () => {
        const router = new Router();
        expect(router.current()).toBeNull();
        (router as any).currentRoute = { $route: { name: 'web.agent', path: '/agents/{id}' }, $urlPath: '/agents/7', $params: { id: '7' }, $query: { tab: 'run' } };
        expect(router.current()).toEqual({ name: 'web.agent', path: '/agents/7', params: { id: '7' }, query: { tab: 'run' } });
    });
});
