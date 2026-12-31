/**
 * HttpService — Fetch-based HTTP client.
 *
 * Features:
 *   - Base URL, default headers, timeout
 *   - Request/response/error interceptors (chainable)
 *   - Auto-cancel duplicate in-flight requests (same method + URL)
 *   - Convenience: get, post, put, patch, delete
 *
 * Register via DI:
 *   app.singleton('http', () => {
 *       const http = new HttpService();
 *       http.setBaseUrl('/api');
 *       return http;
 *   });
 */

import { app } from '../helpers/app.js';
import { AuthService } from './AuthService.js';
import type { NativeService } from './NativeService.js';

// ─── Types ──────────────────────────────────────────────────────

export interface HttpRequestConfig extends RequestInit {
    headers?: Record<string, string>;
    timeout?: number;
    /** Default: cancel only an identical method + final URL. */
    dedupe?: 'cancel-previous' | 'parallel';
    /** Explicit logical identity, e.g. latest search across different queries. */
    requestKey?: string;
    [key: string]: any;
}

export interface HttpResponse<T = any> {
    status: boolean;
    statusCode: number;
    data: T;
    headers: Headers;
}

export interface HttpInterceptor {
    request?: (config: HttpRequestConfig) => HttpRequestConfig | Promise<HttpRequestConfig>;
    response?: <T = any>(response: HttpResponse<T>) => HttpResponse<T> | Promise<HttpResponse<T>>;
    error?: (error: Error) => Error | Promise<Error>;
}

// ─── HttpService ────────────────────────────────────────────────

export class HttpService {
    private static instances: Map<string, HttpService> = new Map();
    static getInstance(key: string = 'default'): HttpService {
        if (!HttpService.instances.has(key)) {
            HttpService.instances.set(key, new HttpService());
        }
        return HttpService.instances.get(key)!;
    }
    static instance(key: string = 'default'): HttpService {
        return HttpService.getInstance(key);
    }
    static removeInstance(key: string = 'default'): void {
        HttpService.instances.delete(key);
    }
    
    private baseUrl: string = '';
    private timeout: number = 10000;
    private defaultHeaders: Record<string, string> = {};
    private interceptors: HttpInterceptor[] = [];
    private pending = new Map<string, Set<AbortController>>();
    private activeRequests = new Set<AbortController>();
    private streams = new Map<string, AbortController>();

    // ─── Config ─────────────────────────────────────────────────

    setBaseUrl(url: string): this {
        this.baseUrl = url.endsWith('/') ? url.slice(0, -1) : url;
        return this;
    }

    setTimeout(ms: number): this {
        this.timeout = ms;
        return this;
    }

    setDefaultHeaders(headers: Record<string, string>): this {
        Object.assign(this.defaultHeaders, headers);
        return this;
    }

    setHeader(name: string, value: string): this {
        this.defaultHeaders[name] = value;
        return this;
    }

    removeHeader(name: string): this {
        delete this.defaultHeaders[name];
        return this;
    }

    /** Add interceptor. Returns unregister function. */
    addInterceptor(interceptor: HttpInterceptor): () => void {
        this.interceptors.push(interceptor);
        return () => {
            const idx = this.interceptors.indexOf(interceptor);
            if (idx !== -1) this.interceptors.splice(idx, 1);
        };
    }

    // ─── Core Request ───────────────────────────────────────────

