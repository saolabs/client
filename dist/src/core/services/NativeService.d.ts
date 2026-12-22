/**
 * `App.Native.*` trên trình duyệt (và webview của Tauri/Electron): cùng tên, cùng dạng kết quả với runtime native,
 * để một tệp `.sao` chạy được ở mọi nơi. Lời gọi nào cũng trả `{ ok, error, ... }`, không ném lỗi.
 *
 * Phần lớn Web API chỉ có ở "secure context" (https hoặc localhost) và một số chỉ có ở vài trình duyệt;
 * thiếu thì kết quả là `ok: false` kèm lý do.
 */
export type NativeResult = {
    ok: boolean;
    error: string;
    [key: string]: any;
};
export declare class NativeService {
    private database;
    /** `blob:` URL đang phát ra cho từng tệp, để `<img src>` dùng được và thu hồi khi tệp đổi. */
    private readonly urls;
    private recording;
    private light;
    private awake;
    private store;
    private url;
    private forget;
    private save;
    private load;
    /** Nội dung một tệp trong kho; ném lỗi khi không có (`App.Http.upload` dùng). */
    blob(name: string): Promise<Blob>;
    writeFile(name: string, text: string): Promise<NativeResult>;
    readFile(name: string): Promise<NativeResult>;
    deleteFile(name: string): Promise<NativeResult>;
    listFiles(): Promise<NativeResult>;
    info(): Promise<NativeResult>;
    status(): Promise<NativeResult>;
    notify(title: string, body: string, seconds?: number): Promise<NativeResult>;
    /** Chờ `ms` mili giây. Cùng tên trên iOS/Android, nên mã dùng chung không cần `setTimeout`. */
    sleep(ms: number): Promise<NativeResult>;
    vibrate(): Promise<NativeResult>;
    speak(text: string): Promise<NativeResult>;
    keepAwake(on: boolean): Promise<NativeResult>;
    motion(): Promise<NativeResult>;
    torch(on: boolean): Promise<NativeResult>;
    location(): Promise<NativeResult>;
    /**
     * Xác nhận người đang ngồi trước máy bằng passkey của nền tảng (Touch ID, Windows Hello, vân tay).
     * Chỉ kiểm tại chỗ, không có server đối chiếu chữ ký: đừng dùng làm ranh giới bảo mật.
     */
    authenticate(reason: string): Promise<NativeResult>;
    copy(text: string): Promise<NativeResult>;
    paste(): Promise<NativeResult>;
    share(text: string): Promise<NativeResult>;
    openUrl(address: string): Promise<NativeResult>;
    pickContact(): Promise<NativeResult>;
    private choose;
    pickImage(): Promise<NativeResult>;
    pickFile(): Promise<NativeResult>;
    private media;
    /** Khung ngắm phủ toàn trang; `<dialog>` lo tiêu điểm và phím Esc. */
    private viewfinder;
    capture(): Promise<NativeResult>;
    startRecording(): Promise<NativeResult>;
    stopRecording(): Promise<NativeResult>;
    playAudio(name: string): Promise<NativeResult>;
}
//# sourceMappingURL=NativeService.d.ts.map