# GIA SƯ VIỆT – KẾT NỐI GIA SƯ, NÂNG TẦM TRI THỨC
> Nền tảng kết nối trực tiếp học viên và phụ huynh với gia sư, giáo viên trên toàn quốc.

---

## 📖 1. Giới thiệu tổng quan

**Gia Sư Việt** là giải pháp công nghệ giáo dục hiện đại, kết nối trực tiếp học viên/phụ huynh với đội ngũ gia sư và giáo viên có chuyên môn cao:
* **Học viên & Phụ huynh:** Tìm kiếm gia sư theo môn học, cấp lớp, địa điểm hoặc học online; xem hồ sơ minh bạch; học thử miễn phí.
* **Gia sư & Giáo viên:** Sinh viên giỏi, cử nhân, giáo viên nhận lớp dạy kèm đúng năng lực, chủ động thời gian và mức học phí mong muốn.
* **Bảo mật & Kiểm duyệt:** Toàn bộ thông tin cá nhân (SĐT, email, địa chỉ) được che mờ công khai cho đến khi đôi bên đồng ý nhận lớp; số CCCD và địa chỉ chi tiết được mã hóa bằng thuật toán AES-256.

---

## 🛠️ 2. Công nghệ sử dụng

| Tầng | Công nghệ / Thư viện chính |
| :--- | :--- |
| **Frontend** | React 18, Vite 5, React Router v6, TailwindCSS 3, Axios, Lucide React |
| **Backend** | Node.js (v20+), Express 4.21, Mongoose 8 (MongoDB), JWT, Bcrypt, Joi, Helmet, CORS, Cookie-parser, Rate Limit, Nodemailer |
| **Bảo mật** | Mã hóa AES-256-GCM có xác thực, giấy tờ lưu riêng tư, HttpOnly Cookie (SameSite=Strict), tự động Refresh Token, Rate Limiting chống brute-force |
| **Cơ sở dữ liệu** | MongoDB (hỗ trợ Local và MongoDB Atlas) |

---

## 🚀 3. Hướng dẫn cài đặt và khởi chạy

### 3.1. Yêu cầu môi trường
* **Node.js:** phiên bản 18 trở lên (khuyên dùng Node 20 LTS).
* **MongoDB:** phiên bản 6 trở lên đang chạy cục bộ hoặc chuỗi kết nối MongoDB Atlas.

### 3.2. Cài đặt thư viện
Từ thư mục gốc dự án:
```bash
# Cài đặt cho Backend
cd backend && npm install

# Cài đặt cho Frontend
cd ../frontend && npm install
```

### 3.3. Cấu hình biến môi trường (`.env`)
1. **Backend (`backend/.env`):** Sao chép từ `backend/.env.example`:
   ```env
   PORT=5000
   NODE_ENV=development
   APP_NAME="Gia Sư Việt"
   CLIENT_URL=http://localhost:5173
   DB_URI=mongodb://127.0.0.1:27017/ket_noi_hv_gv
   JWT_SECRET=jwt_access_secret_key_sprint_1_dev_2026_very_secret_key
   JWT_REFRESH_SECRET=jwt_refresh_secret_key_sprint_1_dev_2026_very_secret_key
   ENCRYPTION_KEY=12345678901234567890123456789012
   ```
2. **Frontend (`frontend/.env`):** Sao chép từ `frontend/.env.example`:
   ```env
   VITE_API_URL=http://localhost:5000/api/v1
   ```

### 3.4. Khởi chạy ứng dụng
Từ thư mục gốc dự án:
```bash
# 1. Khởi động Backend (cổng 5000)
npm run dev:backend

# 2. Khởi động Frontend (cổng 5173)
npm run dev:frontend

# 3. Chạy kiểm thử API (cần MongoDB local)
npm run test:backend

# 4. Kiểm thử phiên đăng nhập phía frontend và build production
npm run test:frontend
npm run build:frontend
```

Các bài kiểm thử backend dùng database tên riêng và tự xóa sau khi chạy; chúng không đọc hoặc ghi database ứng dụng. Cấu hình thêm đường dẫn kho file riêng và `DOCUMENT_URL_SECRET` được mô tả trong `backend/.env.example`.

