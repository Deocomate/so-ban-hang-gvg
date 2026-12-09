# Deploy lên máy chủ (không dùng Docker)

Bản chạy thật: https://so-ban-hang-thceramics.admirable.site, và cùng bản đó ở https://kiot.gomsuxaydung.vn (từ 26/11/2026).

Ứng dụng này phục vụ sổ Thanh Hải và Anamtile. Sổ Gốm Vũ Gia tách ra ngày 01/12/2026: bộ mã riêng ở `../so-ban-hang-vu-gia` (GitHub `Deocomate/so-ban-hang-vu-gia`), dịch vụ `so-ban-hang-vu-gia` cổng 3011, CSDL `/var/lib/so-ban-hang-vu-gia/`, tên miền https://kiot-gvg.thceramics.admirable.site. Bản sao lưu CSDL chung ngay trước khi bỏ sổ VG: `/var/lib/so-ban-hang-gom/backups/truoc-tach-vu-gia-20261201-094756/`.

Sổ Thanh Hải Xưởng dựng ngày 04/12/2026 từ bản sao bộ mã này (thư mục `../so-ban-hang-thanh-hai-xuong`, không dùng git): dịch vụ `so-ban-hang-thanh-hai-xuong` cổng 3012, CSDL `/var/lib/so-ban-hang-thanh-hai-xuong/`, tên miền https://so-ban-hang-xuong.thceramics.admirable.site; chỉ mang theo danh mục hàng, không chung dữ liệu với sổ này.

## Máy chủ

- CentOS 7, SSH cổng và tài khoản trong `.env` ở thư mục dự án (`SSH_IP`, `SSH_PORT`, `SSH_USER`, `SSH_PASSWORD`; không đưa lên git).
- Node 22 có sẵn ở `/opt/node22/bin/node`. CSDL dùng `node:sqlite` có sẵn trong Node nên không cần biên dịch thư viện nào trên máy chủ.
- API có một thư viện JavaScript thuần (`nodemailer`, gửi email), đóng gói sẵn trong `server/node_modules` của `app.tgz`.
- Máy chủ còn chạy nhiều site khác. Không chạy `yum update` hay nâng cấp glibc.

| Thành phần | Vị trí |
|---|---|
| Mã nguồn API | `/opt/so-ban-hang-gom/server` |
| Giao diện đã build | `/opt/so-ban-hang-gom/web/dist` |
| CSDL + sao lưu hằng đêm (03:00) | `/var/lib/so-ban-hang-gom/` (`gomsu.db`, `backups/`) |
| Tài liệu bán hàng (PDF báo giá, không có trong git) | `/var/lib/so-ban-hang-gom/tai-lieu-ban-hang/<nhóm>/*.pdf` — chép lên bằng `bash scripts/upload-sales-docs.sh` |
| Biến môi trường | `/etc/so-ban-hang-gom/app.env` (chép từ `.env.server`, thêm `PORT=3010`, `DATA_DIR`, `WEB_DIR`, `NODE_ENV`, `TZ`) |
| Dịch vụ | systemd `so-ban-hang-gom` (user `sobanhang`, cổng nội bộ 3010) |
| Nginx | `/etc/nginx/conf.d/so-ban-hang-thceramics.admirable.site.conf` |
| Chứng chỉ SSL | `/etc/nginx/ssl/so-ban-hang-thceramics.admirable.site.{crt,key}`, acme.sh tự gia hạn (`/root/.acme.sh`) |
| Tên miền thứ hai | `kiot.gomsuxaydung.vn`: bản ghi DNS ở Cloudflare (bật proxy) do quản trị gomsuxaydung.vn thêm; nginx `/etc/nginx/conf.d/kiot.gomsuxaydung.vn.conf` trỏ cùng cổng 3010, dùng chứng chỉ Cloudflare Origin `*.gomsuxaydung.vn` (`/etc/nginx/ssl/gomsuxaydung.{crt,key}`, chung với gomsuxaydung.vn), không qua acme.sh |

## Cập nhật bản mới

Cách nhanh (dùng hằng ngày): commit xong rồi chạy `npm run deploy` (tức `bash scripts/deploy.sh`) trong Git Bash ở thư mục dự án. Script đẩy HEAD lên GitHub, đóng gói từ một worktree sạch của HEAD, chép lên máy chủ qua `ssh.exe`, sao lưu `gomsu.db` (+ `-wal`, `-shm`) vào `backups/truoc-deploy-<thời điểm>/` (chỉ giữ 3 bản gần nhất, dừng nếu ổ còn dưới 1,5 GB), giữ mã cũ ở `/opt/so-ban-hang-gom/.prev`, khởi động và chờ `/api/health`; không lên thì tự quay về mã cũ và in nhật ký. Các bước làm tay bên dưới chỉ để hiểu hoặc khi script lỗi.

Làm tay, trên máy Windows, trong thư mục dự án:

