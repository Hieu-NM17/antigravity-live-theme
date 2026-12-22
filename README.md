# Live Theme Studio (`live-theme`)

Plugin gắn hình nền động **`.webp`** (`<= 4 MiB`, chuyển đổi từ `.mp4` / `.webm`) và **`.svg` động** (`<= 512 KiB`) cho màn hình **Home** và khung **Chat** của Antigravity, hỗ trợ song song cả **Dark & Light** với bảng màu tự động trích xuất từ video/ảnh đạt chuẩn tương phản WCAG AA/AAA.

## Cài đặt nhanh (khi chưa có plugin)

**Yêu cầu:** `git` và **Node.js** (không cần cài thêm gói npm nào).

### Windows (PowerShell)
```powershell
git clone https://github.com/Hieu-NM17/antigravity-live-theme.git "$HOME\.gemini\config\plugins\live-theme"
```

### macOS / Linux (Terminal)
```bash
git clone https://github.com/Hieu-NM17/antigravity-live-theme.git "$HOME/.gemini/config/plugins/live-theme"
```

> **Lưu ý:** Sau khi clone, vào **Customizations > Plugins** trong Antigravity để kiểm tra plugin **Live Theme Studio** đã được bật (nếu chưa thấy, khởi động lại Antigravity).
>
> **Cập nhật phiên bản mới:**
> ```powershell
> git -C "$HOME\.gemini\config\plugins\live-theme" pull
> ```

## 3 cách sử dụng nhanh

### Cách 1: Giao diện kéo-thả trực quan (Live Theme Studio Web UI)
Chạy đúp file `tools\Open-Studio.bat` (hoặc chạy lệnh bên dưới trong PowerShell):
```powershell
node "$HOME\.gemini\config\plugins\live-theme\tools\studio-server.mjs"
```
- Kéo thả file `.webp` động hoặc `.svg` vào khung tải lên.
- Tự động hút bảng màu chủ đạo, xem trước trực tiếp màn hình Home & khung Chat ở cả chế độ **Dark** và **Light**.
- Tuỳ chỉnh độ mờ (`Home Opacity`, `Chat Opacity`), chọn vị trí (`Cả Home & Chat`, `Chỉ Home`, `Chỉ Chat`) và bấm **Lưu Theme vào Antigravity**.

### Cách 2: Nhắn trực tiếp trong khung Chat Antigravity
Nhờ `skills/live-theme/SKILL.md` tích hợp sẵn trong plugin, bạn chỉ cần nhắn trong chat:
- *"Gắn file `D:\Wallpapers\rain.webp` làm theme động cho cả Home và Chat"*
- *"Tạo theme SVG động kiểu cyber-grid tông màu tím hồng cho cả Dark và Light"*
- *"Mở giao diện Live Theme Studio"*

### Cách 3: Dòng lệnh CLI (Zero-dependency)
```powershell
# Gắn file .webp hoặc .svg (tự động trích màu từ nhiều khung hình và sinh cả Dark + Light)
node "$HOME\.gemini\config\plugins\live-theme\tools\live-theme-cli.mjs" apply --file "D:\video.webp" --label "Live Rain" --surfaces both --modes both

# Tạo theme SVG động mới (aurora | cyber-grid | particles)
node "$HOME\.gemini\config\plugins\live-theme\tools\live-theme-cli.mjs" generate-svg --style cyber-grid --primary "#ec4899" --label "Live Synthwave"

# Kiểm tra hợp lệ & độ tương phản chữ WCAG
node "$HOME\.gemini\config\plugins\live-theme\tools\live-theme-cli.mjs" validate
```

## Cách kích hoạt Theme trong Antigravity
1. Vào **Customizations > Plugins > Live Theme Studio** (hoặc **Settings > Appearance > Preset**).
2. Bấm **Apply** trên preset bạn muốn dùng (khi chuyển đổi chế độ giao diện giữa Dark và Light, preset sẽ tự động đổi theo cặp màu Dark/Light tương ứng).
