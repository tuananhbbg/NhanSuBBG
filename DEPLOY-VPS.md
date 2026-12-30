# Triển khai BBG Nhân sự v1.13 trên VPS

## Kiến trúc

- Node.js chạy liên tục trong container `bbg`.
- SQLite nằm trong thư mục host `./du-lieu`, được mount vào `/app/du-lieu`.
- Caddy nhận HTTPS ở cổng 80/443 và reverse proxy tới Node.js.
- Không đưa `du-lieu`, `.env`, token hoặc khóa bí mật lên Git.

Vercel static output `web` **không** thay thế backend: nó chỉ phục vụ HTML/CSS/JS, trong khi ứng dụng cần API, SQLite và tác vụ đồng bộ chạy nền. Dùng hướng dẫn này để chạy toàn bộ ứng dụng trên VPS.

## Yêu cầu VPS

- Linux 64-bit.
- Docker Engine và Docker Compose plugin.
- Tên miền có DNS A record trỏ đến IPv4 của VPS.
- Mở inbound TCP 80, TCP 443 và UDP 443 (HTTP/3 là tùy chọn).

## Cài đặt lần đầu

1. Clone repository hoặc tải source branch đã được duyệt lên VPS.
2. Tạo cấu hình môi trường:

   ```bash
   cp .env.vps.example .env
   nano .env
   ```

3. Đặt `BBG_DOMAIN` thành tên miền thật và `BBG_ORIGIN` thành URL HTTPS tương ứng, ví dụ `https://nhansu.example.com`. Email ACME có thể là email quản trị.
4. Tạo thư mục dữ liệu và cấp quyền ghi cho user `node` trong container (UID/GID 1000):

   ```bash
   mkdir -p du-lieu
   sudo chown -R 1000:1000 du-lieu
   chmod 700 du-lieu
   ```

5. Khởi chạy:

   ```bash
   docker compose up -d --build
   docker compose logs -f bbg
   ```

6. Mở `https://<BBG_DOMAIN>`. Lần đầu chưa có database sẽ tạo tài khoản chủ theo luồng setup của ứng dụng.

## Chuyển dữ liệu từ máy local

Không commit hoặc upload thư mục `du-lieu` lên GitHub. Đây là thư mục chứa database, khóa mã hóa và dữ liệu nhạy cảm.

1. Dừng ứng dụng local trước khi sao lưu để SQLite WAL được ghi ổn định.
2. Sao chép nguyên thư mục `du-lieu` từ máy local sang thư mục dự án trên VPS qua SFTP/SCP. Giữ nguyên cả `bbg-nhan-su.db` và `khoa-bi-mat`. Không chỉ sao chép riêng file DB.
3. Trên VPS, dừng container trước khi thay dữ liệu: `docker compose stop bbg`.
4. Sao chép dữ liệu, đặt quyền `sudo chown -R 1000:1000 du-lieu && chmod 700 du-lieu`, rồi chạy `docker compose up -d bbg`.
5. Đăng nhập và đối chiếu nhân sự, tài khoản Meta, POSCake và số liệu trước khi cho nhân viên dùng.

Không chạy đồng thời một bản local và một bản VPS trên cùng một bản sao database; đồng bộ hai chiều không được hỗ trợ.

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

## Lưu ý vận hành và bảo mật

- Không mở cổng 8092 ra Internet; chỉ Caddy được truy cập backend trong Docker network.
- Không đưa file `.env`, `du-lieu/`, token Meta, key POSCake hay `khoa-bi-mat` lên GitHub.
- Bật 2FA cho GitHub, Vercel và nhà cung cấp VPS.
- Kiểm tra đăng nhập, API, đồng bộ và dữ liệu sau khi triển khai.
- Không bật chế độ truy cập từ xa bằng Cloudflare Tunnel trên VPS nếu đã dùng domain + HTTPS qua Caddy, trừ khi có nhu cầu riêng.
