# Triển khai BBG Nhân sự v1.13 trên VPS

## Kiến trúc

- Node.js chạy liên tục trong container `bbg`.
- SQLite nằm trong thư mục host `./du-lieu`, được mount vào `/app/du-lieu`.
- Caddy nhận HTTPS ở cổng 80/443 và reverse proxy tới Node.js.
- Caddy gắn header bí mật để backend nhận diện reverse proxy đáng tin cậy; chỉ dùng HTTPS.
- Không đưa `du-lieu`, `.env`, token hoặc khóa bí mật lên Git.

Vercel static output `web` **không** thay thế backend: nó chỉ phục vụ HTML/CSS/JS, trong khi ứng dụng cần API, SQLite và tác vụ đồng bộ chạy nền. Dùng hướng dẫn này để chạy toàn bộ ứng dụng trên VPS.

## Yêu cầu VPS và tên miền

- Linux 64-bit.
- Docker Engine và Docker Compose plugin.
- Một tên miền phụ dành cho API, ví dụ `api.tenmien-cua-anh.vn`, có DNS A record trỏ đến IPv4 của VPS.
- Mở inbound TCP 80 và TCP 443. UDP 443 là tùy chọn cho HTTP/3.
- Frontend tiếp tục được phục vụ tại Vercel, ví dụ `https://nhansubbg.vercel.app`.


## Cài đặt lần đầu

1. Clone repository sau khi PR triển khai VPS được duyệt và hợp nhất.
2. Tạo cấu hình môi trường:

   ```bash
   cp .env.vps.example .env
   nano .env
   ```

3. Đặt `BBG_DOMAIN` thành tên miền thật và `BBG_ORIGIN` thành URL HTTPS tương ứng, ví dụ `https://nhansu.example.com`. Đặt `ACME_EMAIL` thành email quản trị.
4. Sinh bí mật riêng để Caddy xác thực với backend:

   ```bash
   openssl rand -hex 32
   ```

   Dán giá trị vừa sinh vào `BBG_PROXY_SECRET` trong file `.env`. Không dùng lại mật khẩu hoặc token Meta/POSCake.
5. Tạo thư mục dữ liệu và cấp quyền ghi cho user `node` trong container (UID/GID 1000):

   ```bash
   mkdir -p du-lieu
   sudo chown -R 1000:1000 du-lieu
   chmod 700 du-lieu
   ```

6. Khởi chạy:

   ```bash
   docker compose up -d --build
   docker compose logs -f bbg
   ```

7. Mở `https://<BBG_DOMAIN>`. Nếu chưa có database, tạo tài khoản chủ lần đầu. Sau đó kiểm tra đăng nhập, các mục cài đặt và API.

## Kết nối Vercel frontend với VPS backend

Vercel phục vụ nội dung tĩnh từ `web/` và chạy một function proxy nhỏ cho các URL `/api/*`. Function chuyển tiếp yêu cầu tới VPS bằng HTTPS; Node.js, SQLite và tiến trình đồng bộ vẫn chạy liên tục trên VPS.

Sau khi VPS đã chạy và API domain hoạt động:

1. Trong Vercel Project Settings → Environment Variables, thêm:
   - `BBG_API_ORIGIN` = `https://api.tenmien-cua-anh.vn` (không có dấu / ở cuối).
   - `BBG_PROXY_SECRET` = đúng giá trị `BBG_PROXY_SECRET` đã đặt trong file `.env` trên VPS.
2. Chọn môi trường Production (và Preview nếu muốn thử các preview deployment). Không đưa giá trị secret vào code hoặc GitHub.
3. Trong Settings → Build and Deployment:
   - Framework Preset: Other.
   - Root Directory: repository root (`.`), không chọn `web` vì function proxy nằm ở thư mục `api/`.
   - Build Command: để trống.
   - Output Directory: `web` (đã khai báo trong `vercel.json`).
4. Merge nhánh triển khai đã review vào nhánh Production Branch của Vercel (thường là `main`) hoặc triển khai Preview để thử trước.
5. Redeploy sau khi thêm Environment Variables. Kiểm tra `/api/boot` trả JSON phiên bản BBG thay vì 503/502, rồi thử đăng nhập và xem bảng.

