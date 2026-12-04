import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { useToast } from "../hooks/useToast";
import { safeRedirect } from "../lib/redirect";
import { supabase } from "../lib/supabase";
import { Button } from "./ui/Button";
import { Field } from "./ui/Field";
import { FormAlert } from "./ui/FormAlert";
import { SelectField } from "./ui/SelectField";
import { TextArea } from "./ui/TextArea";
import "./ReportDialog.css";

export default function ReportDialog({ subjectId, ownerId, ...props }) {
  const { user, loading } = useAuth();
  const userId = user?.id;
  if (!subjectId || (userId && userId === ownerId)) return null;

  return <ReportForm key={`${subjectId}:${userId || "guest"}`} {...props}
    ownerId={ownerId} userId={userId} authLoading={loading} />;
}

function ReportForm({ title, table, subject, reasons, ownerId, userId, authLoading }) {
  const { pathname, search, hash } = useLocation();
  const toast = useToast();
  const dialogRef = useRef(null);
  // The reason menu renders inside the open dialog, so it needs the element itself.
  const [dialogElement, setDialogElement] = useState(null);
  const firstControl = useRef(null);
  const active = useRef(false);
  const busy = useRef(false);
  const titleId = useId();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  function openDialog() {
    if (sent || authLoading) return;
    setReason("");
    setDetails("");
    setError("");
    dialogRef.current.showModal();
    firstControl.current?.focus();
  }

  async function submitReport(event) {
    event.preventDefault();
    if (busy.current || sent || !userId) return;
    if (!reasons.some(option => option.value === reason)) {
      setError("Choose a reason for the report.");
      firstControl.current?.focus();
      return;
    }

    busy.current = true;
    setSubmitting(true);
    setError("");

    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (!active.current) return;
      if (authError && authError.name !== "AuthSessionMissingError") throw authError;

      const reporterId = data?.user?.id;
      if (!reporterId || reporterId !== userId) {
        setError("Your session changed. Sign in again to send this report.");
        return;
      }
      if (reporterId === ownerId) return;

      const { error: reportError } = await supabase.from(table).insert({
        ...subject,
        reporter_id: reporterId,
        reason,
        details: details.trim() || null,
      });
      const alreadyReported = reportError?.code === "23505";
      if (reportError && !alreadyReported) throw reportError;
      if (!active.current) return;

      setSent(true);
      dialogRef.current.close();
      toast.show(alreadyReported ? "You already reported this." : "Report sent.", { tone: "success" });
    } catch (reportError) {
      if (!active.current) return;
      const missingTable = reportError?.code === "42P01" || reportError?.code === "PGRST205";
      setError(missingTable ? "Reporting is temporarily unavailable." : "Couldn't send your report. Try again.");
    } finally {
      busy.current = false;
      if (active.current) setSubmitting(false);
    }
  }

  const returnTo = encodeURIComponent(safeRedirect(`${pathname}${search}${hash}`));

  return (
    <>
      <Button variant="ghost" className="report-dialog-trigger" aria-haspopup="dialog"
        aria-disabled={sent || undefined} disabled={authLoading} onClick={openDialog}>
        {sent ? `${title} (sent)` : title}
      </Button>
      <dialog ref={element => { dialogRef.current = element; setDialogElement(element); }} className="report-dialog" aria-labelledby={titleId}
        onCancel={event => { if (busy.current) event.preventDefault(); }}>
        {userId ? (
          <form className="report-dialog__panel" onSubmit={submitReport} noValidate>
            <h2 id={titleId}>{title}</h2>
            <Field label="Reason" required>
              <SelectField ref={firstControl} value={reason} required disabled={submitting} portalContainer={dialogElement}
                onChange={event => { setReason(event.target.value); setError(""); }}>
                <option value="">Select a reason</option>
                {reasons.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </SelectField>
            </Field>
            <Field label="Details (optional)" count={details.length} max={1000}>
              <TextArea value={details} onChange={event => setDetails(event.target.value)}
                maxLength={1000} rows={4} disabled={submitting} />
            </Field>
            {error && <FormAlert>{error}</FormAlert>}
            <div className="report-dialog__actions">
              <Button variant="secondary" disabled={submitting} onClick={() => dialogRef.current.close()}>Cancel</Button>
              <Button type="submit" loading={submitting}>{submitting ? "Sending…" : "Send report"}</Button>
            </div>
          </form>
        ) : (
          <div className="report-dialog__panel">
            <h2 id={titleId}>{title}</h2>
            <p>Sign in to send a report.</p>
            <div className="report-dialog__actions">
              <Button ref={firstControl} variant="secondary" onClick={() => dialogRef.current.close()}>Cancel</Button>
              <Button to={`/login?redirect=${returnTo}`}>Sign in</Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