    async request<T = any>(
        method: string,
        url: string,
        data: any = null,
        options: HttpRequestConfig = {},
    ): Promise<HttpResponse<T>> {
        const controller = new AbortController();
        this.activeRequests.add(controller);
        const detach: (() => void)[] = [];
        const linked = new Set<AbortSignal>();
        const linkSignal = (signal?: AbortSignal | null) => {
            if (!signal || signal === controller.signal || linked.has(signal)) return;
            linked.add(signal);
            const abort = () => controller.abort(signal.reason);
            if (signal.aborted) abort();
            else {
                signal.addEventListener('abort', abort, { once: true });
                detach.push(() => signal.removeEventListener('abort', abort));
            }
        };
        linkSignal(options.signal);
        let requestKey: string | undefined;
        let timedOut = false;
        const timeoutId = setTimeout(() => { timedOut = true; controller.abort(); }, options.timeout ?? this.timeout);
        try {
            let config: HttpRequestConfig = {
                ...options,
                method: (options.method ?? method).toUpperCase(),
                headers: { ...this.defaultHeaders, ...options.headers },
                signal: controller.signal,
            };
            // Gửi dữ liệu thì cần câu trả lời JSON. Không nói ra, máy chủ báo lỗi kiểm tra bằng chuyển hướng, `fetch` đi theo và lời
            // gọi thành "thành công". GET giữ nguyên: tải trang cần đăng nhập đang dựa vào chuyển hướng đó.
            if (!['GET', 'HEAD'].includes(config.method!) && !Object.keys(config.headers!).some(name => name.toLowerCase() === 'accept')) {
                config.headers!.Accept = 'application/json';
            }
            if (typeof window !== 'undefined') {
                const revision = (window as any).APP_CONFIGS?.view?.revision;
                const headers = config.headers as Record<string, string>;
                if (typeof revision === 'string' && !headers['X-Saola-View-Revision']) {
                    headers['X-Saola-View-Revision'] = revision;
                    headers['X-Sao-Response'] ??= 'json';
                    // Phong bì mới: body chỉ {data, view?, auth?}, revision đi bằng header.
                    headers['X-Saola-Client'] ??= '2';
                }
            }
            controller.signal.throwIfAborted();
            for (const i of this.interceptors) {
                if (i.request) config = await i.request(config);
                linkSignal(config.signal);
                config.signal = controller.signal;
                controller.signal.throwIfAborted();
            }
            config.method = (config.method ?? method).toUpperCase();
            if (data !== null && ['POST', 'PUT', 'PATCH'].includes(config.method)) {
                const ct = config.headers?.['Content-Type'];
                if (data instanceof FormData) {
                    config.body = data;
                    if (config.headers) delete config.headers['Content-Type'];
                } else if (ct === 'application/json' || !ct) {
                    config.headers ??= {};
                    config.headers['Content-Type'] = 'application/json';
                    config.body = JSON.stringify(data);
                } else config.body = data;
            }
            const urlObj = this.resolveUrl(url);
            if (data && config.method === 'GET' && typeof data === 'object') {
                for (const [key, value] of Object.entries(data)) urlObj.searchParams.append(key, String(value));
            }
            const fullUrl = urlObj.toString();
            requestKey = `${config.method}:${config.requestKey ?? fullUrl}`;
            let group = this.pending.get(requestKey);
            if (config.dedupe !== 'parallel') {
                for (const previous of group ?? []) previous.abort();
            }
            if (!group) this.pending.set(requestKey, group = new Set());
            group.add(controller);
            const auth = app.has('Auth') ? app<AuthService>('Auth') : null;
            const authRevision = auth?.revision;
            // Read at send time: session login/logout rotates Laravel's CSRF token.
            if (typeof window !== 'undefined' && urlObj.origin === window.location.origin
                && !['GET', 'HEAD', 'OPTIONS'].includes(config.method!)) {
                const headers = config.headers ??= {};
                const explicit = Object.keys(headers).some(key => ['x-csrf-token', 'x-xsrf-token'].includes(key.toLowerCase()));
                const token = auth?.client.csrfToken ?? document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content;
                if (!explicit && token) headers['X-CSRF-TOKEN'] = token;
            }
            const fresh = auth?.beforeRequest(urlObj);
            if (fresh) await fresh;
            // Token apps: the token goes only to its own API origin, and no ambient cookie rides along.
            const bearer = auth?.bearerFor(urlObj) ?? null;
            if (bearer) {
                const headers = config.headers ??= {};
                for (const key of Object.keys(headers)) if (['x-csrf-token', 'x-xsrf-token', 'authorization'].includes(key.toLowerCase())) delete headers[key];
                headers.Authorization = `Bearer ${bearer}`;
                config.credentials = 'omit';
            }
            const raw = await fetch(fullUrl, config);
            const responseData = await raw.json().catch(() => ({}));
            controller.signal.throwIfAborted();

            // Only our own server may synchronize auth; an older request cannot undo a newer login/logout.
            if (auth && !auth.isTransitioning && auth.revision === authRevision && typeof window !== 'undefined'
                && urlObj.origin === window.location.origin
                && (!raw.url || new URL(raw.url).origin === window.location.origin)
                && AuthService.isSnapshot(responseData?.auth)) {
                auth.sync(responseData.auth);
            }

            const viewContext = responseData?.viewContext;
            const currentContext = typeof window !== 'undefined'
                ? (window as any).APP_CONFIGS?.view?.systemData?.__context__
                : null;
            if (viewContext?.changed === true
                && (!currentContext || viewContext.context === currentContext)
                && typeof window !== 'undefined') {
                // Server cũ: trạng thái nằm ngay trong body.
                window.dispatchEvent(new CustomEvent('saola:view-context', {
                    detail: viewContext,
                }));
            } else if (typeof window !== 'undefined' && urlObj.origin === window.location.origin
                && raw.headers?.get?.('X-Saola-Envelope') === '1') {
                const serverRevision = raw.headers.get('X-Saola-View-Revision');
                const heldRevision = (window as any).APP_CONFIGS?.view?.revision;
                if (serverRevision && typeof heldRevision === 'string' && serverRevision !== heldRevision && currentContext) {
                    void HttpService.syncViewContext(currentContext, serverRevision);
                }
                const language = raw.headers.get('X-Saola-Language-Revision');
                if (language) void HttpService.syncLanguage(language);
            }

            let response: HttpResponse<T> = {
                status: raw.ok,
                statusCode: raw.status,
                data: responseData,
                headers: raw.headers,
            };

            // Apply response interceptors
            for (const i of this.interceptors) {
                if (i.response) response = await i.response(response);
            }

            controller.signal.throwIfAborted();

            if ((raw.status === 401 || raw.status === 419) && auth
                && (bearer || (typeof window !== 'undefined' && urlObj.origin === window.location.origin))) auth.reportUnauthorized();
            if (!raw.ok) {
                // Ưu tiên message của server (Laravel 422 trả "The email field is
                // required."): caller nào cũng in `err.message`, mà "HTTP 422
                // Unprocessable Content" thì người dùng không biết sai ở đâu.
                // Body đầy đủ (kèm `errors` từng field) vẫn nằm ở `err.response`.
                const serverMessage = typeof (responseData as any)?.message === 'string'
                    ? (responseData as any).message.trim()
                    : '';
                const message = serverMessage !== ''
                    ? serverMessage
                    : `HTTP ${raw.status} ${raw.statusText}`;
                throw Object.assign(new Error(message), { response });
            }

            return response;
        } catch (err) {

            let error = err as Error;
            for (const i of this.interceptors) {
                if (i.error) error = await i.error(error);
            }

            if (controller.signal.aborted || error.name === 'AbortError') {
                // `timedOut`: máy chủ không kịp trả lời, khác với bị chủ động huỷ.
                throw Object.assign(new Error('Request cancelled'), { name: 'AbortError', cause: error, timedOut });
            }
            throw error;
        } finally {
            clearTimeout(timeoutId);
            for (const off of detach) off();
            this.activeRequests.delete(controller);
            if (requestKey !== undefined) {
                const group = this.pending.get(requestKey);
                group?.delete(controller);
                if (group?.size === 0) this.pending.delete(requestKey);
            }
        }
    }

