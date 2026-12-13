# Gia Sư Việt · Thiết kế và lập trình Web nâng cao

Kết nối học viên, phụ huynh, gia sư và trung tâm. Bản chạy gồm React/Vite, Express, MongoDB **replica set**, Socket.IO, email OTP và lưu trữ tệp riêng. Express phục vụ cả `frontend/dist` và `/api/v1` sau khi build.

**Tiểu luận học phần · Ngành Công nghệ thông tin, Khoa Khoa học Tự nhiên và Công nghệ, Trường Đại học Tây Nguyên.** Bài viết dùng Gia Sư Việt để phân tích phân quyền, giao dịch khi hai yêu cầu đến đồng thời và cách xếp hạng gia sư. Bản PDF gồm 42 trang A4, có 29 ảnh chụp từ ứng dụng chạy trên Chrome. Bìa Word để trống thông tin giảng viên, sinh viên, mã số và lớp học phần.

[Tiểu luận PDF](docs/bao-cao/Tieu-luan-Web-nang-cao.pdf) · [Bản Word](docs/bao-cao/Tieu-luan-Web-nang-cao.docx) · [Ảnh chụp Chrome](docs/bao-cao/anh/) · [Kiểm thử tích hợp](docs/bao-cao/kiem-thu.txt) · [Luồng trình duyệt](docs/bao-cao/luong-trinh-duyet.txt)

![Trang chủ chụp từ ứng dụng đang chạy](docs/bao-cao/anh/01-home.png)

## Chạy thử bằng Docker Compose

Cần Docker Compose và Node.js 20 trở lên trên máy host. Mở terminal ở thư mục chứa `compose.yaml`. Chỉ chạy `npm run setup` lần đầu; lệnh chủ động từ chối ghi đè `backend/.env` đã có.

```bash
npm run setup
docker compose up -d --build --wait
read -rsp 'Mật khẩu mẫu (ít nhất 10 ký tự): ' DEMO_PASSWORD; echo
export DEMO_PASSWORD
docker compose exec -T -e DEMO_PASSWORD app npm run demo
unset DEMO_PASSWORD
```

Truy cập `http://localhost:5000` (đúng hostname `localhost`). Các tài khoản dùng mật khẩu vừa đặt: `hocvien@example.test`, `giasu@example.test`, `giasu2@example.test`, `trungtam@example.test`, `admin@example.test`. Dữ liệu minh họa là hư cấu, không phải hồ sơ hay nhận xét thực của người trong ảnh. Không dùng giấy tờ thật khi demo. Seed chỉ chạy khi DB có hậu tố `_demo`, chưa có tài khoản, ngoài production. Không chạy lại seed sau mỗi lần khởi động.

- `docker compose logs -f app`: xem OTP cục bộ khi không cấu hình SMTP. `docker compose ps`: kiểm tra health check. `docker compose down`: dừng, giữ volume. Không dùng `down -v` nếu cần giữ dữ liệu.
- Compose chỉ dùng cho bản cục bộ: mở cổng HTTP ở loopback, DB nằm trong mạng riêng và không publish port. File thực tế lưu ở volume `files`, MongoDB ở `db`.
- Tại máy đã kiểm thử, nếu sử dụng project Compose `gsv_webnc` thì thêm `-p gsv_webnc` sau `docker compose` trong các lệnh quản lý.

## Chạy nguồn để phát triển

1. Cài Node.js 20/22, npm, MongoDB và `mongosh`. Chạy `npm run install:all`, `npm run setup` nếu chưa có `.env`.
2. Dùng replica set `gsv` để các cập nhật nhiều collection có giao dịch. Ví dụ **trên thư mục mới và cổng trống**, một terminal riêng:

```bash
mkdir -p backend/.data/mongo
mongod --dbpath backend/.data/mongo --bind_ip 127.0.0.1 --port 27017 --replSet gsv
```