* **Trang web người dùng:** [http://localhost:5173](http://localhost:5173)
* **API Backend:** [http://localhost:5000](http://localhost:5000)
* **Kiểm tra trạng thái máy chủ:** [http://localhost:5000/api/v1/health](http://localhost:5000/api/v1/health)

---

## 📂 4. Cấu trúc thư mục

```
ket_noi_hv_gv/
├── backend/                    # Máy chủ API Node.js & Express
│   ├── src/
│   │   ├── controllers/        # Xác thực, hồ sơ, giấy tờ và kiểm duyệt
│   │   ├── middlewares/        # Middlewares xác thực, RBAC, validate, rate-limit, error
│   │   ├── models/             # 19 mô hình dữ liệu Mongoose (users, profiles, matches...)
│   │   ├── routes/             # Tuyến đường định tuyến API /api/v1/...
│   │   └── utils/              # Tiện ích mã hóa AES-256, chuẩn hóa API response, gửi OTP
│   ├── scripts/                # Công cụ quản trị như tạo tài khoản admin
│   ├── server.js               # Điểm khởi động máy chủ
│   ├── test-sprint2.js         # Kiểm thử API xác thực
│   └── test-sprint3.js         # Kiểm thử API hồ sơ và kiểm duyệt
├── frontend/                   # Ứng dụng giao diện React + Vite
│   ├── public/                 # Favicon và tài nguyên tĩnh
│   └── src/
│       ├── assets/             # Logo huy hiệu chính thức Gia Sư Việt
│       ├── components/         # Bố cục MainLayout, Navbar, Footer
│       ├── contexts/           # AuthContext quản lý phiên làm việc an toàn
│       ├── pages/              # Xác thực, hồ sơ học viên/gia sư, kiểm duyệt admin
│       ├── routes/             # AppRoutes, ProtectedRoute, RoleRoute
│       └── services/           # API client, xác thực và hồ sơ
├── SPRINT_1.md                 # Báo cáo tổng hợp Sprint 1
├── SPRINT_2.md                 # Phạm vi và kiểm thử xác thực
├── SPRINT_3.md                 # Phạm vi và kiểm thử hồ sơ/kiểm duyệt
└── README.md                   # Tài liệu hướng dẫn này
```

---

## 📅 5. Lộ trình phát triển dự án (Agile Scrum)

* [x] **Sprint 1 (Tuần 1-2):** Chuẩn bị, Thiết kế ERD (hiện tại 19 models), API Contract RESTful `/api/v1`, Khởi tạo Express, Kết nối DB, React + Vite + Tailwind, axiosClient có cơ chế Refresh Token, Nhận diện thương hiệu Gia Sư Việt. *(Đã hoàn thành 100%)*
* [x] **Sprint 2 (trong Tuần 1–3 theo mục 10.4):** Core Auth (US01, US02): đăng ký học viên/gia sư, OTP email, JWT + refresh cookie, đặt lại mật khẩu qua liên kết email, đổi mật khẩu, đăng xuất mọi thiết bị, bảo vệ phiên và phân quyền. Admin phục vụ quản trị và không đăng ký công khai. Xem phạm vi, kiểm thử và các bước nghiệm thu còn lại trong [SPRINT_2.md](SPRINT_2.md).
* [x] **Sprint 3 (Tuần 3):** Hồ sơ học viên/gia sư, tải giấy tờ riêng tư có mã hóa, luồng gửi duyệt và trang quản trị xét duyệt/cấp trạng thái xác minh. Kiểm thử tích hợp và build đã đạt; xem [SPRINT_3.md](SPRINT_3.md).
* [x] **Sprint 4 (Tuần 4–5):** Đăng yêu cầu, sửa/gỡ tin, kiểm duyệt có lịch sử và lý do từ chối, tìm gia sư/tìm lớp với bộ lọc/phân trang/chi tiết, môn dạy/học phí/lịch rảnh. Đã kiểm thử API, hồi quy và trình duyệt; xem [SPRINT_4.md](SPRINT_4.md).
* [ ] **Sprint 5 (Tuần 5):** Kết nối lớp học (US07, US08, US12): Ứng tuyển, chấp nhận ứng viên, mở thông tin liên hệ, thuật toán gợi ý gia sư phù hợp.
* [ ] **Sprint 6 (Tuần 6):** Tương tác Realtime (US11, US13, US14, US15): Nhắn tin trực tiếp qua Socket.IO, chuông thông báo, chấm điểm đánh giá sau buổi học.
* [ ] **Sprint 7 (Tuần 7):** Quản trị & Hoàn thiện (US16, US17, US18): Thống kê doanh thu, quản lý danh mục môn, kiểm thử an toàn thông tin OWASP, đóng gói triển khai (Deploy).

---

## 📄 6. Tài liệu nghiệm thu chi tiết
Xem sơ đồ quan hệ thực thể (Mermaid ERD), danh mục API nền tảng và kiến trúc ban đầu tại [`SPRINT_1.md`](SPRINT_1.md).

Các thay đổi tài khoản và bảo mật được mô tả trong [SPRINT_2.md](SPRINT_2.md); hồ sơ và kiểm duyệt được mô tả trong [SPRINT_3.md](SPRINT_3.md). Chạy `npm run test:backend`, `npm run test:frontend` và `npm run build:frontend` để xác minh. Trên PowerShell chặn `npm.ps1`, dùng `npm.cmd`.

Đăng tin và tìm kiếm được mô tả trong [SPRINT_4.md](SPRINT_4.md). Bản văn bản của tài liệu yêu cầu Google Docs được lưu tại [docs/requirements-google-doc.txt](docs/requirements-google-doc.txt) để tham chiếu trong các lần làm việc tiếp theo.

Để khởi tạo danh mục môn học, chạy `npm.cmd run seed:subjects` từ thư mục gốc sau khi cấu hình `backend/.env`. Lệnh chỉ bổ sung môn còn thiếu, không xóa dữ liệu. Gia sư cập nhật môn/học phí/lịch rảnh tại `/tutor/teaching`; học viên quản lý tin tại `/student/requests`; admin duyệt tại `/admin/posts`. Trang công khai: `/tutors` và `/class-requests`.

Trong môi trường phát triển, để trống `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` trong `backend/.env`, rồi khởi động lại backend. Mã OTP và liên kết đặt lại mật khẩu sẽ được in trong terminal chạy backend; không gửi email thật. Nếu tài khoản đã được tạo khi gửi thư trước đó thất bại, hãy đăng nhập rồi chọn gửi lại OTP. `npm.cmd run test:email` kiểm tra luồng email giả lập.
