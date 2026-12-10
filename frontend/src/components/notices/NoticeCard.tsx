import type { NoticeResponseDto } from '@/types/notice';
import { tabForAudience } from '@/lib/notice-tabs';
import PollCard from './PollCard';
import DeleteNoticeControl from './DeleteNoticeControl';

export default function NoticeCard({ notice, canDelete = false, onDelete }: {
  notice: NoticeResponseDto;
  canDelete?: boolean;
  onDelete?: (notice: NoticeResponseDto) => Promise<void>;
}) {
  const date = new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Colombo',
  }).format(new Date(notice.createdAt));
  const initials = notice.authorName.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('');
  const academics = tabForAudience(notice.audience) === 'ACADEMICS';
  const scope = notice.audience === 'GENERAL' ? 'General · All campus'
    : notice.audience === 'FACULTY' ? `Faculty · ${notice.facultyName}`
    : notice.audience === 'BATCH' ? `Batch ${notice.batchNumber} · All degrees`
    : `${notice.degreeName ?? 'Your degree'} · Your batch`;
  return (
    <article className="min-w-0 rounded-[20px] border border-slate-200/80 bg-white p-5 shadow-[0_7px_18px_rgba(26,51,77,0.04)] sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <span className={`rounded-full px-3 py-1 text-[11px] font-semibold ${academics
          ? 'bg-indigo-50 text-indigo-700' : 'bg-cyan-50 text-cyan-800'}`}>
          {academics ? 'Academics' : 'Campus Life'}
        </span>
        <time dateTime={notice.createdAt} className="text-xs text-slate-500">{date} · Sri Lanka</time>
      </div>
      <h3 className="break-words text-lg font-bold tracking-tight text-[#172D49] sm:text-xl">{notice.title}</h3>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600 [overflow-wrap:anywhere]">{notice.content}</p>
      {notice.poll && <PollCard poll={notice.poll} />}
      <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-50 text-xs font-bold text-cyan-800">{initials}</span>
          <span className="break-words text-xs font-medium text-[#3E6289]">{notice.authorName}</span>
        </div>
        <span className="max-w-full break-words rounded-full bg-slate-100 px-3 py-1 text-xs text-[#3E6289]">
          {scope}
        </span>
      </footer>
      {canDelete && onDelete && <DeleteNoticeControl notice={notice} onDelete={onDelete} />}
    </article>
  );
}