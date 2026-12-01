import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTACT_EMAIL, sendContactMessage } from '../src/lib/contact.js';

const draft = {
  name: ' Sample User ',
  email: ' sample@example.test ',
  subject: ' Test\r\nlisting ',
  message: ' Synthetic support message. ',
};

test('accepts the service confirmation and sends only the support fields', async () => {
  for (const success of ['true', true]) {
    await sendContactMessage(draft, async (url, request) => {
      assert.equal(url, `https://formsubmit.co/ajax/${CONTACT_EMAIL}`);
      assert.equal(request.method, 'POST');
      assert.equal(request.headers.Accept, 'application/json');
      assert.deepEqual(JSON.parse(request.body), {
        name: 'Sample User',
        email: 'sample@example.test',
        subject: 'Test listing',
        message: 'Synthetic support message.',
        _subject: 'New Yard Sailor contact message: Test listing',
      });
      return Response.json({ success });
    });
  }
});

test('does not confirm rejected, malformed or failed submissions', async () => {
  for (const response of [
    Response.json({ success: 'false' }),
    Response.json({ success: false }),
    Response.json({ message: 'Invalid response' }),
    Response.json(null),
    new Response('<html>Error</html>'),
    Response.json({ success: true }, { status: 500 }),
  ]) {
    await assert.rejects(sendContactMessage(draft, async () => response));
  }
});
