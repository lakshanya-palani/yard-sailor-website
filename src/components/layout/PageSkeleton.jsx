import { PageShell } from './PageShell';
import { Skeleton } from '../ui/Skeleton';

export function PageSkeleton({ label = 'Loading page…' }) {
  return (
    <PageShell className="ui-page-skeleton">
      <div className="ui-page-skeleton__content" role="status">
        <span className="sr-only">{label}</span>
        <Skeleton width="min(75%, 340px)" height="clamp(34px, 5vw, 50px)" />
        <Skeleton width="min(90%, 480px)" height={18} />
        <Skeleton className="ui-page-skeleton__body" height="clamp(160px, 30vw, 280px)" radius="var(--radius-lg)" />
      </div>
    </PageShell>
  );
}
