# Cách lấy Discord token

> Token có toàn quyền với tài khoản. Không gửi cho người khác, không dán vào website lạ và không cài extension “lấy token”. Quest Deck chỉ giữ token trong RAM của máy.

## Chrome hoặc Edge

1. Mở [Discord Web](https://discord.com/app) và đăng nhập.
2. Nhấn `F12` để mở Developer Tools.
3. Chọn tab **Network**, bật bộ lọc **Fetch/XHR**, rồi tải lại trang bằng `Ctrl+R`.
4. Gõ `api/` vào ô Filter và chọn một request tới `discord.com/api/`, ví dụ `users/@me`, `quests/@me` hoặc `science`.
5. Trong tab **Headers**, tìm phần **Request Headers** → `authorization`.
6. Copy phần giá trị của `authorization` rồi dán vào cửa sổ **Connect to Discord** của Quest Deck.

Nếu DevTools không hiện trực tiếp giá trị, nhấp phải request → **Copy** → **Copy as cURL**, dán tạm vào Notepad và lấy nội dung sau header `authorization:`. Không lấy cookie và không gửi đoạn cURL cho người khác.

## Sau khi dùng

- Đóng cửa sổ console của Quest Deck để xóa token khỏi RAM.
- Nhận reward thủ công trong Discord vì bước này có captcha.
- Đăng xuất mọi thiết bị hoặc đổi mật khẩu nếu nghi token đã bị lộ.

Discord user token không phải Bot/OAuth2 API chính thức. Tự động hóa tài khoản có thể bị giới hạn và API nội bộ có thể thay đổi.
