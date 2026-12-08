/** Dist builds pin where each context lives: href() gives a relative path inside the context, a full URL to any other. */
import { describe, it, expect } from 'vitest';
import { Router } from '../../src/core/routers/Router';

function router(): Router {
    const r = new Router();
    r.configure({
        mode: 'hash',
        context: 'web',
        routes: [{ name: 'web.todos', path: '/todos', component: 'web.todos' }],
        links: { 'api.todos.index': ['api', '/api/todos'], 'admin.users': ['admin', '/users'] },
        contexts: { web: {}, api: {}, admin: {} },
        origins: {
            web: { url: 'https://app.example.com/' },
            api: { url: 'https://api.example.com' },
            admin: { url: 'https://admin.example.com', hash: true },
        },
    });
    return r;
}
const here = new URL('tauri://localhost/');

describe('href() with dist origins', () => {
    it('stays relative inside the context', () => expect(router().resolveHref('web.todos', {}, {}, here)).toBe('/todos'));
    it('is full for the same context when asked', () => expect(router().resolveHref('web.todos', {}, { absolute: true }, here)).toBe('https://app.example.com/todos'));
    it('uses the api origin', () => expect(router().resolveHref('api.todos.index', {}, {}, here)).toBe('https://api.example.com/api/todos'));
    it('keeps the hash of a hash-router context', () => expect(router().resolveHref('admin.users', {}, {}, here)).toBe('https://admin.example.com/#/users'));
});
