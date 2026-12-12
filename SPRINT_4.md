# Sprint 4 — Đăng tin và tìm kiếm (US05, US06, US10)

Đối chiếu mục 3.3.c/f, 5.3, 6, 8 và 10.4 của [tài liệu yêu cầu Google Docs](https://docs.google.com/document/d/1OBdl_xpcK5YsxFl_H2-qnlsY_7mFzFN606kKB0hCVQA/edit). Bản văn bản tải ngày 12/12/2026 được lưu trong [docs/requirements-google-doc.txt](docs/requirements-google-doc.txt).

Tiếp tục phạm vi học viên, gia sư và admin đã áp dụng trong Sprint 2/3 và README. US09 và hồ sơ/tin tuyển của trung tâm trong tài liệu gốc không được khôi phục trong đợt này.

## Kết quả triển khai

| Luồng | Hành vi |
| --- | --- |
| Đăng yêu cầu | Học viên chọn môn, cấp lớp, học lực, hình thức, tỉnh/quận, ngân sách mỗi buổi, số buổi, lịch và giới tính gia sư mong muốn. Tin mới ở `pending_review`. |
| Tin của tôi | Danh sách có lọc trạng thái, phân trang, số ứng viên và lý do từ chối. Sửa tin đang mở/chờ duyệt/bị từ chối đưa về chờ duyệt lại; gỡ tin dùng xóa mềm. Tin đã đóng không được sửa/gỡ qua luồng này. |
| Kiểm duyệt | Admin xem chi tiết, cảnh báo và lịch sử; duyệt sang `open` hoặc từ chối với lý do tối thiểu 5 ký tự. Có audit log và phiên bản chống quyết định cũ/đồng thời; ghi audit thất bại khôi phục trạng thái trước đó. Tin đang ghi quyết định không được hiển thị công khai. |
| Lọc nội dung | Tự phát hiện thông tin liên hệ/mã HTML và từ khóa bị chặn, không phân biệt hoa/thường và dấu tiếng Việt cho từ khóa. Tin có từ khóa bị chặn không được duyệt; người đăng phải sửa. `POST_BLOCKED_KEYWORDS` thêm từ khóa vào danh sách mặc định. |
| Tìm gia sư | Chỉ hiện hồ sơ approved thuộc tài khoản tutor active, đã xác minh email và chưa xóa. Lọc môn, trình độ trên cùng một môn dạy, tỉnh/quận, hình thức, khoảng phí giao nhau, giới tính, đánh giá và từ khóa; phân trang/sắp xếp. Gia sư chưa có đánh giá không đáp ứng bộ lọc đánh giá tối thiểu dương. |
| Tìm lớp | Chỉ hiện tin open của học viên active/chưa xóa. Lọc môn, trình độ, khu vực, hình thức, khoảng ngân sách và từ khóa; phân trang/sắp xếp. |
| Chi tiết công khai | Hiển thị chuyên môn, môn dạy, học phí, lịch rảnh và tối đa 10 đánh giá gần nhất của gia sư; chi tiết lớp gồm lịch và nhu cầu học. Không trả email/SĐT/CCCD/ngày sinh/địa chỉ chi tiết/giấy tờ hoặc dữ liệu xét duyệt riêng. |
| Môn dạy và lịch rảnh | Gia sư lưu môn, cấp lớp và phí; khoảng phí tìm kiếm được tính từ các môn vừa lưu. Lịch có thứ từ 2–8 (8 là Chủ nhật), định dạng HH:mm, không chồng giờ; giờ liền kề được chấp nhận. Lưu theo cùng phiên bản hồ sơ Sprint 3. |

Các API công khai dùng DTO chỉ định trường và che các mẫu email, số điện thoại, liên kết, địa chỉ dạng số nhà trong văn bản tự nhập. Đây là bộ lọc mẫu, vẫn cần admin đọc nội dung để phát hiện thông tin liên hệ/địa chỉ viết theo cách khác. Tìm kiếm có index; chưa đo SLA dưới 1 giây trên dữ liệu lớn.

## Màn hình

- `/tutors`, `/tutors/:id`: tìm kiếm và hồ sơ công khai.
- `/class-requests`, `/class-requests/:id`: tìm lớp và chi tiết.
- `/student/requests`, `/student/requests/new`, `/student/requests/:id/edit`: quản lý, đăng và sửa tin.
- `/tutor/teaching`: môn dạy, học phí và lịch rảnh.
- `/admin/posts`, `/admin/posts/:id`: hàng đợi và kiểm duyệt.

Các trang ghép API thật, có loading/lỗi/rỗng/thử lại, menu và lối tắt dashboard. Bộ lọc tìm kiếm lưu trên URL; từ khóa gửi sau 350 ms, trường khu vực/trình độ/giá áp dụng khi rời ô nhập.

## API

Tiền tố `/api/v1`. ID công khai của gia sư là `User._id`. Phân trang trả `{ items, total, page, limit }`; limit tối đa 50. Mã lỗi dùng định dạng chung của dự án.

| Method | Endpoint | Quyền / dữ liệu |
| --- | --- | --- |
| GET | `/subjects` | Public → `[ { id, name, level } ]` |
| GET | `/tutors` | Public; `subject, level, province, district, mode, priceMin, priceMax, gender, minRating, q, page, limit, sort` |
| GET | `/tutors/:id` | Public; hồ sơ approved + reviews |
| PUT | `/tutors/me/subjects` | Tutor; `{ version, subjects: [{ subjectId, level, pricePerSession }] }` |
| PUT | `/tutors/me/availability` | Tutor; `{ version, availability: [{ dayOfWeek, startTime, endTime }] }` |
| POST | `/class-requests` | Student; các trường camelCase trong mục 3.3.c của tài liệu |
| GET | `/class-requests` | Public; `subject, level, province, district, mode, budgetMin, budgetMax, q, page, limit, sort` |
| GET | `/class-requests/:id` | Public; chỉ tin open |
| GET | `/class-requests/mine` | Student; `status, page, limit` |
| GET | `/class-requests/mine/:id` | Chủ tin; dữ liệu để sửa, version, lý do và lịch sử |
| PUT | `/class-requests/:id` | Chủ tin; đủ trường như POST + `version` |
| DELETE | `/class-requests/:id` | Chủ tin; JSON `{ version }`, xóa mềm |
| GET | `/admin/posts` | Admin; `type=request, status, q, page, limit` |
| GET | `/admin/posts/request/:id` | Admin; chi tiết kiểm duyệt |
| PATCH | `/admin/posts/request/:id` | Admin; `{ version, action: "approve" / "reject", reason }` |

`sort`: gia sư dùng `-createdAt`, `price`, `-price`, `-rating`; lớp dùng `-createdAt`, `budget`, `-budget`. Mỗi cách sắp xếp thêm `_id` để phân trang ổn định. Thông tin liên hệ và chức năng ứng tuyển/kết nối tiếp tục thuộc Sprint 5.

Môn dạy/lịch lưu trong `TutorProfile.teaching_subjects` và `TutorProfile.availability`, cùng revision hồ sơ, để thay cả danh sách bằng một lần ghi nguyên tử trên MongoDB standalone. Model `TutorSubject`/`TutorAvailability` cũ vẫn giữ cho tương thích nhưng API mới không ghi vào hai collection đó; nếu môi trường ngoài đã có dữ liệu trực tiếp trong chúng, cần nhập lại qua màn hình môn dạy/lịch rảnh trước khi dùng tìm kiếm.

## Khởi tạo và kiểm thử

```powershell
npm.cmd run seed:subjects
npm.cmd run test:sprint4
npm.cmd run test:backend
npm.cmd run test:frontend
npm.cmd run build:frontend
npm.cmd run test:browser:sprint4
```

Seed đọc `backend/.env`, chỉ thêm các môn mặc định còn thiếu. Không tự seed khi máy chủ khởi động. Bộ API test không đọc `.env`, không gửi email, dùng database ngẫu nhiên riêng trên MongoDB local và tự dọn khi xong.

Đã chạy đạt 26 tình huống xác thực, 22 tình huống Sprint 3, 21 tình huống Sprint 4, 14 kiểm thử frontend và build Vite. Test Sprint 4 bao gồm IDOR/RBAC, validation/injection, trạng thái, thao tác đồng thời, khôi phục khi audit lỗi, che dữ liệu tự nhập, lọc/phân trang, index và xóa mềm.

Đã kiểm tra bằng Chrome headless với API/DB thật: lưu môn/lịch, tìm và xem gia sư, học viên đăng tin, admin từ chối, học viên sửa/gửi lại, admin duyệt, tìm/xem lớp, gỡ tin và chặn route sai vai trò. Kiểm tra CSS đã tải và không tràn ngang trên bốn trang công khai ở chiều rộng 390 px. Script browser cần Windows có Chrome tại đường dẫn trong `test-browser-sprint4.cjs` và cổng 5193 trống; chỉ chạy khi cần kiểm tra giao diện, không nằm trong suite mặc định.

Chưa thực hiện merge/push/deploy hoặc nghiệm thu PO/Figma. Các bước này và đánh giá hiệu năng môi trường triển khai vẫn cần quy trình của nhóm theo mục 10.5.