Nếu chưa có VPS hoặc chưa cấu hình `BBG_API_ORIGIN` và `BBG_PROXY_SECRET`, trang tĩnh vẫn có thể tải nhưng các API trả 503. Đây chưa phải bản BBG dùng thật.

Cấu hình proxy chỉ cho phép Backend nhận request mang header bí mật do Vercel function thêm. Caddy từ chối request trực tiếp thiếu header này. Không bật cache cho các API có phiên đăng nhập hoặc dữ liệu nhân sự.

## Chuyển dữ liệu từ máy local

Không commit hoặc upload thư mục `du-lieu` lên GitHub. Đây là thư mục chứa database, khóa mã hóa, thông tin người dùng và token đã mã hóa.

1. **Thu hồi/đổi các thông tin kết nối đã từng được lưu trong repository công khai** trước khi đưa hệ thống lên Internet: token Meta, key POSCake và mật khẩu người dùng BBG. Xem mục Sự cố lộ dữ liệu bên dưới.
2. Dừng ứng dụng local trước khi sao lưu để SQLite WAL được ghi ổn định.
3. Sao chép nguyên thư mục `du-lieu` từ máy local sang thư mục dự án trên VPS qua SFTP/SCP. Giữ nguyên cả `bbg-nhan-su.db` và `khoa-bi-mat`. Không chỉ sao chép riêng file DB.
4. Trên VPS, dừng container trước khi thay dữ liệu: `docker compose stop bbg`.
5. Sao chép dữ liệu, đặt quyền `sudo chown -R 1000:1000 du-lieu && chmod 700 du-lieu`, rồi chạy `docker compose up -d bbg`.
6. Đăng nhập và đối chiếu nhân sự, tài khoản Meta, POSCake và số liệu trước khi cho nhân viên dùng.

Không chạy đồng thời hai bản ứng dụng cùng ghi vào một bản sao database; đồng bộ hai chiều không được hỗ trợ.

## Cập nhật ứng dụng

Sao lưu `du-lieu` trước mỗi lần cập nhật, sau đó:

```bash
git pull
docker compose up -d --build
docker compose logs --tail=100 bbg
```

## Sao lưu

Dừng container trước khi tạo bản sao nhất quán của thư mục dữ liệu:

```bash
docker compose stop bbg
tar -czf bbg-du-lieu-$(date +%F-%H%M).tar.gz du-lieu
docker compose start bbg
```

Lưu bản sao lưu ở nơi riêng, mã hóa và giới hạn người được truy cập.

## Sự cố lộ dữ liệu GitHub cần xử lý

Bản repository công khai trước khi có nhánh sửa đã chứa `du-lieu/bbg-nhan-su.db`, các file SQLite WAL/SHM và `du-lieu/khoa-bi-mat`. Do file database chứa token đã mã hóa còn file khóa cũng từng được công khai, cần coi các token Meta/POSCake và dữ liệu trong database là đã bị lộ.

- Chuyển repository sang Private ngay trong GitHub Settings.
- Thu hồi token Meta và cấp token mới; thay POSCake API key.
- Đổi mật khẩu các tài khoản BBG, đặc biệt tài khoản chủ.
- Nhánh triển khai này xóa dữ liệu khỏi snapshot hiện tại và thêm `.gitignore`, nhưng **không xóa blob khỏi lịch sử commit cũ**. Cần làm sạch lịch sử Git bằng `git filter-repo` và force-push theo quy trình có sao lưu; thông báo cho cộng tác viên clone lại repository sau khi hoàn tất.
- Việc xóa file ở commit mới không thay thế các bước thu hồi token và làm sạch lịch sử.

## Lưu ý vận hành và bảo mật

- Không mở cổng 8092 ra Internet; chỉ Caddy được truy cập backend trong Docker network.
- Không đưa file `.env`, `du-lieu/`, token Meta, key POSCake hay `khoa-bi-mat` lên GitHub.
- Bật 2FA cho GitHub, nhà cung cấp VPS và các tài khoản Meta/POSCake liên quan.
- Kiểm tra đăng nhập, API, đồng bộ và dữ liệu sau khi triển khai.
- Không bật chế độ truy cập từ xa bằng Cloudflare Tunnel trên VPS nếu đã dùng domain + HTTPS qua Caddy, trừ khi có nhu cầu riêng.