    // ─── Server-sent events ─────────────────────────────────────

    /**
     * Nghe SSE, cùng tên với runtime native. Đọc bằng fetch vì `EventSource` không gửi được `Authorization`.
     * Mỗi URL một luồng: gọi lại thì thay luồng cũ. Tự nối lại; bị từ chối (401/403) thì dừng.
     * Trả về hàm dừng.
     */
    listen<T = any>(url: string, show: (data: T) => void): () => void {
        const target = this.resolveUrl(url);
        const key = target.toString();
        this.streams.get(key)?.abort();
        const controller = new AbortController();
        this.streams.set(key, controller);
        const { signal } = controller;
        const deliver = (line: string): boolean => {
            if (!line.startsWith('data:')) return false;
            try { show(JSON.parse(line.slice(5))); } catch (error) { console.error('[Http] listen:', error); }
            return true;
        };
        // ponytail: rời view thì luồng còn mở tới khi nghe lại cùng URL hoặc mất phiên; cần đóng sớm thì gọi hàm trả về
        void (async () => {
            let wait = 1;
            while (!signal.aborted) {
                try {
                    const auth = app.has('Auth') ? app<AuthService>('Auth') : null;
                    await auth?.beforeRequest(target);
                    const headers: Record<string, string> = { ...this.defaultHeaders, Accept: 'text/event-stream' };
                    const bearer = auth?.bearerFor(target) ?? null;
                    if (bearer) headers.Authorization = `Bearer ${bearer}`;
                    const response = await fetch(key, { headers, signal, credentials: bearer ? 'omit' : 'same-origin' });
                    if (response.status === 401 || response.status === 403) {
                        auth?.reportUnauthorized();
                        return;
                    }
                    if (response.ok && response.body) {
                        const reader = response.body.getReader();
                        const decoder = new TextDecoder();
                        let buffer = '';
                        for (;;) {
                            const { done, value } = await reader.read();
                            if (done || signal.aborted) break;
                            const lines = (buffer += decoder.decode(value, { stream: true })).split('\n');
                            buffer = lines.pop()!;
                            for (const line of lines) if (deliver(line)) wait = 1;
                        }
                    }
                } catch { /* mất mạng hoặc đã hủy: thử lại ở dưới */ }
                if (signal.aborted) return;
                await new Promise(resolve => setTimeout(resolve, wait * 1000));
                wait = Math.min(wait * 2, 15);
            }
        })();
        return () => controller.abort();
    }

