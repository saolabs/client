export interface HttpRequestConfig extends RequestInit {
    headers?: Record<string, string>;
    timeout?: number;
    dedupe?: 'cancel-previous' | 'parallel';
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
export interface HttpServiceInterface {
    setBaseUrl(url: string): this;
    setTimeout(ms: number): this;
    setDefaultHeaders(headers: Record<string, string>): this;
    setHeader(name: string, value: string): this;
    removeHeader(name: string): this;
    /** Add interceptor. Returns unregister function. */
    addInterceptor(interceptor: HttpInterceptor): () => void;
    request<T = any>(method: string, url: string, data?: any, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    get<T = any>(url: string, params?: any, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    post<T = any>(url: string, data?: any, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    put<T = any>(url: string, data?: any, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    patch<T = any>(url: string, data?: any, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    delete<T = any>(url: string, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    /** Gửi tệp trong kho của app (`name` mà `App.Native.pickFile` trả về) kèm các trường chữ. */
    upload<T = any>(url: string, field: string, name: string, fields?: Record<string, unknown>, options?: HttpRequestConfig): Promise<HttpResponse<T>>;
    /** Nghe SSE: mỗi dòng `data:` là một JSON đưa cho `show`. Gửi Bearer hay cookie tuỳ phiên, tự nối lại. Trả về hàm dừng. */
    listen<T = any>(url: string, show: (data: T) => void): () => void;
    /** Cancel all pending requests */
    cancelAll(): void;
    /** Cancel a specific pending request */
    cancel(url: string, method?: string): void;
    cancelKey(identity: string, method?: string): void;
    /** Destroy — cancel all + clear interceptors */
    destroy(): void;
}
//# sourceMappingURL=HttpServiceInterface.d.ts.map