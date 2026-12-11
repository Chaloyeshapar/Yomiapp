import { downloadJobsStore } from './store';

/** Height of the floating download notice plus its gap, so lists can scroll clear of it. */
export const NOTICE_SPACE = 116;

/** Extra bottom padding for a scrolling screen while a download notice floats over it. */
export const useNoticeSpace = () =>
  downloadJobsStore.useSelector((jobs) => (jobs.some((j) => j.status === 'active' || j.status === 'queued') ? NOTICE_SPACE : 0));