    // ─── View context & language sync ───────────────────────────

    private static contextSyncs = new Map<string, Promise<void>>();
    private static languageSyncs = new Map<string, Promise<void>>();

    /**
     * Revision ở header lệch bản đang giữ ⇒ tải trạng thái view context (routes,
     * systemData có `__site`, sharedData) MỘT lần cho mỗi revision, rồi phát
     * `saola:view-context` như trước — Router lo phần áp dụng/reload.
     */
    static syncViewContext(context: string, revision: string): Promise<void> {
        const key = context + '@' + revision;
        let pending = HttpService.contextSyncs.get(key);
        if (pending) return pending;
        pending = (async () => {
            const base = (window as any).APP_CONFIGS?.view?.contextEndpoint ?? '/_saola/context/';
            const response = await fetch(base + encodeURIComponent(context) + '?r=' + encodeURIComponent(revision), {
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
            });
            if (!response.ok) throw new Error(`View context ${context}: HTTP ${response.status}`);
            const state = await response.json();
            if (state?.context !== context || (window as any).APP_CONFIGS?.view?.revision === state.revision) return;
            window.dispatchEvent(new CustomEvent('saola:view-context', { detail: { ...state, changed: true } }));
        })().catch(error => {
            // Lần sau gặp lại revision này thì thử lại.
            HttpService.contextSyncs.delete(key);
            console.warn('[Http] Không đồng bộ được view context:', error);
        });
        HttpService.contextSyncs.set(key, pending);
        return pending;
    }

