// Public text may contain user-entered contacts even when the DTO excludes contact fields.
const publicText = (value = '') => String(value)
  .replace(/<[^>]*>/g, '')
  .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[đã ẩn email]')
  .replace(/(?:\+?\d[\s().-]*){9,15}/g, '[đã ẩn số liên hệ]')
  .replace(/(?:https?:\/\/|www\.)\S+/gi, '[đã ẩn liên kết]')
  .replace(/(?:số nhà|số|ngõ|hẻm|ngách|địa chỉ)\s*[:#]?\s*\d[^\n,;]*/giu, '[đã ẩn địa chỉ]');
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = (value) => new RegExp(`^${escapeRegex(value)}$`, 'i');
const normalize = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
const moderationFlags = (body) => {
  const text = [body.level, body.currentLevelDesc, body.province, body.district, body.preferredSchedule, body.description].filter(Boolean).join('\n');
  const flags = [];
  if (publicText(text) !== text) flags.push('contact_or_markup');
  const keywords = ['cờ bạc', 'cá độ', 'lừa đảo', 'mua bằng', 'bán bằng', 'thi hộ', 'học hộ', ...(process.env.POST_BLOCKED_KEYWORDS || '').split(',')].map((s) => s.trim()).filter(Boolean);
  if (keywords.some((keyword) => normalize(text).includes(normalize(keyword)))) flags.push('blocked_keyword');
  return flags;
};
const subjectDto = (subject) => ({ id: String(subject._id), name: publicText(subject.name), level: publicText(subject.level) });
const requestDto = (post, privateView = false) => ({
  id: String(post._id), subjectId: String(post.subject_id._id || post.subject_id),
  subject: post.subject_id.name ? subjectDto(post.subject_id) : null,
  level: privateView ? post.level : publicText(post.level),
  currentLevelDesc: privateView ? post.current_level_desc : publicText(post.current_level_desc),
  mode: post.mode, province: publicText(post.province), district: publicText(post.district), budget: post.budget,
  sessionsPerWeek: post.sessions_per_week, preferredSchedule: privateView ? post.preferred_schedule : publicText(post.preferred_schedule),
  tutorGenderPref: post.tutor_gender_pref, description: privateView ? post.description : publicText(post.description),
  status: post.status, createdAt: post.created_at, updatedAt: post.updated_at,
  ...(privateView ? { version: post.revision || 0, rejectReason: post.reject_reason || '',
    moderationFlags: post.moderation_flags || [], reviewedAt: post.reviewed_at || null,
    history: (post.review_history || []).map((entry) => ({ action: entry.action, reason: entry.reason,
      version: entry.version, createdAt: entry.created_at })) } : {}),
});
const tutorDto = (profile) => ({
  id: String(profile.user_id), fullName: publicText(profile.full_name), avatar: profile.avatar || '',
  university: publicText(profile.university), major: publicText(profile.major), degree: publicText(profile.degree),
  occupation: profile.occupation, gender: profile.gender, experienceYears: profile.experience_years,
  bio: publicText(profile.bio), teachingMode: profile.teaching_mode,
  teachingAreas: (profile.teaching_areas || []).map(publicText), province: publicText(profile.teaching_areas?.[0] || ''),
  rateMin: profile.rate_min, rateMax: profile.rate_max, ratingAvg: profile.rating_avg, ratingCount: profile.rating_count,
  verificationStatus: 'approved',
  subjects: (profile.teaching_subjects || []).map((item) => ({
    subjectId: String(item.subject_id), name: publicText((profile.subjectRecords || []).find((s) => String(s._id) === String(item.subject_id))?.name || ''),
    level: publicText(item.level), pricePerSession: item.price_per_session,
  })),
  availability: (profile.availability || []).map((item) => ({
    dayOfWeek: item.day_of_week, startTime: item.start_time, endTime: item.end_time,
  })),
});
module.exports = { publicText, escapeRegex, exact, moderationFlags, subjectDto, requestDto, tutorDto };
