import { useLayoutEffect, useRef } from "react";
import { useConfirm } from "../../hooks/useConfirm";
import { FormActions, FormCard, FormGrid } from "../layout/FormLayout";
import { FormFieldSkeleton, FormSectionSkeleton, FormSkeleton } from "../layout/FormSkeleton";
import { PageHeader } from "../layout/PageHeader";
import { PageShell } from "../layout/PageShell";
import { Button } from "../ui/Button";
import { FormAlert } from "../ui/FormAlert";
import { Skeleton } from "../ui/Skeleton";
import { StatusMessage } from "../ui/StatusMessage";
import "./ImageUploader.css";
import "./ListingFormPage.css";

/**
 * Page frame shared by the create/edit listing forms: header, card, error alert and
 * Cancel/submit actions. The page owns submission and draft restoration.
 */
export function ListingFormPage({
  title,
  onSubmit,
  loading = false,
  type,
  message,
  submitting = false,
  submitLabel,
  submittingLabel,
  onCancel,
  discardOnCancel,
  children,
}) {
  const confirm = useConfirm();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function cancel() {
    if (!discardOnCancel) {
      onCancel();
      return;
    }
    const leavingDraft = discardOnCancel === "photos";
    const discard = await confirm({
      title: leavingDraft ? "Leave this draft?" : "Discard your changes?",
      body: leavingDraft ? "Add your photos again when you return." : undefined,
      confirmLabel: leavingDraft ? "Leave draft" : "Discard changes",
      cancelLabel: "Keep editing",
      tone: "danger",
    });
    if (discard && mounted.current) onCancel();
  }

  return (
    <ListingFormFrame title={title}>
      {loading ? <ListingFormSkeleton type={type} /> : (
        <form onSubmit={onSubmit} aria-busy={submitting || undefined}>
          <fieldset disabled={submitting} className="fieldset-reset">
            {children}
            {message && <FormAlert className="listing-form__alert">{message}</FormAlert>}
            <FormActions>
              <Button variant="secondary" onClick={cancel}>Cancel</Button>
              <Button type="submit" loading={submitting}>{submitting ? submittingLabel : submitLabel}</Button>
            </FormActions>
          </fieldset>
        </form>
      )}
    </ListingFormFrame>
  );
}

function ListingFormFrame({ title, children }) {
  return (
    <PageShell>
      <div className="listing-form">
        <PageHeader title={title} />
        <FormCard>{children}</FormCard>
      </div>
    </PageShell>
  );
}

export function ListingFormLoading({ title, type }) {
  return (
    <ListingFormFrame title={title}>
      <ListingFormSkeleton type={type} />
    </ListingFormFrame>
  );
}

function ListingFormSkeleton({ type }) {
  const yardSale = type === "yard-sale";
  return (
    <FormSkeleton label={yardSale ? "Loading yard sale form…" : "Loading item form…"}>
      <FormSectionSkeleton hint>
        <div className="listing-uploader__grid">
          <Skeleton className="listing-form__photo-placeholder" height="auto" />
        </div>
      </FormSectionSkeleton>
      <FormSectionSkeleton>
        <FormFieldSkeleton count />
        <FormFieldSkeleton multiline count />
        {!yardSale && (
          <FormGrid>
            <FormFieldSkeleton />
            <FormFieldSkeleton />
            <FormFieldSkeleton />
            <FormFieldSkeleton />
          </FormGrid>
        )}
      </FormSectionSkeleton>
      <FormSectionSkeleton hint>
        {yardSale && <FormFieldSkeleton hint />}
        <FormGrid>
          {yardSale ? <><FormFieldSkeleton /><FormFieldSkeleton /></> : (
            <><Skeleton height={60} /><Skeleton height={60} /></>
          )}
        </FormGrid>
      </FormSectionSkeleton>
      <FormActions>
        <Skeleton width="7rem" height={44} />
        <Skeleton width="9rem" height={44} />
      </FormActions>
    </FormSkeleton>
  );
}

/** Signed-out and load-error states use the compact status panel. */
export function ListingFormStatus({ kind = "empty", children, onRetry, backTo, backLabel }) {
  return (
    <PageShell width="narrow">
      <StatusMessage
        kind={kind}
        title={children}
        titleAs="h1"
        onRetry={onRetry}
        action={backTo && <Button to={backTo} variant="secondary">{backLabel}</Button>}
      />
    </PageShell>
  );
}
