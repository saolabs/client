/**
 * `App.Native.*` trên trình duyệt (và webview của Tauri/Electron): cùng tên, cùng dạng kết quả với runtime native,
 * để một tệp `.sao` chạy được ở mọi nơi. Lời gọi nào cũng trả `{ ok, error, ... }`, không ném lỗi.
 *
 * Phần lớn Web API chỉ có ở "secure context" (https hoặc localhost) và một số chỉ có ở vài trình duyệt;
 * thiếu thì kết quả là `ok: false` kèm lý do.
 */

export type NativeResult = { ok: boolean; error: string; [key: string]: any };

type Extra = Record<string, unknown>;

/** Lỗi đã có câu chữ cho người dùng. */
function fail(message: string): never {
    throw new Error(message);
}

const MESSAGES: Record<string, string> = {
    NotAllowedError: 'Chưa được phép, hoặc đã hủy.',
    AbortError: 'Đã hủy.',
    NotFoundError: 'Không tìm thấy thiết bị hoặc tệp.',
};

async function reply(run: () => Promise<Extra | void> | Extra | void): Promise<NativeResult> {
    try {
        return { ok: true, error: '', ...(await run()) };
    } catch (error) {
        const { name, message } = error as Error;
        return { ok: false, error: MESSAGES[name] ?? message ?? String(error) };
    }
}

/** Chỉ nhận tên tệp trơn, giống runtime native. */
function plain(name: string): string {
    const value = String(name ?? '');
    if (!value || value === '.' || value === '..' || /[\/\\:]/.test(value)) fail('Tên tệp không hợp lệ.');
    return value;
}

const stamp = (prefix: string, extension: string) => `${prefix}-${Math.floor(Date.now() / 1000)}.${extension}`;

interface StoredFile { name: string; blob: Blob }

export class NativeService {
    private database: Promise<IDBDatabase> | null = null;
    /** `blob:` URL đang phát ra cho từng tệp, để `<img src>` dùng được và thu hồi khi tệp đổi. */
    private readonly urls = new Map<string, string>();
    private recording: { name: string; recorder: MediaRecorder; chunks: Blob[]; started: number } | null = null;
    private light: MediaStream | null = null;
    private awake: { release(): Promise<void> } | null = null;

    // ───── tệp (IndexedDB) ─────

    private async store<T>(mode: IDBTransactionMode, run: (files: IDBObjectStore) => IDBRequest): Promise<T> {
        if (typeof indexedDB === 'undefined') fail('Trình duyệt này không lưu được tệp.');
        this.database ??= new Promise((resolve, reject) => {
            const open = indexedDB.open('saola-native', 1);
            open.onupgradeneeded = () => open.result.createObjectStore('files', { keyPath: 'name' });
            open.onsuccess = () => resolve(open.result);
            open.onerror = () => reject(open.error);
        });
        const database = await this.database;
        return new Promise((resolve, reject) => {
            const transaction = database.transaction('files', mode);
            const request = run(transaction.objectStore('files'));
            transaction.oncomplete = () => resolve(request.result as T);
            transaction.onabort = transaction.onerror = () => reject(transaction.error ?? request.error);
        });
    }

    private url(file: StoredFile): string {
        let url = this.urls.get(file.name);
        if (!url) this.urls.set(file.name, url = URL.createObjectURL(file.blob));
        return url;
    }

    private forget(name: string): void {
        const url = this.urls.get(name);
        if (url) URL.revokeObjectURL(url);
        this.urls.delete(name);
    }

    private async save(name: string, blob: Blob): Promise<{ name: string; path: string }> {
        await this.store('readwrite', files => files.put({ name: plain(name), blob }));
        this.forget(name);
        return { name, path: this.url({ name, blob }) };
    }

    private async load(name: string): Promise<StoredFile> {
        const file = await this.store<StoredFile | undefined>('readonly', files => files.get(plain(name)));
        return file ?? fail('Không có tệp này.');
    }

    /** Nội dung một tệp trong kho; ném lỗi khi không có (`App.Http.upload` dùng). */
    async blob(name: string): Promise<Blob> {
        return (await this.load(name)).blob;
    }

    writeFile(name: string, text: string): Promise<NativeResult> {
        return reply(async () => { await this.save(plain(name), new Blob([String(text)], { type: 'text/plain' })); });
    }

    readFile(name: string): Promise<NativeResult> {
        return reply(async () => ({ text: await (await this.load(name)).blob.text() }));
    }