    /**
     * `X-Saola-Language-Revision: scope;vi=7` — catalog đang giữ đã cũ. Tải bản mới
     * qua mẫu URL từ điển (`APP_CONFIGS.i18n.dictionary`); không có mẫu thì chỉ
     * phát `saola:language-stale` để ứng dụng tự xử lý.
     */
    static syncLanguage(header: string): Promise<void> {
        let pending = HttpService.languageSyncs.get(header);
        if (pending) return pending;
        pending = (async () => {
            const [scope, ...parts] = header.split(';');
            const locales = parts.map(part => part.split('=')[0]).filter(Boolean);
            const helper: any = app.has('Helper') ? app('Helper') : null;
            const pattern = (window as any).APP_CONFIGS?.i18n?.dictionary;
            if (!helper || helper.getLanguageScope?.() !== scope || typeof pattern !== 'string' || !pattern.includes('_locale_')) {
                window.dispatchEvent(new CustomEvent('saola:language-stale', { detail: { scope, locales } }));
                return;
            }
            for (const locale of locales) {
                await helper.loadLanguage(locale, async (code: string) => {
                    const url = new URL(pattern.replace('_locale_', encodeURIComponent(code)), window.location.origin);
                    if (url.origin !== window.location.origin) throw new Error('Language dictionary must use the current origin.');
                    const response = await fetch(url.pathname + url.search, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
                    if (!response.ok) throw new Error(`Language ${code}: HTTP ${response.status}`);
                    return response.json();
                });
            }
        })().catch(error => {
            HttpService.languageSyncs.delete(header);
            console.warn('[Http] Không tải được từ điển:', error);
        });
        HttpService.languageSyncs.set(header, pending);
        return pending;
    }

    // ─── Convenience ────────────────────────────────────────────

    get<T = any>(url: string, params?: any, options?: HttpRequestConfig) {
        return this.request<T>('GET', url, params, options);
    }

    post<T = any>(url: string, data?: any, options?: HttpRequestConfig) {
        return this.request<T>('POST', url, data, options);
    }

    put<T = any>(url: string, data?: any, options?: HttpRequestConfig) {
        return this.request<T>('PUT', url, data, options);
    }

    patch<T = any>(url: string, data?: any, options?: HttpRequestConfig) {
        return this.request<T>('PATCH', url, data, options);
    }

    delete<T = any>(url: string, options?: HttpRequestConfig) {
        return this.request<T>('DELETE', url, null, options);
    }

    /**
     * Gửi tệp trong kho của app (`name` mà `App.Native.pickFile`/`pickImage`/`capture` trả về) kèm các trường chữ.
     * Cùng chữ ký trên iOS và Android.
     */
    async upload<T = any>(url: string, field: string, name: string, fields: Record<string, unknown> = {}, options?: HttpRequestConfig) {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) if (value !== null && value !== undefined) form.append(key, String(value));
        form.append(field, await app<NativeService>('Native').blob(name), name);
        // hai tệp gửi cùng một URL không được hủy nhau
        return this.request<T>('POST', url, form, { timeout: 120000, dedupe: 'parallel', ...options });
    }

    // ─── Cancellation ───────────────────────────────────────────

    /** Cancel all pending requests */
    cancelAll(): void {
        for (const controller of this.activeRequests) controller.abort();
        for (const controller of this.streams.values()) controller.abort();
        this.streams.clear();
        this.pending.clear();
    }

    /** Cancel a specific pending request */
    cancel(url: string, method: string = 'GET'): void {
        this.cancelKey(this.resolveUrl(url).toString(), method);
    }

    /** Cancel a logical requestKey (all parallel requests in the group). */
    cancelKey(identity: string, method: string = 'GET'): void {
        const key = `${method.toUpperCase()}:${identity}`;
        for (const controller of this.pending.get(key) ?? []) controller.abort();
        this.pending.delete(key);
    }

    private resolveUrl(url: string): URL {
        const full = /^(https?:)?\/\//i.test(url) ? url : `${this.baseUrl}${url}`;
        const resolved = new URL(full, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
        resolved.hash = ''; // fragments are never sent to the server
        return resolved;
    }

    /** Destroy — cancel all + clear interceptors */
    destroy(): void {
        this.cancelAll();
        this.interceptors = [];
    }
}
