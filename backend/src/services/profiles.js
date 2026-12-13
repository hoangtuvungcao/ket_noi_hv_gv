const {
  StudentProfile,
  TutorProfile,
  Center,
  TutorDocument,
  TutorSubject,
  TutorAvailability,
  User,
} = require('../models');
const { decrypt, maskIdCard } = require('../utils/crypto.util');
const { present, assert } = require('../utils/http');
const profiles = { student: StudentProfile, tutor: TutorProfile, center: Center };
async function teaching(ids) {
  const filter = { tutor_id: { $in: ids } };
  const subjects = await TutorSubject.find(filter).populate('subject_id', 'name deleted_at').lean();
  const slots = await TutorAvailability.find(filter).sort({ day_of_week: 1, start_time: 1 }).lean();
  const grouped = new Map(ids.map((id) => [String(id), { subjects: [], availability: [] }]));
  for (const row of subjects) {
    if (row.subject_id && !row.subject_id.deleted_at)
      grouped
        .get(String(row.tutor_id))
        .subjects.push({
          subjectId: row.subject_id._id,
          name: row.subject_id.name,
          level: row.level,
          pricePerSession: row.price_per_session,
        });
  }
  for (const row of slots)
    grouped
      .get(String(row.tutor_id))
      .availability.push({
        dayOfWeek: row.day_of_week,
        startTime: row.start_time,
        endTime: row.end_time,
      });
  return grouped;
}
async function publicTutors(records) {
  const grouped = await teaching(records.map((row) => row.user_id));
  return records.map((record) => {
    const {
      userId,
      fullName,
      avatar,
      gender,
      university,
      major,
      degree,
      occupation,
      experienceYears,
      bio,
      teachingMode,
      teachingAreas,
      province,
      rateMin,
      rateMax,
      ratingAvg,
      ratingCount,
    } = present(record);
    return {
      id: userId,
      fullName,
      avatar,
      gender,
      university,
      major,
      degree,
      occupation,
      experienceYears,
      bio,
      teachingMode,
      teachingAreas,
      province,
      rateMin,
      rateMax,
      ratingAvg: ratingCount ? ratingAvg : 0,
      ratingCount,
      ...grouped.get(String(userId)),
    };
  });
}
async function getProfile(user, admin = false) {
  const Profile = profiles[user.role];
  if (!Profile) return null;
  const profile = present(await Profile.findOne({ user_id: user.id }));
  assert(profile);
  if (user.role === 'student') profile.addressDetail = decrypt(profile.addressDetail);
  if (user.role === 'center') profile.address = decrypt(profile.address);
  if (user.role === 'tutor') {
    const number = decrypt(profile.idCardNo);
    profile.idCardNo = admin ? number : maskIdCard(number);
    Object.assign(profile, (await teaching([user.id])).get(user.id));
  }
  return profile;
}
async function documents(id) {
  const rows = await TutorDocument.find({ tutor_id: id, archived_at: null }).sort({ created_at: -1 });
  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    status: row.status,
    rejectReason: row.reject_reason,
    createdAt: row.created_at,
    mime: row.mime,
  }));
}
async function pending(user) {
  await profiles[user.role].updateOne(
    { user_id: user.id },
    { verification_status: 'pending', reject_reason: '' },
  );
  await User.updateOne({ _id: user.id, status: { $ne: 'locked' } }, { status: 'pending' });
}
const active = { status: 'active', deleted_at: null, email_verified: true };
async function approved(id, role = 'tutor') {
  assert(
    (await User.exists({ _id: id, role, ...active })) &&
      (await profiles[role].exists({ user_id: id, verification_status: 'approved' })),
    'Cần có hồ sơ đã được phê duyệt.',
    403,
  );
}
module.exports = { profiles, teaching, getProfile, publicTutors, documents, pending, approved, active };
