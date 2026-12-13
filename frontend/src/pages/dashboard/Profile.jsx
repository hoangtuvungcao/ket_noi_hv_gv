import { useState, useEffect } from 'react';
import { Plus, Trash2, UploadCloud } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/axiosClient';
import {
  Avatar,
  DownloadFile,
  Field,
  Submit,
  State,
  Status,
  levels,
  provinces,
  genders,
  modes,
  useData,
  useAction,
  readForm,
} from '../../components/ui';
import { Password } from '../auth/Account';
export const documentNames = {
  cccd: 'Căn cước công dân',
  degree: 'Bằng cấp',
  student_card: 'Thẻ sinh viên',
  certificate: 'Chứng chỉ',
  license: 'Giấy phép kinh doanh',
};
function Upload({ path, avatar = false, after }) {
  const action = useAction();
  const [file, setFile] = useState(null),
    [preview, setPreview] = useState(''),
    [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!file || !file.type.startsWith('image')) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const accept = 'image/png,image/jpeg,image/webp' + (avatar ? '' : ',application/pdf');
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        action.run(async () => {
          await api.post(path, data, {
            onUploadProgress: (event) => setProgress(Math.round(event.progress * 100) || 0),
          });
          form.reset();
          setFile(null);
          await after();
        }, 'Đã tải tệp lên');
      }}
    >
      {path.endsWith('documents') && (
        <Field
          label="Loại giấy tờ"
          name="type"
          options={Object.fromEntries(Object.entries(documentNames).slice(0, 4))}
        />
      )}
      <Field
        label={avatar ? 'Ảnh đại diện' : 'Tài liệu xác minh'}
        name="file"
        type="file"
        required
        accept={accept}
        onChange={(event) => {
          const selected = event.target.files[0];
          action.setError('');
          setFile(null);
          if (!selected) return;
          if (selected.size > 5 * 1024 * 1024 || !accept.split(',').includes(selected.type)) {
            event.target.value = '';
            action.setError('Tệp không hợp lệ hoặc lớn hơn 5 MB.');
            return;
          }
          setFile(selected);
        }}
      />
      <small>JPG, PNG, WebP{avatar ? '' : ' hoặc PDF'} · tối đa 5 MB</small>
      {preview && <img className="preview" src={preview} alt="Xem trước tệp" />}
      {action.busy && <progress max="100" value={progress} />}
      <div>
        <Submit className="outline" action={action}>
          <UploadCloud />
          Tải lên
        </Submit>
      </div>
    </form>
  );
}
function Documents({ base, role, after }) {
  const path = base + (role === 'center' ? '/license' : '/documents');
  const files = useData(path);
  return (
    <div className="panel stack">
      <h2>Giấy tờ xác minh</h2>
      <p>
        {role === 'center'
          ? 'Cung cấp giấy phép kinh doanh.'
          : 'Cần căn cước, bằng cấp hoặc thẻ sinh viên và ít nhất một môn dạy.'}{' '}
        Tải lại cùng loại sẽ thay thế tệp cũ.
      </p>
      <Upload
        path={path}
        after={() => {
          files.reload();
          return after();
        }}
      />
      <State source={files}>
        {(rows) =>
          rows.map((row) => (
            <div className="row between line" key={row.id}>
              <DownloadFile url={row.url}>{documentNames[row.type]}</DownloadFile>
              <Status value={row.status} />
              {row.rejectReason}
            </div>
          ))
        }
      </State>
    </div>
  );
}
const weekdays = {
  2: 'Thứ 2',
  3: 'Thứ 3',
  4: 'Thứ 4',
  5: 'Thứ 5',
  6: 'Thứ 6',
  7: 'Thứ 7',
  8: 'Chủ nhật',
};
function Teaching({ name, profile, after }) {
  const courses = name === 'subjects',
    action = useAction();
  const source = useData(courses ? '/subjects' : null);
  const [rows, update] = useState(() => profile[name]?.map(({ name: label, ...row }) => row) || []);
  const init = courses
    ? { subjectId: '', level: 'THPT', pricePerSession: 150000 }
    : { dayOfWeek: 2, startTime: '18:00', endTime: '20:00' };
  return (
    <form
      className="panel stack"
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          await api.put('/tutors/me/' + name, rows);
          await after();
        }, 'Đã lưu');
      }}
    >
      <h2>{courses ? 'Môn dạy và học phí' : 'Lịch rảnh hằng tuần'}</h2>
      {rows.map((row, index) => {
        const input = (key) => ({
          value: row[key],
          required: true,
          onChange: (event) =>
            update(
              rows.map((item, position) =>
                position === index ? { ...item, [key]: event.target.value } : item,
              ),
            ),
        });
        return (
          <div className="edit-line" key={index}>
            {courses ? (
              <>
                <Field
                  label="Môn học"
                  placeholder="Chọn môn"
                  options={Object.fromEntries(source.data?.map((row) => [row.id, row.name]) || [])}
                  {...input('subjectId')}
                />
                <Field label="Cấp học" options={levels} {...input('level')} />
                <Field label="Đồng/buổi" type="number" min={1} {...input('pricePerSession')} />
              </>
            ) : (
              <>
                <Field label="Ngày" options={weekdays} {...input('dayOfWeek')} />
                <Field label="Từ" type="time" {...input('startTime')} />
                <Field label="Đến" type="time" {...input('endTime')} />
              </>
            )}
            <button
              type="button"
              aria-label="Xóa dòng"
              className="icon danger"
              onClick={() => update(rows.filter((item, position) => position !== index))}
            >
              <Trash2 />
            </button>
          </div>
        );
      })}
      <div className="row between">
        <button type="button" className="link" onClick={() => update([...rows, init])}>
          <Plus />
          {courses ? 'Thêm môn' : 'Thêm giờ'}
        </button>
        <Submit action={action}>{courses ? 'Lưu môn dạy' : 'Lưu lịch'}</Submit>
      </div>
    </form>
  );
}
export function Profile() {
  const { user, loadUser } = useAuth();
  const base = `/${user.role}s/me`,
    action = useAction();
  const result = useData(base);
  const tutor = user.role === 'tutor',
    center = user.role === 'center';
  const after = () => {
    result.reload();
    return loadUser();
  };
  return (
    <div className="stack">
      <h1>Hồ sơ của tôi</h1>
      <State source={result}>
        {(profile) => {
          const field = (name, label, options = {}) => (
            <Field name={name} label={label} defaultValue={profile[name] || ''} {...options} />
          );
          return (
            <>
              {profile.verificationStatus && (
                <div className="panel stack">
                  <div className="row between">
                    <h3>Xác minh hồ sơ</h3>
                    <Status value={profile.verificationStatus} />
                  </div>
                  {profile.rejectReason && <p>{profile.rejectReason}</p>}
                  <small>Khi sửa thông tin hồ sơ hoặc thay giấy tờ, bạn cần chờ xét duyệt lại.</small>
                </div>
              )}
              <div className="panel row person">
                <Avatar key={user.avatar} person={user} size={96} />
                <Upload path={base + '/avatar'} avatar after={after} />
              </div>
              <form
                className="panel form-grid"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = readForm(event);
                  if (tutor)
                    data.teachingAreas = data.teachingAreas
                      .split(',')
                      .map((area) => area.trim())
                      .filter(Boolean);
                  action.run(async () => {
                    await api.put(base, data);
                    await after();
                  }, 'Đã cập nhật hồ sơ');
                }}
              >
                {center ? (
                  <>
                    {field('name', 'Tên trung tâm', { required: true })}
                    {field('businessLicenseNo', 'Mã giấy phép', { required: true })}
                    {field('phone', 'Điện thoại', { pattern: '0[0-9]{9}', required: true })}
                    {field('address', 'Địa chỉ trụ sở', { required: true })}
                    {field('description', 'Giới thiệu', { type: 'textarea', wide: true })}
                  </>
                ) : (
                  <>
                    {field('fullName', 'Họ và tên', { required: true })}
                    {field('gender', 'Giới tính', { options: genders })}
                    {field('dob', 'Ngày sinh', {
                      type: 'date',
                      defaultValue: profile.dob?.slice(0, 10),
                    })}
                    {field('province', 'Tỉnh, thành phố', {
                      options: provinces,
                      placeholder: 'Chọn tỉnh, thành phố',
                      required: true,
                    })}
                    {tutor ? (
                      <>
                        {field('idCardNo', 'Số căn cước', {
                          defaultValue: '',
                          placeholder: profile.idCardNo || '12 chữ số',
                          pattern: '[0-9]{12}',
                          required: !profile.idCardNo,
                        })}
                        {field('university', 'Trường đại học')}
                        {field('major', 'Chuyên ngành')}
                        {field('degree', 'Bằng cấp')}
                        {field('occupation', 'Nghề nghiệp')}
                        {field('experienceYears', 'Số năm kinh nghiệm', {
                          type: 'number',
                          min: 0,
                          max: 80,
                          defaultValue: profile.experienceYears || 0,
                          required: true,
                        })}
                        {field('teachingMode', 'Hình thức', { options: modes })}
                        {field('teachingAreas', 'Khu vực dạy (cách nhau bởi dấu phẩy)', {
                          defaultValue: profile.teachingAreas?.join(', '),
                        })}
                        {field('bio', 'Giới thiệu và phương pháp dạy', { wide: true, type: 'textarea' })}
                      </>
                    ) : (
                      <>
                        {field('gradeLevel', 'Lớp đang học')}
                        {field('district', 'Quận, huyện')}
                        {field('addressDetail', 'Địa chỉ chi tiết (riêng tư)', { wide: true })}
                        {field('learningGoal', 'Mục tiêu học tập', { type: 'textarea', wide: true })}
                      </>
                    )}
                  </>
                )}
                <div className="wide">
                  <Submit action={action}>Lưu hồ sơ</Submit>
                </div>
              </form>
              {tutor && (
                <>
                  <Teaching name="subjects" profile={profile} after={after} />
                  <Teaching name="availability" profile={profile} after={after} />
                </>
              )}
              {(tutor || center) && <Documents base={base} role={user.role} after={after} />}
            </>
          );
        }}
      </State>
    </div>
  );
}
export function Settings() {
  const { user, logout } = useAuth(),
    navigate = useNavigate(),
    change = useAction(),
    remove = useAction();
  return (
    <div className="stack">
      <h1>Cài đặt tài khoản</h1>
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          const data = readForm(event);
          change.run(async () => {
            await api.put('/auth/change-password', data);
            await logout();
            navigate('/login');
          }, 'Đã đổi mật khẩu. Hãy đăng nhập lại.');
        }}
      >
        <h2>Đổi mật khẩu</h2>
        <p>
          {user.email} · {user.phone}
        </p>
        <Password name="oldPassword" label="Mật khẩu hiện tại" current />
        <Password name="newPassword" label="Mật khẩu mới" />
        <div>
          <Submit action={change}>Đổi mật khẩu</Submit>
        </div>
      </form>
      {user.role !== 'admin' && (
        <form
          className="panel stack"
          onSubmit={(event) => {
            event.preventDefault();
            const data = readForm(event);
            if (confirm('Xác nhận ngừng sử dụng tài khoản?'))
              remove.run(async () => {
                await api.delete('/users/me', { data });
                await logout();
                navigate('/');
              }, 'Đã ngừng sử dụng tài khoản');
          }}
        >
          <h2>Ngừng sử dụng tài khoản</h2>
          <p>Hồ sơ bị ẩn, các phiên đăng nhập bị thu hồi. Lịch sử lớp và kiểm duyệt vẫn được lưu.</p>
          <Password current label="Xác nhận mật khẩu" />
          <div>
            <Submit action={remove} className="outline danger">
              Ngừng sử dụng
            </Submit>
          </div>
        </form>
      )}
    </div>
  );
}
