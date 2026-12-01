export const CONTACT_EMAIL = "app.yardsailor@gmail.com";

export async function sendContactMessage({ name, email, subject, message }, fetcher = fetch) {
  const subjectLine = subject.replace(/[\r\n]+/g, " ").trim();
  const response = await fetcher(`https://formsubmit.co/ajax/${CONTACT_EMAIL}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      name: name.trim(),
      email: email.trim(),
      subject: subjectLine,
      message: message.trim(),
      _subject: `New Yard Sailor contact message: ${subjectLine}`,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) throw new Error("Unable to send message");
  const result = await response.json();
  if (result?.success !== true && result?.success !== "true") {
    throw new Error("Unable to confirm delivery");
  }
}
