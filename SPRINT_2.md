# Sprint 2 — Tài khoản và bảo mật (US01, US02)

Đối chiếu [tài liệu yêu cầu, mục 10.4](https://docs.google.com/document/d/1OBdl_xpcK5YsxFl_H2-qnlsY_7mFzFN606kKB0hCVQA/edit?tab=t.0), hàng **Sprint 1 & 2 / Tuần 1, 2, 3**. Chi tiết nghiệp vụ lấy từ mục 3.3.a, 5.1, 6 và 8. Phạm vi đợt này là các luồng tài khoản còn thiếu hoặc chưa đúng trong mã nguồn.

Phạm vi hiện tại theo yêu cầu: học viên và gia sư. Admin phục vụ quản trị, không cho phép đăng ký công khai. Các tài khoản có vai trò ngoài danh sách hiện hành bị chặn ở đăng nhập, refresh và middleware xác thực.

## Những phần đã bổ sung và sửa

| Yêu cầu | Hiện trạng |
| --- | --- |
| Đăng ký HV / GS | Kiểm tra email, SĐT duy nhất, mật khẩu, vai trò và đồng ý điều khoản bắt buộc; chuẩn hóa email; băm bcrypt và khởi tạo hồ sơ đúng vai trò. |
| OTP xác thực email | Sinh bằng `crypto.randomInt`, lưu SHA-256, hết hạn 5 phút, tối đa 5 lần sai, dùng một lần. Gửi lại cách tối thiểu 60 giây; giao diện đếm theo thời gian thực. |
| Đăng nhập | Chặn tài khoản chưa xác thực, đã xóa hoặc bị quản trị khóa. Sai 5 lần khóa tạm 15 phút, tự mở khi hết hạn. Không biến khóa tạm thành khóa quản trị vĩnh viễn. |
| Gia sư đang chờ duyệt | Sau xác thực email có thể đăng nhập để chuẩn bị hồ sơ; giữ `pending`. Học viên chuyển `active`. Dashboard hiển thị đúng trạng thái. |
| Access / refresh token | Access JWT 15 phút trong bộ nhớ; refresh 7 ngày trong cookie HttpOnly, Secure + SameSite=Strict ở production. Refresh có định danh riêng, chỉ lưu hash trong DB. |
| Khôi phục phiên / interceptor | Khôi phục bằng cookie sau tải lại trang, dùng chung một request refresh khi nhiều API trả 401; không refresh khi nhập sai mật khẩu ở trang đăng nhập. Refresh lỗi xóa cả token và trạng thái người dùng. |
| Quên / đặt lại mật khẩu | Email chứa liên kết `/reset-password?token=...`. Token ngẫu nhiên 32 byte, chỉ lưu hash, hạn 15 phút, dùng một lần. API nhận đúng `{ token, newPassword }`. |
| Đổi mật khẩu | Trang `/settings`, kiểm tra mật khẩu hiện tại, mật khẩu mới tối thiểu 8 ký tự và tối đa 72 byte UTF-8 (giới hạn bcrypt). Đổi thành công yêu cầu đăng nhập lại. |
| Quản lý phiên | Đăng xuất thu hồi refresh hiện tại. Đăng xuất mọi thiết bị, đổi hoặc reset mật khẩu thu hồi mọi refresh và vô hiệu cả access token cũ bằng phiên bản tài khoản. |
| Auth / RBAC | Middleware kiểm tra chữ ký, hạn token, phiên bản và tài khoản trong DB; lấy vai trò hiện tại từ DB. ProtectedRoute / RoleRoute bảo vệ điều hướng giao diện. |
| Validate / giới hạn / CORS | Lỗi có `details` theo từng trường; Joi loại bỏ trường dư. Giới hạn auth 60 request/IP/15 phút, gửi email 5 request/email/15 phút. Chỉ chấp nhận Origin khớp `CLIENT_URL`. Helmet được giữ trong pipeline. |

## API tài khoản

Tiền tố `/api/v1`.

| Method | Endpoint | Body / xác thực |
| --- | --- | --- |
| POST | `/auth/register` | `{ email, phone, password, role: "student" / "tutor", agreeTerms: true }` |
| POST | `/auth/verify-otp` | `{ email, otp }` |
| POST | `/auth/resend-otp` | `{ email }` |
| POST | `/auth/login` | `{ email, password }` → `{ accessToken, user }` + cookie |
| POST | `/auth/refresh` | Cookie refresh → `{ accessToken }` |
| POST | `/auth/logout` | Thu hồi cookie hiện tại; gọi được cả khi access token đã hết hạn |
| POST | `/auth/logout-all` | Bearer access token |
| POST | `/auth/forgot-password` | `{ email }`; thông báo chung cho email tồn tại / không tồn tại |
| POST | `/auth/reset-password` | `{ token, newPassword }` |
| PUT | `/auth/change-password` | Bearer + `{ oldPassword, newPassword }` |
| GET | `/users/me` | Bearer → tài khoản và hồ sơ của chính người dùng |

`register` và `resend-otp` trả thêm `expiresAt` để giao diện đếm ngược. Mã lỗi đáng chú ý: `EMAIL_NOT_VERIFIED`, `ACCOUNT_TEMPORARILY_LOCKED`, `INVALID_OTP`, `OTP_COOLDOWN`, `INVALID_RESET_TOKEN`, `SESSION_REVOKED`.

## Cấu hình và kiểm tra

Sao chép `backend/.env.example` → `backend/.env`, `frontend/.env.example` → `frontend/.env` nếu chưa có cấu hình. Giữ nguyên các giá trị môi trường riêng đang sử dụng.

`CLIENT_URL` phải khớp chính xác origin frontend (ví dụ `http://localhost:5173`, không thêm dấu `/` cuối). Cấu hình `VITE_API_URL` trỏ tới backend. Production yêu cầu frontend HTTPS và hai khóa JWT riêng biệt, mỗi khóa ít nhất 32 ký tự.

Cấu hình SMTP bằng `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Với Gmail dùng mật khẩu ứng dụng. Khi chưa cấu hình SMTP ở development, OTP và liên kết reset được in ở terminal backend để chạy thử. Production không dùng chế độ này; thiếu cấu hình hoặc gửi thư lỗi trả 503. Nếu đăng ký đã tạo tài khoản nhưng gửi thư lỗi, có thể đăng nhập để chuyển sang xác thực email và yêu cầu gửi lại.

```powershell
npm.cmd run test:backend
npm.cmd run test:frontend
npm.cmd run build:frontend
```

Bộ API test chạy HTTP thật với MongoDB local (`127.0.0.1:27017`) và database tên riêng sinh ngẫu nhiên; chặn SMTP bằng hàm gửi thư thử nghiệm, tự dọn database này trong `finally`. Không sử dụng `DB_URI` của ứng dụng và không gửi email thật. Bộ test cũ `backend/test-sprint1.js` chuyển tiếp tới bộ test mới, không còn đọc OTP dạng rõ từ DB hoặc dùng số điện thoại cố định trên dữ liệu ứng dụng.

Đã chạy đạt **26/26 tình huống API**, **7/7 tình huống smoke Sprint 1**, **11/11 tình huống hồi quy frontend**, 4 kiểm tra cấu hình production và build frontend bằng Vite. Kiểm thử API xác nhận đăng ký chỉ chấp nhận học viên/gia sư và tài khoản có vai trò không còn hỗ trợ không dùng lại được phiên cũ. Có kiểm tra đồng thời cho đăng nhập sai và token reset chỉ dùng một lần. Bộ hồi quy frontend kiểm tra refresh đồng thời, refresh lỗi và ngăn request cũ chạy dưới tài khoản mới. Luồng SMTP được kiểm tra bằng Nodemailer với máy chủ SMTP cục bộ; chưa gửi thử tới hộp thư thật của dự án hoặc kiểm thử giao diện bằng trình duyệt.

## Các bước nghiệm thu bên ngoài mã nguồn

- Kiểm tra thư OTP/reset thực tế với SMTP của dự án và chạy thử trên trình duyệt ở mobile/desktop.
- Review mã, tích hợp nhánh theo quy trình Git của nhóm và PO chấp nhận trong Sprint Review (mục 10.5).
- Wireframe Figma không có trong workspace; không xác nhận đã hoàn thành hoặc duyệt thiết kế.

Phiên và OTP đang tồn tại từ phiên bản lưu dạng rõ không tương thích với phiên bản lưu hash: đăng nhập lại và yêu cầu OTP/liên kết reset mới. Các API hồ sơ/upload/duyệt thuộc Sprint 3 tiếp tục theo kế hoạch riêng.