```bash
npm --prefix web run build
npm --prefix server ci --omit=dev
tar -czf app.tgz --exclude=web/node_modules --exclude=web/src --exclude=web/public server/src server/scripts server/package.json server/package-lock.json server/node_modules web
```

Đăng nhập SSH bằng mật khẩu trong `.env` (`SSH_IP`, `SSH_PORT`, `SSH_USER`, `SSH_PASSWORD`), không dùng khóa SSH. Máy Windows không có `sshpass`: đặt `SSH_ASKPASS` trỏ tới một script nhỏ in biến chứa mật khẩu, cùng `SSH_ASKPASS_REQUIRE=force` và `-o PreferredAuthentications=password`, để mật khẩu không hiện trên màn hình.

Dùng `ssh.exe` / `scp.exe` có sẵn của Windows (`C:\Windows\System32\OpenSSH\`), không dùng `ssh` của Git Bash. Từ ngày 24/11/2026, kết nối từ Git Bash tới cổng SSH của máy chủ bị treo, trong khi `ssh.exe` của Windows vào bình thường. Với `ssh.exe`, `SSH_ASKPASS` phải là tệp `.cmd`, ví dụ `@powershell -NoProfile -Command "[Console]::Out.WriteLine($env:SSH_PASSWORD)"`.

Trước khi giải nén bản mới: dừng dịch vụ và chép `gomsu.db`, `gomsu.db-wal`, `gomsu.db-shm` (nếu có) vào `/var/lib/so-ban-hang-gom/backups/<tên-đợt>/` (máy chủ cũng tự sao lưu khi nâng cấp cấu trúc CSDL). Đừng chép `gomsu.db*`: mẫu này khớp cả các tệp `gomsu.db.truoc-….bak` nằm cạnh CSDL, làm mỗi bản sao lưu nặng khoảng 350 MB thay vì khoảng 40 MB.

Ổ đĩa máy chủ chỉ 25 GB, dùng chung với các site khác, và mỗi bản sao lưu trước deploy nặng vài trăm MB (kèm tệp `-wal`). Ngày 23/11/2026 ổ đầy 100% làm SQLite báo `disk I/O error` và app không khởi động được. Trước mỗi lần sao lưu, chạy `df -h /` để kiểm tra; còn dưới khoảng 3 GB thì xóa bớt các thư mục sao lưu trước deploy cũ (giữ các bản hằng đêm `gomsu-YYYY-MM-DD.db`).

Chép `app.tgz` lên máy chủ vào `/tmp/so-ban-hang-app.tgz`, rồi chạy trên máy chủ. `scp.exe` của Windows gọi `ssh` theo PATH, nên trong Git Bash nó chạy nhầm `ssh` của Git Bash và bị máy chủ đóng kết nối (24/11/2026). Chép bằng chính `ssh.exe`: `ssh.exe … "cat > /tmp/so-ban-hang-app.tgz" < app.tgz`, và chạy script trên máy chủ bằng `ssh.exe … "bash -s" < script.sh`.

```bash
cd /opt/so-ban-hang-gom && rm -rf server web && tar -xzf /tmp/so-ban-hang-app.tgz && systemctl restart so-ban-hang-gom && rm /tmp/so-ban-hang-app.tgz
```

Kiểm tra: `curl https://so-ban-hang-thceramics.admirable.site/api/health` phải trả `{"ok":true}`.

Đổi biến môi trường: sửa `/etc/so-ban-hang-gom/app.env` rồi `systemctl restart so-ban-hang-gom`.

Nạp bản sao lưu JSON quá lớn để tải qua giao diện (giới hạn 20 MB, vd. bản chuyển từ KiotViet kèm ảnh hàng hóa): chép tệp lên máy chủ, dừng dịch vụ, rồi trong `/opt/so-ban-hang-gom/server` chạy bằng user `sobanhang` với cùng biến môi trường của dịch vụ: `npm run import-book -- TH /tmp/tep.json`. Lệnh tự sao lưu CSDL thành `gomsu.db.truoc-nap-TH-<thời điểm>.bak` rồi mới nạp, và chỉ nạp vào sổ chưa có chứng từ.

Chứng từ khách lập thêm trên KiotViet sau khi đã nạp (khách dùng song song): lấy phần phát sinh từ KiotViet thành một tệp JSON (mẫu `du-lieu-kiotviet/goc/kiotviet-thceramics-phat-sinh-20261112.json`), chép lên máy chủ cùng tệp ghép mã `du-lieu-kiotviet/nap/ghep-ma-hang.json`, dừng dịch vụ, rồi chạy như trên: `npm run add-kiotviet-docs -- TH /tmp/phat-sinh.json /tmp/ghep-ma-hang.json --thu` để chạy thử, bỏ `--thu` để ghi. Lệnh tự sao lưu thành `gomsu.db.truoc-bo-sung-TH-<thời điểm>.bak`. Chứng từ có mã đã có trong sổ thì bỏ qua, nên chạy lại không ghi trùng. Lệnh nhận hàng mới, khách mới, phiếu điều chỉnh công nợ khách (CB…), hóa đơn bán thẳng, hóa đơn lập từ đặt hàng (giao trên đơn đặt; tiền cọc không trừ vào hóa đơn), đặt hàng, phiếu thu khách, và hủy theo KiotViet các hóa đơn/đặt hàng/phiếu thu đã hủy (KiotViet sửa hóa đơn bằng cách hủy rồi lập bản `.01`, `.02`). Tiền được gắn như KiotViet:
- phiếu thu vào đúng chứng từ KiotViet ghi cho nó, kể cả từng hóa đơn HD lập từ đơn đặt;
- tiền cọc ở lại đơn đặt, không chuyển sang hóa đơn (phiếu `TTTU…` của KiotViet được cộng lại khi so số còn nợ của hóa đơn);
- phiếu KiotViet không ghi chứng từ nào (trả nợ chung) để riêng, không tự trừ vào đơn cũ nhất.

Mỗi hóa đơn trong tệp phải còn nợ đúng như KiotViet (đã cộng lại tiền thu bằng phiếu lập trên sổ mới), không thì lệnh dừng mà không ghi gì. Gặp loại khác thì lệnh dừng mà không ghi gì; nếu công nợ khách không khớp KiotViet (`expectedDebts`, hoặc `customers[].Debt` khi tệp có `ledgers`, đã trừ phiếu thu lập trên sổ mới) thì cũng không ghi. Đặt hàng KiotViet đã hủy mà trên sổ mới đã giao thì lệnh không hủy, chỉ báo xung đột. Mẫu tệp có sổ công nợ: `du-lieu-kiotviet/goc/kiotviet-thceramics-phat-sinh-20261120.json`.

`app.env` cần có `APP_URL=https://kiot.gomsuxaydung.vn` (đổi từ tên miền admirable.site ngày 26/11/2026; bản cũ `app.env.truoc-doi-app-url`), `SMTP_USER`, `SMTP_PASS` (Gmail + mật khẩu ứng dụng) để gửi thư mời, quên mật khẩu, xác thực email. `ALLOW_SIGNUP` không còn tác dụng.

## Tài khoản quản trị và dev

- `ADMIN_EMAIL` / `ADMIN_PASSWORD` chỉ tạo Tổng quản trị khi hệ thống chưa có ai là Tổng quản trị. Mật khẩu quản trị đổi trong ứng dụng; sửa `app.env` không đặt lại được.
- Lần khởi động đầu sau khi nâng cấp lên bản có phân quyền: nếu mật khẩu quản trị đang dùng vẫn trùng `ADMIN_PASSWORD`, máy chủ bắt đổi ở lần đăng nhập tới. Chủ doanh nghiệp tự đăng nhập và đổi, sau đó xóa `ADMIN_PASSWORD` khỏi `app.env`.
- `npm run reset-password -- <email> <mật-khẩu-tạm>` (trong `/opt/so-ban-hang-gom/server`, chạy bằng user `sobanhang`) là lối khẩn cấp: bắt đổi mật khẩu, ghi Nhật ký bảo mật, gửi thư báo cho chủ tài khoản.
- Dev không có tài khoản trên bản này. Kiểm thử trên máy bằng dữ liệu mẫu (`HUONG-DAN.md`, mục "Dev kiểm thử").

## Xem log

```bash
journalctl -u so-ban-hang-gom -n 100 --no-pager
```

## App xem dữ liệu KiotViet (riêng, không đưa lên GitHub)

https://kiotviet-data.admirable.site: trang xem dữ liệu xuất từ KiotViet TH Ceramics để khách xem và ghi chú phần cần sửa. Mã nguồn và dữ liệu chỉ nằm ở `du-lieu-kiotviet/` trên máy (đã gitignore) và trên máy chủ.

| Thành phần | Vị trí |
|---|---|
| Mã chạy + trang xem | `/opt/kiotviet-data/app/server.mjs`, `/opt/kiotviet-data/xem/` |
| Ghi chú của khách | `/var/lib/kiotviet-data/notes.json` |
| Mật khẩu xem + khóa phiên | `/etc/kiotviet-data/app.env` (bản gốc ở `du-lieu-kiotviet/app/app.env`) |
| Dịch vụ | systemd `kiotviet-data` (user `kiotvietdata`, cổng nội bộ 3030) |
| Nginx, SSL | `/etc/nginx/conf.d/kiotviet-data.admirable.site.conf`, `/etc/nginx/ssl/kiotviet-data.admirable.site.{crt,key}` (acme.sh) |

Cập nhật trang xem: chạy `node du-lieu-kiotviet/_cong-cu/tach-du-lieu.mjs`, đóng gói `app/server.mjs app/deploy xem/index.html xem/du-lieu.js` trong `du-lieu-kiotviet/`, chép lên rồi giải nén vào `/opt/kiotviet-data` và `systemctl restart kiotviet-data`. Không ghi đè `/var/lib/kiotviet-data`. Đổi mật khẩu: sửa `ACCESS_PASSWORD` trong `app.env` rồi khởi động lại dịch vụ.
