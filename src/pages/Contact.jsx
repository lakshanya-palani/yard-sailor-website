import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PageShell } from "../components/layout/PageShell";
import { PageHeader } from "../components/layout/PageHeader";
import { FormCard, FormSection, FormActions } from "../components/layout/FormLayout";
import { Field } from "../components/ui/Field";
import { TextInput } from "../components/ui/TextInput";
import { TextArea } from "../components/ui/TextArea";
import { Button } from "../components/ui/Button";
import { FormAlert } from "../components/ui/FormAlert";
import { CONTACT_EMAIL, sendContactMessage } from "../lib/contact";

const EMPTY_FORM = { name: "", email: "", subject: "", message: "" };
const MESSAGE_MAX = 4000;

export default function Contact() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState(null);
  const inFlight = useRef(false);
  const sending = status === "sending";

  function handleChange(event) {
    const { name, value } = event.target;
    if (inFlight.current) return;
    setForm(previous => ({ ...previous, [name]: value }));
    setErrors(previous => ({ ...previous, [name]: undefined }));
    if (status === "success") setStatus(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const element = event.currentTarget;
    const invalid = {
      name: form.name.trim() ? undefined : "Enter your name.",
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? undefined : "Enter a valid email address.",
      subject: form.subject.trim() ? undefined : "Enter a subject.",
      message: form.message.trim() ? undefined : "Enter a message.",
    };
    setErrors(invalid);
    if (Object.values(invalid).some(Boolean)) {
      setStatus(null);
      requestAnimationFrame(() => element.querySelector("[aria-invalid=true]")?.focus());
      return;
    }

    inFlight.current = true;
    setStatus("sending");
    try {
      await sendContactMessage(form);
      setForm(EMPTY_FORM);
      setStatus("success");
    } catch {
      setStatus("failure");
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Contact us"
        subtitle="Tell us how we can help. We’ll reply by email."
        onBack={state?.fromHelp ? () => navigate(-1) : undefined}
        backLabel="Back to help"
      />
      <FormCard>
        <form className="contact-form" onSubmit={handleSubmit} noValidate aria-busy={sending || undefined}>
          <FormSection>
            <Field label="Name" required error={errors.name}>
              <TextInput
                id="contact-name"
                name="name"
                autoComplete="name"
                maxLength={100}
                value={form.name}
                onChange={handleChange}
                readOnly={sending}
              />
            </Field>
            <Field label="Email" required error={errors.email}>
              <TextInput
                id="contact-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                value={form.email}
                onChange={handleChange}
                readOnly={sending}
              />
            </Field>
            <Field label="Subject" required error={errors.subject}>
              <TextInput
                id="contact-subject"
                name="subject"
                maxLength={200}
                value={form.subject}
                onChange={handleChange}
                readOnly={sending}
              />
            </Field>
            <Field label="Message" required error={errors.message} count={form.message.length} max={MESSAGE_MAX}>
              <TextArea
                id="contact-message"
                name="message"
                maxLength={MESSAGE_MAX}
                value={form.message}
                onChange={handleChange}
                readOnly={sending}
              />
            </Field>
            {status === "success" && <FormAlert tone="success">Message sent.</FormAlert>}
            {status === "failure" && (
              <FormAlert>
                We couldn’t confirm delivery. Try again or <a href={`mailto:${CONTACT_EMAIL}`}>email support</a>.
              </FormAlert>
            )}
          </FormSection>
          <FormActions>
            <Button type="submit" loading={sending}>{sending ? "Sending…" : "Send message"}</Button>
          </FormActions>
        </form>
      </FormCard>
    </PageShell>
  );
}