    deleteFile(name: string): Promise<NativeResult> {
        return reply(async () => {
            await this.load(name);
            await this.store('readwrite', files => files.delete(name));
            this.forget(name);
        });
    }

    listFiles(): Promise<NativeResult> {
        return reply(async () => {
            const stored = await this.store<StoredFile[]>('readonly', files => files.getAll());
            return {
                files: stored.map(file => ({
                    name: file.name,
                    size: file.blob.size,
                    audio: /\.(m4a|webm|ogg|wav)$/i.test(file.name),
                    image: /\.(jpe?g|png|gif|webp|heic)$/i.test(file.name),
                    path: this.url(file),
                })),
            };
        });
    }

    // ───── máy ─────

    info(): Promise<NativeResult> {
        return reply(() => {
            const agent = navigator.userAgent;
            const [, browser = 'Browser', version = ''] = agent.match(/(Edg|OPR|Firefox|CriOS|Chrome)\/(\d+)/)
                ?? agent.match(/Version\/()(\d+).*Safari/) ?? [];
            const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', CriOS: 'Chrome', '': 'Safari' };
            return { platform: 'Web', version, model: names[browser] ?? browser, uuid: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, today: new Date().toLocaleDateString('en-CA') };
        });
    }

    status(): Promise<NativeResult> {
        return reply(async () => {
            const device = navigator as any;
            const battery = await device.getBattery?.().catch(() => null);
            return {
                network: navigator.onLine ? device.connection?.type ?? 'connected' : 'none',
                battery: battery ? Math.round(battery.level * 100) : -1,
                charging: !!battery?.charging,
            };
        });
    }

    notify(title: string, body: string, seconds = 0): Promise<NativeResult> {
        return reply(async () => {
            if (typeof Notification === 'undefined') fail('Trình duyệt này không có thông báo.');
            if (await Notification.requestPermission() !== 'granted') fail('Chưa được phép gửi thông báo.');
            // ponytail: hẹn giờ chỉ chạy khi tab còn mở; muốn nổ khi đã đóng thì cần service worker + push
            const show = () => new Notification(String(title), { body: String(body) });
            if (Number(seconds) > 0) setTimeout(show, Number(seconds) * 1000);
            else show();
        });
    }

    /** Chờ `ms` mili giây. Cùng tên trên iOS/Android, nên mã dùng chung không cần `setTimeout`. */
    sleep(ms: number): Promise<NativeResult> {
        return reply(() => new Promise<void>((done) => setTimeout(done, ms)));
    }

    vibrate(): Promise<NativeResult> {
        return reply(() => { if (!navigator.vibrate?.(200)) fail('Máy này không rung được.'); });
    }

    speak(text: string): Promise<NativeResult> {
        return reply(() => {
            if (typeof speechSynthesis === 'undefined') fail('Trình duyệt này không đọc được chữ.');
            const utterance = new SpeechSynthesisUtterance(String(text));
            utterance.lang = 'vi-VN';
            speechSynthesis.cancel();
            speechSynthesis.speak(utterance);
        });
    }

    keepAwake(on: boolean): Promise<NativeResult> {
        return reply(async () => {
            await this.awake?.release();
            this.awake = null;
            if (!on) return;
            const lock = (navigator as any).wakeLock;
            if (!lock) fail('Trình duyệt này không giữ sáng màn hình được.');
            // ponytail: trình duyệt tự nhả khi tab bị ẩn; cần giữ lại thì xin lại ở `visibilitychange`
            this.awake = await lock.request('screen');
        });
    }

    motion(): Promise<NativeResult> {
        return reply(async () => {
            const Motion = (globalThis as any).DeviceMotionEvent;
            if (!Motion) fail('Máy này không có cảm biến gia tốc.');
            if (Motion.requestPermission && await Motion.requestPermission() !== 'granted') fail('Chưa được phép đọc cảm biến.');
            // ponytail: trả nguyên số của trình duyệt (Safari iOS ngược dấu so với Android)
            return new Promise<Extra>((resolve, reject) => {
                const done = () => { clearTimeout(timer); removeEventListener('devicemotion', read); };
                const read = (event: any) => {
                    const a = event.accelerationIncludingGravity;
                    if (a?.x == null) return;
                    done();
                    const round = (value: number) => Math.round(value * 100) / 100;
                    resolve({ x: round(a.x), y: round(a.y), z: round(a.z) });
                };
                const timer = setTimeout(() => { done(); reject(new Error('Máy này không có cảm biến gia tốc.')); }, 1000);
                addEventListener('devicemotion', read);
            });
        });
    }