3. Chỉ khởi tạo một lần trong terminal khác: `mongosh --quiet --eval 'rs.initiate({_id:"gsv",members:[{_id:0,host:"127.0.0.1:27017"}]})'`. Nếu đang dùng MongoDB khác, trỏ `DB_URI` của `backend/.env` đến replica set riêng, không thay đổi máy chủ đang hoạt động. Chọn database `gsv_demo` nếu cần dữ liệu mẫu.
4. `npm run seed` tạo danh mục, có thể cung cấp `ADMIN_EMAIL` và `ADMIN_PASSWORD` (ít nhất 12 ký tự) qua môi trường để tạo quản trị cấp cao lần đầu. Hoặc đặt `DEMO_PASSWORD` rồi chạy `npm run demo` trên DB mẫu trống thay cho seed quản trị.
5. Hai terminal: `npm run dev:backend` và `npm run dev:frontend`. Mở `http://localhost:5173`. Vite chuyển tiếp `/api` và `/socket.io` tới `127.0.0.1:5000`; có thể đặt `API_PROXY` khi chạy frontend. Không chạy đồng thời Compose và backend local trên cùng cổng. Đặt `CLIENT_URL` đúng origin trình duyệt.
6. Kiểm tra `npm run test:backend` và `npm run build:frontend`. Test tạo database ngẫu nhiên `gsv_test_*` trên replica set `gsv` cục bộ, mặc định cổng 27017 hoặc `TEST_MONGO_PORT`, rồi chỉ xóa DB và thư mục tạm của test. Không trỏ test vào dữ liệu thật. Test thay SMTP bằng hộp nhận trong bộ nhớ. GitHub Actions chạy build và test trong môi trường mới.

## Tái lập thực nghiệm của Chương 4

Chạy từ thư mục gốc sau khi cài các gói của dự án. Các lệnh in kết quả ra terminal, không ghi đè các số liệu kèm tiểu luận.

- `npm run test:backend` cần replica set riêng như mục phát triển. [Kết quả 18 ca](docs/bao-cao/kiem-thu.txt) bao gồm KT18: hai lệnh nhận cho một chỗ, lặp 10 lần. Mỗi lượt phải trả một phản hồi 200 và một 409, đóng tin, tạo đúng một lớp, một phòng và một phiếu phí thử. Đơn được nhận có thể khác giữa các lượt.
- `node docs/bao-cao/thi-nghiem-goi-y.cjs` gọi trực tiếp `scoreTutor` với tám trường hợp, không cần kết nối CSDL. Đối chiếu [kết quả theo lịch và ngân sách](docs/bao-cao/thi-nghiem-goi-y.tsv) với Bảng 4.4.
- `node docs/bao-cao/do-tre.cjs` cần ứng dụng mẫu ở `127.0.0.1:5000`. Mỗi API bỏ một lượt khởi động rồi đo 30 lượt liên tiếp đến khi đọc xong JSON. [Số đo gốc](docs/bao-cao/do-tre.txt) phục vụ Bảng 4.5, không phải kết quả kiểm thử tải trên môi trường thật.

## Kịch bản trình diễn

1. Khách lọc gia sư theo môn và tỉnh, xem học phí, đánh giá và lịch rảnh. Đăng ký tài khoản học viên, gia sư hoặc trung tâm, nhập mã email. Quản trị không tự đăng ký.
2. Gia sư cập nhật hồ sơ, thêm môn và lịch không chồng chéo, nộp căn cước và bằng cấp/thẻ sinh viên. Trung tâm nộp giấy phép. Quản trị duyệt hoặc từ chối có lý do. Các tài khoản mẫu đã được tạo sẵn trạng thái duyệt để trình diễn; không nộp lại giấy tờ cho tài khoản mẫu trừ khi muốn quay về chờ duyệt.
3. Học viên đăng yêu cầu. Quản trị duyệt tin. Gia sư ứng tuyển. Học viên mở **Tin của tôi** → chọn ứng viên → **Nhận gia sư**. Có thể dùng nhiều hồ sơ trình duyệt để đăng nhập đồng thời. Chỉ thành viên lớp xem liên hệ, hẹn học thử, chat, gửi tệp, xác nhận học thử, kết thúc hoặc hủy. Một đánh giá cho mỗi lớp đã xác nhận học thử.
4. Trung tâm đăng việc có số lượng và hạn. Tin đóng khi nhận đủ. Quản trị xử lý báo cáo, quản lý danh mục, khóa/mở tài khoản, xem thống kê. Nhật ký chỉ dành cho quản trị cấp cao.
5. `CONNECTION_FEE=0` mặc định tắt phí. Nếu bật, cấu hình `TRANSFER_INSTRUCTIONS` và mức phí nguyên VND; gia sư xác nhận khi ứng tuyển, nhận phiếu khi ghép lớp, gửi mã giao dịch. Quản trị kiểm tra chứng từ ngoài hệ thống rồi xác nhận hoặc trả lại. Không có cổng ngân hàng tự động. Dữ liệu kiểm thử không phát sinh chuyển tiền thật.

