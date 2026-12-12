# Báo cáo hoàn thành Sprint 3: Hồ sơ và kiểm duyệt

Sprint này hoàn thiện các luồng hồ sơ học viên/gia sư và xét duyệt hồ sơ gia sư (US03, US04). Vai trò trung tâm không thuộc phạm vi sản phẩm hiện tại; tài khoản admin chỉ dùng cho quản trị.

## Phạm vi đã thực hiện

| Luồng | Kết quả |
| --- | --- |
| Hồ sơ học viên | Xem và cập nhật hồ sơ cá nhân, lớp hiện tại, khu vực và mục tiêu học tập. Địa chỉ chi tiết được mã hóa khi lưu trong MongoDB. |
| Hồ sơ gia sư | Cập nhật thông tin chuyên môn, kinh nghiệm, phương thức/khu vực dạy và khoảng học phí. API chỉ nhận các trường cho phép; thay đổi thông tin nhận dạng hoặc chuyên môn quan trọng sẽ yêu cầu xét duyệt lại. Phiên bản hồ sơ ngăn bản lưu cũ ghi đè dữ liệu mới. |
| Tải giấy tờ | Nhận CCCD, bằng cấp, thẻ sinh viên hoặc chứng chỉ dưới dạng JPG/PNG/PDF, tối đa 5 MB. Máy chủ kiểm tra chữ ký file, mã hóa nội dung và lưu trong kho riêng không phục vụ tĩnh. Thẻ sinh viên thay giấy bằng cấp đối với gia sư khai báo đang là sinh viên. |
| Ảnh đại diện | Nhận JPG/PNG tối đa 2 MB; ảnh đại diện được phục vụ qua endpoint riêng. |
| Gửi hồ sơ | Chỉ gửi được hồ sơ đã có thông tin bắt buộc, giấy tờ định danh và giấy bằng cấp/thẻ sinh viên tương ứng. Hồ sơ chuyển sang trạng thái chờ duyệt. |
| Quản trị xét duyệt | Admin có danh sách lọc/tìm kiếm, trang chi tiết, xem giấy tờ riêng tư, chấp nhận hoặc từ chối với lý do bắt buộc. Các thao tác xem và quyết định được ghi nhật ký. |
| An toàn trạng thái | Liên kết xem giấy tờ có phạm vi người xem và hết hạn sau 5 phút. Quyết định đồng thời dùng phiên bản hồ sơ; cập nhật quan trọng buộc gửi duyệt lại. Xác minh không gỡ khóa do quản trị đặt. |

## Các màn hình

- `/student/profile`: hồ sơ học viên.
- `/tutor/profile`: hồ sơ gia sư.
- `/tutor/verification`: tải giấy tờ và theo dõi trạng thái xác minh.
- `/admin/verifications` và `/admin/verifications/:userId`: hàng đợi và chi tiết xét duyệt; chỉ admin được truy cập.

## API chính

Các endpoint nằm dưới `/api/v1` và yêu cầu đăng nhập phù hợp với vai trò.

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET`, `PUT` | `/students/me` | Đọc/cập nhật hồ sơ học viên |
| `GET`, `PUT` | `/tutors/me` | Đọc/cập nhật hồ sơ gia sư; cập nhật yêu cầu trường `version` |
| `GET` | `/tutors/me/documents` | Liệt kê giấy tờ hiện hành của gia sư |
| `POST` | `/tutors/me/documents` | Tải multipart `file`, `type`, `version` |
| `GET` | `/tutors/me/documents/:id/link` | Tạo liên kết xem giấy tờ có thời hạn |
| `POST` | `/tutors/me/submit` | Gửi hồ sơ gia sư để xét duyệt |
| `GET` | `/admin/verifications?status=&q=&page=&limit=` | Lọc/tìm kiếm danh sách hồ sơ |
| `GET` | `/admin/verifications/:userId` | Xem hồ sơ, giấy tờ và lịch sử xét duyệt |
| `GET` | `/admin/verifications/:userId/documents/:id/link` | Admin tạo liên kết xem giấy tờ |
| `PATCH` | `/admin/verifications/:userId` | Chấp nhận hoặc từ chối hồ sơ theo `version` |
| `GET` | `/documents/:id/file` | Trả nội dung file sau khi kiểm tra quyền và liên kết |

## Kiểm thử và nghiệm thu

Đã chạy thành công:

- `npm.cmd run test:backend`: 26 tình huống xác thực Sprint 1/2 và 22 tình huống tích hợp Sprint 3 trên MongoDB local, dùng database kiểm thử riêng và tự dọn sau khi chạy.
- `npm.cmd run test:frontend`: 14 kiểm thử phiên đăng nhập, refresh token và tải file riêng tư.
- `npm.cmd run build:frontend`: build production bằng Vite.

Các kiểm thử bao gồm phân quyền, mã hóa địa chỉ và giấy tờ, xác thực loại file, liên kết giấy tờ hết hạn, lưu hồ sơ theo phiên bản, gửi duyệt, từ chối/chấp nhận, nhật ký, cập nhật buộc xét duyệt lại và bảo toàn trạng thái khóa admin. Các kiểm tra này xác nhận hành vi kỹ thuật trong môi trường phát triển; việc PO/đơn vị vận hành xem lại nội dung nghiệp vụ, cấu hình SMTP thật và duyệt giao diện trên môi trường triển khai vẫn là bước nghiệm thu bên ngoài mã nguồn.
