const { production, connect } = require('../src/config');
const mongoose = require('mongoose');
const {
  User,
  Subject,
  StudentProfile,
  TutorProfile,
  TutorSubject,
  TutorAvailability,
  Center,
  ClassRequest,
  CenterJob,
  Application,
  Match,
  Conversation,
  Message,
  Notification,
  Review,
  AuditLog,
} = require('../src/models');
const { encrypt } = require('../src/utils/crypto.util');
const catalog = [
  'Toán',
  'Tiếng Anh',
  'Vật lý',
  'Hóa học',
  'Ngữ văn',
  'Sinh học',
  'Tin học',
  'Tiếng Nhật',
  'Tiếng Trung',
  'Piano',
  'Lịch sử',
  'Địa lý',
];
const roster = [
  [
    'Nguyễn Minh Anh',
    'ĐH Sư phạm Hà Nội',
    1,
    'Hà Nội',
    1181690,
    180000,
    6,
    'female',
    'Luyện phát âm, đọc hiểu và viết luận qua bài tập theo chủ đề. Mỗi tuần, mình cùng học viên xem lại lỗi sai và đặt mục tiêu cho tuần tới.',
  ],
  [
    'Trần Quốc Huy',
    'ĐH Bách khoa TP.HCM',
    0,
    'TP. Hồ Chí Minh',
    8617725,
    200000,
    8,
    'male',
    'Hướng dẫn giải toán bằng hình vẽ và ví dụ gần gũi. Học viên được luyện các dạng đề theo từng chuyên đề và nhận bài chữa chi tiết.',
  ],
  [
    'Lê Thu Hà',
    'ĐH Khoa học Tự nhiên',
    2,
    'Đà Nẵng',
    3769023,
    150000,
    4,
    'female',
    'Mình dùng mô phỏng và thí nghiệm nhỏ để giải thích các khái niệm vật lý trước khi luyện bài tập.',
  ],
  [
    'Phạm Đức Minh',
    'ĐH Sư phạm TP.HCM',
    3,
    'TP. Hồ Chí Minh',
    2379004,
    220000,
    7,
    'male',
    'Ôn tập kiến thức nền, cân bằng phương trình và luyện các dạng bài tính toán từ cơ bản đến nâng cao.',
  ],
  [
    'Vũ Khánh Linh',
    'ĐH Sư phạm Hà Nội',
    4,
    'Hà Nội',
    1181519,
    160000,
    5,
    'female',
    'Đọc tác phẩm cùng học viên, lập dàn ý, sửa từng đoạn văn và rèn diễn đạt bằng ngôn ngữ của chính mình.',
  ],
  [
    'Đặng Mai Phương',
    'ĐH Ngoại ngữ Đà Nẵng',
    7,
    'Đà Nẵng',
    415829,
    240000,
    6,
    'female',
    'Luyện giao tiếp với tình huống thực tế, xây dựng vốn từ và phản xạ nghe nói.',
  ],
  [
    'Đỗ Hoàng Nam',
    'ĐH Công nghệ Thông tin',
    6,
    'Cần Thơ',
    3777943,
    190000,
    3,
    'male',
    'Học lập trình qua các bài tập nhỏ, tập đọc lỗi và chia bài toán thành các phần dễ kiểm tra.',
  ],
  [
    'Bùi Hương Giang',
    'ĐH Ngoại thương',
    1,
    'Hà Nội',
    774909,
    210000,
    5,
    'female',
    'Học tiếng Anh theo mục tiêu cá nhân, kết hợp nghe chủ động và thực hành qua hội thoại.',
  ],
  [
    'Nguyễn Anh Khoa',
    'ĐH Sư phạm Đà Nẵng',
    0,
    'Đà Nẵng',
    220453,
    170000,
    6,
    'male',
    'Củng cố đại số và hình học bằng bài tập vừa sức, ôn thi chuyển cấp theo chuyên đề.',
  ],
  [
    'Trương Minh Thư',
    'ĐH Khoa học Tự nhiên',
    5,
    'Huế',
    733872,
    140000,
    4,
    'female',
    'Học qua hình ảnh, sơ đồ di truyền và bài tập tình huống.',
  ],
  [
    'Hồ Bảo Ngọc',
    'ĐH Hà Nội',
    8,
    'Hà Nội',
    3769021,
    230000,
    4,
    'female',
    'Rèn phát âm và luyện phản xạ giao tiếp theo chủ đề.',
  ],
  [
    'Phan Nhật Quang',
    'Nhạc viện TP.HCM',
    9,
    'TP. Hồ Chí Minh',
    614810,
    300000,
    8,
    'male',
    'Luyện kỹ thuật ngón, đọc bản nhạc và thực hành với những bài nhạc bạn yêu thích.',
  ],
];
const day = 86400000;
const date = (days) => new Date(Date.now() - days * day);
async function seed() {
  const demo = process.argv.includes('--demo');
  if (demo && (production || !process.env.DB_URI.includes('_demo?')))
    throw Error('Chỉ tạo mẫu trên DB có hậu tố _demo, ngoài production.');
  await connect();
  const subjects = [];
  for (const name of catalog)
    subjects.push(
      await Subject.findOneAndUpdate(
        { name, deleted_at: null },
        { $setOnInsert: { name, level: 'Mọi cấp' } },
        { upsert: true, new: true },
      ),
    );
  if (!demo) {
    if (
      process.env.ADMIN_EMAIL &&
      process.env.ADMIN_PASSWORD?.length >= 12 &&
      !(await User.exists({ email: process.env.ADMIN_EMAIL }))
    )
      await User.create({
        email: process.env.ADMIN_EMAIL,
        password_hash: process.env.ADMIN_PASSWORD,
        role: 'admin',
        super_admin: true,
        status: 'active',
        email_verified: true,
      });
    return;
  }
  if (await User.exists({})) throw Error('Cần DB mẫu chưa có tài khoản. Không sửa dữ liệu đã tồn tại.');
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 10) throw Error('Đặt DEMO_PASSWORD từ 10 ký tự.');
  let number = 0;
  const user = (role, name, age) =>
    User.create({
      role,
      email: `${name}@example.test`,
      phone: `090000${String(++number).padStart(4, '0')}`,
      password_hash: password,
      status: 'active',
      super_admin: role === 'admin',
      email_verified: true,
      created_at: date(age),
    });
  const admin = await user('admin', 'admin', 20);
  const student = await user('student', 'hocvien', 19);
  const center = await user('center', 'trungtam', 15);
  await StudentProfile.create({
    user_id: student.id,
    full_name: 'Trần Minh Châu',
    province: 'Hà Nội',
    district: 'Cầu Giấy',
    grade_level: 'Lớp 10',
    learning_goal: 'Cải thiện kỹ năng nghe và nói tiếng Anh.',
  });
  await Center.create({
    user_id: center.id,
    name: 'Trung tâm Học Mở',
    description: 'Lớp nhóm nhỏ cho học sinh phổ thông.',
    verification_status: 'approved',
    address: encrypt('Cầu Giấy, Hà Nội'),
    phone: center.phone,
  });
  const tutors = [];
  for (const [
    index,
    [name, university, subject, province, photo, rate, years, gender, bio],
  ] of roster.entries()) {
    const tutor = await user('tutor', index ? `giasu${index + 1}` : 'giasu', 14 - index);
    tutors.push(tutor);
    const count = index < 4 ? 4 - index : 0;
    await TutorProfile.create({
      user_id: tutor.id,
      full_name: name,
      university,
      major: catalog[subject],
      degree: 'Cử nhân',
      occupation: 'Giáo viên',
      province,
      teaching_areas: [province],
      teaching_mode: index % 3 === 2 ? 'online' : 'both',
      bio,
      avatar: `/demo/${photo}.webp`,
      rate_min: rate,
      rate_max: rate + 30000,
      experience_years: years,
      gender,
      verification_status: 'approved',
      rating_count: count,
      rating_avg: count ? 5 : 0,
      created_at: date(14 - index),
    });
    for (const [offset, level] of ['THCS', 'THPT'].entries())
      await TutorSubject.create({
        tutor_id: tutor.id,
        subject_id: subjects[subject].id,
        level,
        price_per_session: rate + 30000 * offset,
      });
    for (const weekday of [2, 4, 6])
      await TutorAvailability.create({
        tutor_id: tutor.id,
        day_of_week: weekday,
        start_time: '18:00',
        end_time: '21:00',
      });
    await AuditLog.create({
      actor_id: admin.id,
      action: 'approve',
      target_type: 'tutor',
      target_id: tutor.id,
      created_at: date(13 - index),
    });
  }
  const requests = [];
  const goals = [
    'Củng cố ngữ pháp và luyện giao tiếp theo chủ đề hằng tuần.',
    'Ôn thi vào lớp 10, cần hỗ trợ phần hình học và phương trình.',
    'Ôn tập cơ học và điện học, ưu tiên bài tập thực hành.',
    'Luyện cân bằng phản ứng và giải các bài tập hóa vô cơ.',
    'Hướng dẫn đọc hiểu và lập dàn ý cho bài nghị luận.',
    'Luyện nói tiếng Nhật căn bản và ôn từ vựng theo chủ đề.',
    'Học lập trình Python từ cơ bản qua dự án nhỏ.',
  ];
  for (const [index, goal] of goals.entries()) {
    const [, , subject, province, , rate] = roster[index];
    const post = await ClassRequest.create({
      student_id: student.id,
      subject_id: subjects[subject].id,
      level: index % 2 ? 'THCS' : 'THPT',
      mode: index % 2 ? 'offline' : 'online',
      province,
      district: ['Cầu Giấy', 'Bình Thạnh', 'Hải Châu', 'Quận 3'][index % 4],
      budget: rate + 40000,
      sessions_per_week: 2,
      preferred_schedule: 'Thứ 2, thứ 4 · 19:00',
      description: goal,
      status: index === 6 ? 'pending_review' : 'open',
      created_at: date(index + 1),
    });
    requests.push(post);
  }
  for (const index of [0, 7])
    await Application.create({
      tutor_id: tutors[index].id,
      target_type: 'class_request',
      target_id: requests[0].id,
      message: 'Tôi có thể dạy theo khung giờ của lớp và chuẩn bị bài đánh giá đầu vào.',
    });
  for (const [index, subject] of [0, 1, 2, 4].entries())
    await CenterJob.create({
      center_id: center.id,
      subject_id: subjects[subject].id,
      level: 'THPT',
      salary: 250000 + 10000 * index,
      requirements: 'Phụ trách nhóm 6–8 học viên, chuẩn bị giáo án và theo dõi tiến độ từng tuần.',
      location: 'Cầu Giấy, Hà Nội',
      province: 'Hà Nội',
      schedule: 'Thứ 3 và thứ 5 · 18:30',
      quantity: 2,
      deadline: date(-30),
      status: 'open',
      created_at: date(index + 1),
    });
  for (let index = 0; index < 4; index++) {
    for (let order = 0; order < 4 - index; order++) {
      const source = await ClassRequest.create({
        student_id: student.id,
        subject_id: subjects[roster[index][2]].id,
        level: 'THCS',
        province: 'Hà Nội',
        district: 'Cầu Giấy',
        budget: 180000,
        status: 'closed',
        created_at: date(13 - index - order),
      });
      const match = await Match.create({
        student_id: student.id,
        tutor_id: tutors[index].id,
        source_id: source.id,
        fee: 180000,
        status: 'finished',
        created_at: date(12 - index - order),
      });
      await Conversation.create({
        match_id: match.id,
        participants: [student.id, tutors[index].id],
        last_message_at: date(10 - index - order),
      });
      await Review.create({
        match_id: match.id,
        reviewer_id: student.id,
        reviewee_id: tutors[index].id,
        rating: 5,
        comment: [
          'Giải thích dễ hiểu và chữa kỹ từng lỗi sau giờ học.',
          'Lịch học đều đặn, bài tập phù hợp với trình độ.',
          'Mình đã tự tin hơn khi làm bài kiểm tra trên lớp.',
          'Cảm ơn thầy cô đã giúp mình lên kế hoạch ôn tập.',
        ][order],
        created_at: date(9 - index - order),
      });
    }
  }
  const source = await ClassRequest.create({
    student_id: student.id,
    subject_id: subjects[0].id,
    level: 'THPT',
    province: 'Hà Nội',
    district: 'Cầu Giấy',
    budget: 200000,
    preferred_schedule: 'Thứ 2, thứ 4 · 19:00',
    status: 'closed',
    created_at: date(3),
  });
  const match = await Match.create({
    student_id: student.id,
    tutor_id: tutors[1].id,
    source_id: source.id,
    fee: 200000,
    status: 'trial',
    trial_date: date(-1),
    created_at: date(2),
  });
  const room = await Conversation.create({
    match_id: match.id,
    participants: [student.id, tutors[1].id],
    last_message: 'Được nhé, mình sẽ gửi đề trước buổi học.',
  });
  for (const [index, content] of [
    'Chào Châu, mình bắt đầu học thử lúc 19 giờ nhé?',
    'Vâng ạ. Em muốn ôn phần hàm số trước, được không thầy?',
    'Được nhé, mình sẽ gửi đề trước buổi học.',
  ].entries())
    await Message.create({
      conversation_id: room.id,
      sender_id: index === 1 ? student.id : tutors[1].id,
      content,
      created_at: new Date(Date.now() - (4 - index) * 60000),
    });
  await Notification.create({
    user_id: student.id,
    type: 'application',
    content: 'Có 2 gia sư ứng tuyển lớp Tiếng Anh của bạn.',
    link: '/dashboard/posts/request/' + requests[0].id,
  });
}
seed()
  .then(() => console.log('Đã khởi tạo dữ liệu.'))
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
