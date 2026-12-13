const assert = require('node:assert/strict');
const { scoreTutor } = require('../../backend/src/services/catalog');

const tutor = {
  id: 'gia-su-mau',
  province: 'Đắk Lắk',
  teachingAreas: [],
  teachingMode: 'both',
  subjects: [{ subjectId: 'toan', level: 'THPT', pricePerSession: 180000 }],
  availability: [{ dayOfWeek: 2, startTime: '18:00', endTime: '21:00' }],
  ratingCount: 0,
};
const request = {
  subject_id: 'toan',
  level: 'THPT',
  province: 'Đắk Lắk',
  mode: 'online',
};
const scenarios = [
  ['A', 'Thứ 2 19:00', 200000, 90],
  ['B', 'Thứ 2 18:00', 200000, 90],
  ['C', 'Thứ 2 21:00', 200000, 80],
  ['D', 'Thứ 2 19:00', 180000, 90],
  ['E', 'Thứ 2 19:00', 179999, 75],
  ['F', 'Thứ 2 21:00', 179999, 65],
  ['G', 'Thứ 2', 200000, 90],
  ['H', 'Thứ 3 19:00', 200000, 80],
];

console.log('Mã\tLịch yêu cầu\tNgân sách (đ)\tĐiểm\tLý do');
for (const [id, schedule, budget, expected] of scenarios) {
  const { score, reasons } = scoreTutor(tutor, { ...request, preferred_schedule: schedule, budget });
  assert.equal(score, expected, `Điểm khác dự kiến ở trường hợp ${id}`);
  console.log([id, schedule, budget, score, reasons.join('; ')].join('\t'));
}
