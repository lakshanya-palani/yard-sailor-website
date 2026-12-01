import { FormSection } from "./FormLayout";
import { Skeleton } from "../ui/Skeleton";

export function FormSkeleton({ label, children }) {
  return (
    <div className="form-skeleton">
      <span className="sr-only" role="status">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

export function FormSectionSkeleton({ hint = false, stacked = false, bare = false, children }) {
  return (
    <FormSection
      stacked={stacked}
      title={bare ? undefined : <Skeleton width="min(10rem, 100%)" height={22} />}
      description={hint ? <Skeleton width="min(14rem, 100%)" height={16} /> : undefined}
    >
      {children}
    </FormSection>
  );
}

export function FormFieldSkeleton({ hint = false, multiline = false, count = false }) {
  return (
    <div className="ui-field">
      <Skeleton width="min(7rem, 100%)" height={18} />
      {hint && <Skeleton width="64%" height={16} />}
      <Skeleton height={multiline ? 130 : "var(--control-height)"} radius="var(--radius-md)" />
      {count && <Skeleton width={42} height={18} className="ui-field__count" />}
    </div>
  );
}