    torch(on: boolean): Promise<NativeResult> {
        return reply(async () => {
            this.light?.getTracks().forEach(track => track.stop());
            this.light = null;
            if (!on) return;
            const stream = await this.media({ video: { facingMode: 'environment' } });
            const [track] = stream.getVideoTracks();
            if (!(track?.getCapabilities?.() as any)?.torch) {
                stream.getTracks().forEach(item => item.stop());
                fail('Máy này không có đèn pin.');
            }
            await track.applyConstraints({ advanced: [{ torch: true } as any] });
            this.light = stream;
        });
    }

    location(): Promise<NativeResult> {
        return reply(() => new Promise<Extra>((resolve, reject) => {
            if (!navigator.geolocation) fail('Trình duyệt này không có định vị.');
            navigator.geolocation.getCurrentPosition(
                ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: Math.round(coords.accuracy) }),
                error => reject(new Error(error.code === 1 ? 'Chưa được phép dùng vị trí.' : 'Chưa xác định được vị trí.')),
                { enableHighAccuracy: true, timeout: 15_000 },
            );
        }));
    }

    /**
     * Xác nhận người đang ngồi trước máy bằng passkey của nền tảng (Touch ID, Windows Hello, vân tay).
     * Chỉ kiểm tại chỗ, không có server đối chiếu chữ ký: đừng dùng làm ranh giới bảo mật.
     */
    authenticate(reason: string): Promise<NativeResult> {
        return reply(async () => {
            const Credential = (globalThis as any).PublicKeyCredential;
            if (!await Credential?.isUserVerifyingPlatformAuthenticatorAvailable?.()) fail('Trình duyệt hoặc máy này không có xác thực sinh trắc.');
            const challenge = crypto.getRandomValues(new Uint8Array(32));
            const key = 'saola.native.passkey';
            const saved = localStorage.getItem(key);
            if (saved) {
                const id = Uint8Array.from(atob(saved), c => c.charCodeAt(0));
                try {
                    await navigator.credentials.get({ publicKey: { challenge, userVerification: 'required', allowCredentials: [{ type: 'public-key', id }] } });
                } catch (error) {
                    localStorage.removeItem(key); // passkey có thể đã bị xoá: lần sau tạo lại
                    throw error;
                }
                return;
            }
            const made = await navigator.credentials.create({
                publicKey: {
                    challenge,
                    rp: { name: document.title || location.hostname },
                    // id cố định: tạo lại thì thay passkey cũ, không chất đống
                    user: { id: new TextEncoder().encode('saola-native'), name: String(reason), displayName: String(reason) },
                    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
                    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
                },
            }) as any;
            localStorage.setItem(key, btoa(String.fromCharCode(...new Uint8Array(made.rawId))));
        });
    }

    // ───── bộ nhớ tạm, chia sẻ, liên kết ─────

    copy(text: string): Promise<NativeResult> {
        return reply(async () => {
            if (!navigator.clipboard) fail('Trình duyệt chỉ cho chép khi trang chạy trên https hoặc localhost.');
            await navigator.clipboard.writeText(String(text));
        });
    }

    paste(): Promise<NativeResult> {
        return reply(async () => {
            if (!navigator.clipboard?.readText) fail('Trình duyệt này không cho đọc bộ nhớ tạm.');
            return { text: await navigator.clipboard.readText() };
        });
    }

    share(text: string): Promise<NativeResult> {
        return reply(async () => {
            if (!navigator.share) fail('Trình duyệt này không có bảng chia sẻ.');
            await navigator.share({ text: String(text) });
        });
    }

    openUrl(address: string): Promise<NativeResult> {
        return reply(() => {
            // chỉ các scheme vô hại: chuỗi từ script không được chạy `javascript:` hay mở tệp
            if (!/^(https?:\/\/|mailto:|tel:)/i.test(String(address))) fail('Chỉ mở được liên kết http, https, mailto, tel.');
            const link = document.createElement('a');
            link.href = String(address);
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            document.body.append(link); // vỏ Tauri (saola-tauri) bắt cú bấm nổi lên tới window để mở trình duyệt
            link.click();
            link.remove();
        });
    }

    pickContact(): Promise<NativeResult> {
        return reply(async () => {
            const contacts = (navigator as any).contacts;
            if (!contacts?.select) fail('Trình duyệt này không chọn được liên hệ (hiện chỉ Chrome trên Android).');
            const [contact] = await contacts.select(['name', 'tel'], { multiple: false });
            if (!contact) fail('Đã hủy.');
            return { name: contact.name?.[0] ?? '', phone: contact.tel?.[0] ?? '' };
        });
    }

    // ───── tệp của người dùng ─────

    private choose(accept: string): Promise<File> {
        return new Promise((resolve, reject) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = accept;
            input.onchange = () => input.files?.[0] ? resolve(input.files[0]) : reject(new Error('Đã hủy.'));
            input.addEventListener('cancel', () => reject(new Error('Đã hủy.')));
            input.click();
        });
    }

    pickImage(): Promise<NativeResult> {
        return reply(async () => {
            const file = await this.choose('image/*');
            return this.save(file.name, file);
        });
    }

    pickFile(): Promise<NativeResult> {
        return reply(async () => {
            const file = await this.choose('');
            await this.save(file.name, file);
            return { name: file.name, size: file.size };
        });
    }

    // ───── camera, micro ─────

    private media(constraints: MediaStreamConstraints): Promise<MediaStream> {
        if (!navigator.mediaDevices?.getUserMedia) fail('Trình duyệt chỉ cho dùng camera/micro trên https hoặc localhost.');
        return navigator.mediaDevices.getUserMedia(constraints);
    }

    /** Khung ngắm phủ toàn trang; `<dialog>` lo tiêu điểm và phím Esc. */
    private viewfinder(stream: MediaStream): Promise<Blob> {
        const dialog = document.createElement('dialog');
        dialog.setAttribute('aria-label', 'Chụp ảnh');
        dialog.style.cssText = 'border:0;border-radius:16px;padding:12px;max-width:min(92vw,640px);background:#000';
        const video = document.createElement('video');
        video.autoplay = video.muted = video.playsInline = true;
        video.srcObject = stream;
        video.style.cssText = 'display:block;width:100%;max-height:70vh;border-radius:8px';
        const bar = document.createElement('div');
        bar.style.cssText = 'display:flex;gap:8px;margin-top:12px';
        const button = (label: string) => {
            const node = document.createElement('button');
            node.type = 'button';
            node.textContent = label;
            node.style.cssText = 'flex:1;min-height:44px;border:0;border-radius:10px;font:inherit;background:#fff;color:#111';
            bar.append(node);
            return node;
        };
        const cancel = button('Hủy');
        const shoot = button('Chụp');
        dialog.append(video, bar);
        document.body.append(dialog);
        return new Promise<Blob>((resolve, reject) => {
            dialog.onclose = () => reject(new Error('Đã hủy.'));
            cancel.onclick = () => dialog.close();
            shoot.onclick = () => {
                if (!video.videoWidth) return; // camera chưa trả khung hình
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                canvas.getContext('2d')!.drawImage(video, 0, 0);
                canvas.toBlob(blob => { blob ? resolve(blob) : reject(new Error('Không chụp được.')); dialog.close(); }, 'image/jpeg', 0.9);
            };
            dialog.showModal();
        }).finally(() => dialog.remove());
    }

    capture(): Promise<NativeResult> {
        return reply(async () => {
            const stream = await this.media({ video: { facingMode: 'environment' } });
            try {
                return await this.save(stamp('anh', 'jpg'), await this.viewfinder(stream));
            } finally {
                stream.getTracks().forEach(track => track.stop());
            }
        });
    }

    startRecording(): Promise<NativeResult> {
        return reply(async () => {
            if (this.recording) fail('Đang ghi âm rồi.');
            if (typeof MediaRecorder === 'undefined') fail('Trình duyệt này không ghi âm được.');
            const stream = await this.media({ audio: true });
            const recorder = new MediaRecorder(stream);
            const name = stamp('ghi-am', recorder.mimeType.includes('mp4') ? 'm4a' : recorder.mimeType.includes('ogg') ? 'ogg' : 'webm');
            const chunks: Blob[] = [];
            recorder.ondataavailable = event => chunks.push(event.data);
            recorder.start();
            this.recording = { name, recorder, chunks, started: Date.now() };
            return { name };
        });
    }

    stopRecording(): Promise<NativeResult> {
        return reply(async () => {
            const current = this.recording ?? fail('Chưa ghi âm.');
            this.recording = null;
            await new Promise(resolve => { current.recorder.onstop = resolve; current.recorder.stop(); });
            current.recorder.stream.getTracks().forEach(track => track.stop());
            await this.save(current.name, new Blob(current.chunks, { type: current.recorder.mimeType }));
            return { name: current.name, seconds: Math.round((Date.now() - current.started) / 1000) };
        });
    }

    playAudio(name: string): Promise<NativeResult> {
        return reply(async () => { await new Audio(this.url(await this.load(name))).play(); });
    }
}
