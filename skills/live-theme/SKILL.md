---
name: live-theme
description: >-
  Gắn hình nền động (.webp <= 4 MiB đã chuyển từ video .mp4/.webm, hoặc .svg
  động <= 512 KiB) làm UI theme cho màn hình Home và khung Chat của Antigravity.
  Tự động trích xuất bảng màu từ ảnh/video để sinh cả chế độ Dark & Light đạt
  chuẩn tương phản WCAG, hoặc mở giao diện Web cục bộ Live Theme Studio. Kích
  hoạt khi người dùng muốn gắn, đổi, tạo hoặc chỉnh độ mờ hình nền động / theme
  video / WebP / SVG động.
---

# Live Theme Studio (`live-theme`)

Skill này điều khiển plugin `live-theme` tại `~/.gemini/config/plugins/live-theme/` (`%USERPROFILE%\.gemini\config\plugins\live-theme\`), dùng Node.js thuần (zero-dependency) và bộ giải mã ảnh bản địa của Windows.

## Khả năng & Giới hạn định dạng của Antigravity

- **Định dạng được hỗ trợ:**
  - `.webp` (bao gồm **Animated WebP** chuyển đổi từ `.mp4`/`.webm`), `.png`, `.jpg`, `.jpeg`: dung lượng **`<= 4 MiB`**.
  - `.svg` (hỗ trợ animation bằng inline CSS `@keyframes` và `@media (prefers-reduced-motion: reduce)`): dung lượng **`<= 512 KiB`**, XML UTF-8 hợp lệ có `<svg xmlns="http://www.w3.org/2000/svg">` và **không có `<!DOCTYPE`**.
- **Không hỗ trợ trực tiếp:** `.mp4`, `.webm`, `.gif`. Nếu người dùng đưa file `.mp4`/`.webm`, hãy nhắc họ xuất sang `.webp` động `<= 4 MiB` (hoặc hỏi xác nhận trước nếu họ muốn dùng công cụ chuyển đổi).

## Các thao tác chính

Thư mục công cụ: `%USERPROFILE%\.gemini\config\plugins\live-theme\tools\`

### 1. Gắn file `.webp` / `.svg` có sẵn và tự động hút màu Dark + Light

Chạy `live-theme-cli.mjs apply` (lưu ý: vì lệnh cần ghi file vào `~/.gemini/config/plugins/live-theme/`, nếu chạy trong sandbox bị chặn quyền ghi `EPERM`, hãy chạy lệnh này với `BypassSandbox: true`, hoặc chạy `--dry-run` trong sandbox rồi ghi JSON bằng `write_file`):

```powershell
node "$HOME\.gemini\config\plugins\live-theme\tools\live-theme-cli.mjs" apply `
  --file "D:\duong-dan\background.webp" `
  --label "Live Anime Lofi" `
  --surfaces both `
  --modes both `
  --home-opacity-dark 0.85 `
  --chat-opacity-dark 0.24 `
  --home-opacity-light 0.74 `
  --chat-opacity-light 0.16
```

Tham số tuỳ chọn:
- `--light-file "<path>"`: dùng file nền riêng cho chế độ Light (mặc định dùng chung file `--file` và tự điều chỉnh bảng màu + opacity phù hợp cho Light).
- `--surfaces both|home|chat`: gắn cho cả Home & Chat (`both`), chỉ `home`, hoặc chỉ `chat`.
- `--modes both|dark|light`: tạo cả `dark` + `light` dưới cùng một `label` (tự động chuyển theo giao diện hệ thống/ứng dụng), hoặc chỉ 1 chế độ.
- `--primary "#rrggbb"`: ghi đè màu nhấn chính thay vì tự động trích xuất từ các khung hình của file `.webp`/`.svg`.
- `--rendering auto|pixelated`: chọn `pixelated` cho pixel-art.

### 2. Tạo theme `.svg` động mới theo phong cách & màu sắc

```powershell
node "$HOME\.gemini\config\plugins\live-theme\tools\live-theme-cli.mjs" generate-svg `
  --style aurora `
  --primary "#a855f7" `
  --label "Live Violet Aurora" `
  --surfaces both `
  --modes both
```

Các kiểu `--style` có sẵn: `aurora`, `cyber-grid`, `particles`.

### 3. Mở giao diện kéo-thả Web cục bộ (Live Theme Studio)

Khi người dùng muốn tự kéo-thả file `.webp`/`.svg`, xem trước trực tiếp khung Home/Chat ở cả Dark & Light và kéo thanh trượt `opacity`:
- Khởi chạy daemon ngoài sandbox (`BypassSandbox: true`, `IsDaemon: true`) để trình duyệt của người dùng truy cập được `http://127.0.0.1:4789`:

```powershell
node "$HOME\.gemini\config\plugins\live-theme\tools\studio-server.mjs"
```

Hoặc hướng dẫn người dùng mở trực tiếp file `Open-Studio.bat` trong thư mục `tools/`.

### 4. Kiểm tra chất lượng & Xoá preset

- Kiểm tra độ tương phản WCAG AA và dung lượng toàn bộ theme trong plugin:
  ```powershell
  node "$HOME\.gemini\config\plugins\live-theme\tools\live-theme-cli.mjs" validate
  ```
- **Quy tắc quan trọng:** Trước khi xoá bất kỳ preset theme hoặc file asset nào, **luôn hỏi xác nhận của người dùng**.

## Hướng dẫn người dùng áp dụng sau khi tạo/cập nhật

Antigravity tự động nhận diện thay đổi file theme nhưng không tự chuyển theme thay người dùng. Sau khi tạo/cập nhật xong, luôn gửi kèm liên kết:
- Mở trang plugin [Live Theme Studio](customization://live-theme), tìm thẻ theme trong mục **Themes** và bấm **Apply** (hoặc chọn trong **Settings > Appearance > Preset**).