## Vận hành ngoài môi trường thử nghiệm

- Dùng `Dockerfile` với cấu hình môi trường riêng (không dùng nguyên Compose demo). Hoặc `npm run build:frontend` rồi `npm start`. Thiết lập `NODE_ENV=production`, `CLIENT_URL=https://...`, `DB_URI` cho replica set được xác thực, ba khóa ngẫu nhiên riêng biệt, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`. Không đưa các giá trị này vào source, Vite hoặc log. Bảo quản `ENCRYPTION_KEY` đúng 32 byte để mở được dữ liệu cũ.
- Đặt sau reverse proxy HTTPS cùng origin, chuyển tiếp cả WebSocket `/socket.io/`, giới hạn body phù hợp multipart 5 MB. Chỉ đặt `TRUST_PROXY=1` nếu đúng một proxy được tin cậy và app không thể bị truy cập trực tiếp. Kiểm tra `GET /api/v1/health`.
- Mặc định `DATA_DIR` chứa ảnh đại diện công khai và thư mục `private` tách biệt; bắt buộc gắn volume bền vững. Có thể cấu hình `PRIVATE_S3_BUCKET` cùng `AWS_REGION` và quyền IAM tối thiểu qua vai trò máy chủ. S3 chỉ chứa tài liệu riêng và tệp chat; API xác thực rồi truyền tệp. Khi chuyển kho cần di chuyển tệp cũ theo đúng khóa. Không bật đọc công khai cho bucket. Tài liệu hồ sơ dùng đường dẫn ứng dụng ký 5 phút và bắt buộc đăng nhập.
- Trước khi mở công khai: thử SMTP/S3 trên tài nguyên thật, rà soát quyền, sao lưu mã hóa và diễn tập phục hồi, thiết lập quét tệp, giám sát, chính sách lưu/xóa và kiểm thử tải. Nếu có dữ liệu Sprint 1, sao lưu và xử lý trùng số điện thoại, OTP, môn học; chuẩn hóa lương thành số, địa chỉ và phiên cũ trước khi cập nhật chỉ mục. Bản chạy được kiểm chứng trên DB mới, một tiến trình Node. Không tuyên bố đã triển khai tên miền công cộng hoặc đã được PO nghiệm thu.

## Đối chiếu mã nguồn

| Phạm vi | Nơi triển khai |
|---|---|
| US01–02 | `backend/src/controllers/auth.controller.js`, `frontend/src/pages/auth/` |
| US03–04 | `routes/profiles.js`, `services/files.js`, `dashboard/Profile.jsx`, `dashboard/Admin.jsx` |
| US05–10, US12 | `routes/catalog.js`, `services/catalog.js`, `routes/classes.js`, `Catalog.jsx`, `dashboard/Posts.jsx` |
| US11, US13–15 | `services/chat.js`, `routes/interaction.js`, `dashboard/Interactions.jsx` |
| US16–18 | `routes/admin.js`, `routes/payments.js`, `dashboard/Admin.jsx`, `dashboard/Payments.jsx` |

Tài liệu Sprint 1 trong thư mục gốc là bản lịch sử. Xem [đặc tả được giao](https://docs.google.com/document/d/1OBdl_xpcK5YsxFl_H2-qnlsY_7mFzFN606kKB0hCVQA/edit?usp=sharing) và `backend/test/workflow.test.js` để đối chiếu các trường API thật. Trên điện thoại, vuốt ngang thanh tài khoản để xem các mục tiếp theo.

## Ảnh và tài nguyên

Logo kế thừa từ dự án. Ảnh minh họa lấy từ Pexels, lưu WebP cục bộ; mã ảnh trang chủ `8617762`, avatar theo mã trong tên tệp `frontend/public/demo/`: `1181690`, `8617725`, `3769023`, `2379004`, `1181519`, `415829`, `3777943`, `774909`, `220453`, `733872`, `3769021`, `614810`. Tra nguồn theo `https://www.pexels.com/photo/<mã>/`. Các chân dung không đại diện cho danh tính hay chứng thực ngoài đời. Phông Be Vietnam Pro phân phối bằng Fontsource, biểu tượng Lucide. Ảnh giao diện trong báo cáo được chụp trực tiếp bằng Chrome từ bản Docker chạy cục bộ.
