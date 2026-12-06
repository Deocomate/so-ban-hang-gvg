# Luồng chứng từ bán hàng — quy tắc cập nhật liên phân mục

Đơn hàng (đơn đặt hàng DH / hóa đơn bán ngay HD) là **gốc**. Mọi giấy tờ khác treo vào đơn và đi theo một trong hai loại:

## 1. Tự tính lại ngay khi sửa đơn (không cần làm gì thêm)

| Giấy tờ / số liệu | Khi sửa đơn |
|---|---|
| Hóa đơn giao hàng (HD từ đơn, phiếu giao) | Sửa giá, chiết khấu, thêm hàng: giữ phiếu, tính lại doanh thu. Bỏ hàng đã giao / giảm dưới số đã giao: tự hủy và giao lại theo đơn mới (vận đơn, chuyến xe chuyển sang phiếu mới). Đã có phiếu trả hàng thì chặn, dùng "Trả hàng". |
| Công nợ khách, đã thu / còn nợ, quá hạn | Tính từ đơn + hóa đơn + phiếu thu (không lưu riêng) |
| Tồn kho, giá vốn | Theo phiếu giao / phiếu trả |
| Đổi khách hàng | Phiếu thu, hoàn tiền, điểm tích lũy chuyển sang khách mới |
| Ngày hẹn giao | Ngày trả dự kiến của đơn đặt NCC / xưởng giữ hàng cho đơn đổi theo |
| Mẫu in (đơn, hóa đơn, phiếu giao, hợp đồng dựng từ mẫu) | In ra luôn lấy số liệu mới nhất |
| Theo dõi đơn đặt NCC (đã giao cho khách / còn phải giao) | Cộng theo mọi hóa đơn của đơn khách |
| Nhập hàng từ NCC khi NCC / xưởng giao thẳng cho khách | Lập hóa đơn giao cho khách thì tự lập phiếu nhập hàng (Mua hàng → Nhập hàng) từ đơn đặt NCC giữ hàng cho đơn, đúng số lượng giao đi, cùng ngày — có tồn kho, giá vốn, công nợ NCC. Phần hàng đã nhận về kho trước thì không nhập thêm. Hủy / sửa hóa đơn thì phiếu nhập kèm tự hủy / lập lại. |

## 2. Đã gửi ra ngoài — không tự sửa, hệ thống báo để kiểm tra

Khi lưu đơn, các mục dưới đây hiện thông báo và **ghi vào lịch sử đơn** ("Giấy tờ liên quan cần kiểm tra sau khi sửa đơn"):

- **Đơn đặt NCC / xưởng**: số lượng dòng giữ hàng khác số khách cần; dòng đơn khách bị bỏ (hàng NCC về sẽ thành tồn); dòng đổi sang hàng khác (tự bỏ liên kết).
- **Vận đơn có thu hộ COD** chưa giao xong: tổng đơn đổi thì báo sửa COD.
- **Hóa đơn VAT** đã lập: tổng đơn đổi thì báo điều chỉnh / lập lại (bật "Chặn chỉnh sửa/hủy hóa đơn đã phát hành HĐĐT" trong Thiết lập để chặn hẳn).
- **Hợp đồng** đã soạn / sửa tay hoặc soạn trên Google Docs: tổng đơn đổi thì báo soạn lại.

Báo giá là giấy tờ trước khi chốt — giữ nguyên bản đã gửi khách.

## 3. Đi lại giữa các giấy tờ

Mỗi màn hình chi tiết có nút mở giấy tờ liên quan: hóa đơn ⇄ đơn đặt hàng ⇄ phiếu trả hàng ⇄ khách hàng ⇄ đơn đặt NCC.
Chi tiết xổ ra dưới dòng bảng (vd. lịch sử bán / trả hàng của khách) có nút "Xem chi tiết hóa đơn" / "Xem chi tiết phiếu trả" để mở thành hộp thoại đầy đủ, và "Trả hàng" lập phiếu trả cho đúng hàng của hóa đơn đó.
