import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/axiosClient';
import {
  Empty,
  Field,
  Pagination,
  State,
  Submit,
  money,
  readForm,
  useAction,
  useData,
} from '../../components/ui';
const statuses = {
  pending: 'Chờ thanh toán',
  submitted: 'Chờ đối soát',
  paid: 'Đã thanh toán',
  cancelled: 'Đã hủy',
};
function Payment({ row, admin, reload }) {
  const action = useAction();
  return (
    <div className="line stack">
      <div className="row between">
        <strong>
          {row.reference} · {money(row.amount)}
        </strong>
        <span className="tag">{statuses[row.status]}</span>
      </div>
      <p>Mã lớp: {row.matchId}</p>
      {row.transactionId && <p>Mã giao dịch: {row.transactionId}</p>}
      {row.reason && <p>{row.reason}</p>}
      {admin && row.status === 'submitted' && (
        <form
          className="row align-end"
          onSubmit={(event) => {
            event.preventDefault();
            const body = readForm(event);
            if (
              body.action === 'confirm' &&
              !confirm('Đã kiểm tra tiền vào tài khoản và khớp mã giao dịch?')
            )
              return;
            action.run(async () => {
              await api.patch('/admin/payments/' + row.id, body);
              reload();
            }, 'Đã đối soát');
          }}
        >
          <Field
            label="Kết quả"
            name="action"
            options={{ return: 'Yêu cầu kiểm tra lại', confirm: 'Đã nhận tiền' }}
          />
          <Field label="Ghi chú" name="reason" maxLength={400} />
          <Submit action={action}>Lưu</Submit>
        </form>
      )}
      {!admin && row.status === 'pending' && (
        <form
          className="row align-end"
          onSubmit={(event) => {
            event.preventDefault();
            const body = readForm(event);
            action.run(async () => {
              await api.patch(`/payments/${row.id}/submit`, body);
              reload();
            }, 'Đã gửi mã để đối soát');
          }}
        >
          <Field label="Mã giao dịch ngân hàng" name="transactionId" required maxLength={80} />
          <Submit action={action}>Gửi đối soát</Submit>
        </form>
      )}
    </div>
  );
}
export default function Payments() {
  const { user } = useAuth(),
    admin = user.role === 'admin';
  const [page, change] = useState(1);
  const source = useData(`${admin ? '/admin/payments' : '/payments/mine'}?page=${page}`);
  return (
    <section className="stack">
      <h1>Phí kết nối</h1>
      <State source={source}>
        {(data) => (
          <div className="panel stack">
            {!data.total && <Empty>Chưa phát sinh phí kết nối</Empty>}
            {!admin && data.instructions && (
              <p>
                {data.instructions} Nội dung chuyển khoản là mã phiếu GSV. Chỉ gửi mã giao dịch sau khi
                đã chuyển khoản.
              </p>
            )}
            {data.items.map((row) => (
              <Payment key={row.id} row={row} admin={admin} reload={source.reload} />
            ))}
            <Pagination data={data} change={change} />
          </div>
        )}
      </State>
    </section>
  );
}
