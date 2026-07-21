# Discord Quest Local

GUI chạy Discord Quest trên máy cá nhân. Token chỉ nằm trong RAM, server chỉ bind `127.0.0.1`, không telemetry và không tự nhận reward/captcha.

## Tải bản portable

Tải `Discord-Quest-Local.exe` trong mục **Releases**, mở file và dùng giao diện được mở tự động trong trình duyệt. Không cần cài Node.js hoặc npm.

Windows SmartScreen có thể cảnh báo vì file chưa được ký số. Chọn **More info** → **Run anyway** nếu bạn tải đúng từ release của repo này.

Xem [hướng dẫn lấy Discord token](TOKEN-GUIDE.md).

## Tính năng

- Hỗ trợ `WATCH_VIDEO`, `WATCH_VIDEO_ON_MOBILE` và `PLAY_ON_DESKTOP`.
- Xử lý tuần tự để giảm rate limit.
- Không gọi API nhận reward; quest hoàn thành được đánh dấu `COMPLETED` để nhận thủ công trong Discord.
- GUI graphite/violet, có progress, log trực tiếp, dừng phiên và reduced-motion.

## Chạy từ mã nguồn

Yêu cầu Node.js 18 trở lên:

```powershell
npm run gui
```

Hoặc double-click `GUI.cmd`. CLI cũ vẫn có thể chạy bằng `RUN.cmd`.

## Build file EXE

Build yêu cầu Node.js 24:

```powershell
npm install
npm test
npm run build:exe
```

File kết quả nằm tại `dist/Discord-Quest-Local.exe`. Build dùng Single Executable Application của Node.js; `esbuild` và `postject` chỉ là dependency lúc build.

## Giới hạn

Đây là tự động hóa bằng Discord user token, không phải Bot/OAuth2 API chính thức. Tài khoản có thể bị hạn chế hoặc khóa; API nội bộ của Discord có thể thay đổi bất kỳ lúc nào.
