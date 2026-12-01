// Browser regression harness: no real OAuth navigation or account writes.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import SocialLogin from '../src/components/SocialLogin';
import Login from '../src/pages/Login';
import { supabase } from '../src/lib/supabase';

const report = document.querySelector('#report');
const lines = [];
function check(condition, name) {
  if (!condition) throw new Error(name);
  lines.push(`PASS ${name}`);
  report.textContent = lines.join('\n');
}
async function wait(predicate) {
  for (let i = 0; i < 150; i++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('State timed out');
}

let requests = 0, starts = 0, navigations = 0, finishOAuth;
let failSettings = false, failNavigation = false;
const busyEvents = [];
window.fetch = async input => {
  if (String(input) !== `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`) {
    throw new Error('Unexpected request blocked by test harness');
  }
  requests++;
  return failSettings
    ? new Response(null, { status: 503 })
    : Response.json({ external: { google: true, facebook: true } });
};
supabase.auth.signInWithOAuth = async () => {
  starts++;
  await new Promise(resolve => { finishOAuth = resolve; });
  return { data: { url: `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/authorize?provider=google` } };
};
function navigate() {
  if (failNavigation) throw new Error('Navigation failed. Please retry.');
  navigations++;
}
export function PasswordDestination() {
  const { pathname, search, hash } = useLocation();
  return <p id="password-destination">{pathname}{search}{hash}</p>;
}
const root = createRoot(document.querySelector('#test-root'));
root.render(<StrictMode><SocialLogin navigate={navigate} onBusy={value => busyEvents.push(value)} /></StrictMode>);

try {
  await wait(() => document.querySelectorAll('.social-button').length === 2);
  const [google, facebook] = document.querySelectorAll('.social-button');
  google.click();
  google.click();
  facebook.click();
  await wait(() => starts === 1);
  check(requests === 0 && google.disabled && facebook.disabled, 'rapid clicks start one Google attempt without any settings request');
  check(google.getAttribute('aria-busy') === 'true' && document.querySelector('[role="status"]').textContent.includes('Google'), 'pending sign-in announces Google and stays visibly busy');

  finishOAuth();
  await wait(() => navigations === 1);
  // Wait through another browser task after assign() returns. This reproduces
  // the window where the old finally block unlocked the button too early.
  await new Promise(resolve => setTimeout(resolve, 30));
  google.click();
  facebook.click();
  check(google.disabled && facebook.disabled && starts === 1 && busyEvents.at(-1) === true, 'navigation keeps both providers locked without overwriting the active flow');

  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
  await new Promise(resolve => setTimeout(resolve, 20));
  check(google.disabled, 'ordinary pageshow cannot unlock a pending redirect');
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await wait(() => !google.disabled);
  check(!facebook.disabled && busyEvents.at(-1) === false, 'Back from Google restores usable buttons');

  failSettings = true;
  facebook.click();
  await wait(() => document.querySelector('[role="alert"]')?.textContent.includes('availability'));
  check(!google.disabled && !facebook.disabled && busyEvents.at(-1) === false, 'availability failure displays an error and permits retry');
  failSettings = false;
  failNavigation = true;
  google.click();
  await wait(() => starts === 2);
  finishOAuth();
  await wait(() => document.querySelector('[role="alert"]')?.textContent.includes('Navigation failed'));
  check(!google.disabled && busyEvents.at(-1) === false, 'failed navigation unlocks sign-in for retry');
  let passwordAttempts = 0, profileUnavailable = true;
  const user = { id: 'password-fixture-user' };
  const profileChecks = [];
  supabase.auth.signInWithPassword = async () => {
    passwordAttempts++;
    return { data: { user }, error: null };
  };
  supabase.auth.getSession = async () => ({ data: { session: { user } }, error: null });
  supabase.from = table => ({
    select: fields => ({
      eq: (column, id) => ({
        maybeSingle: async () => {
          profileChecks.push({ table, fields, column, id });
          return profileUnavailable ? { data: null, error: { code: '503' } } : { data: { username: 'fixture' }, error: null };
        },
      }),
    }),
  });
  function mountPassword(path, requestedPath) {
    root.render(
      <MemoryRouter key={path} initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<Login requestedPath={requestedPath} />} />
          <Route path="*" element={<PasswordDestination />} />
        </Routes>
      </MemoryRouter>,
    );
  }
  async function submitPassword() {
    await wait(() => document.querySelector('.auth-form'));
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    for (const [name, value] of [['email', 'fixture@example.test'], ['password', 'synthetic-password']]) {
      const input = document.querySelector(`.auth-form [name=${name}]`);
      setValue.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    document.querySelector('.auth-form').requestSubmit();
  }
  const intended = '/my-postings?sort=latest#recent';
  mountPassword('/login?redirect=%2Fregister', intended);
  await submitPassword();
  await wait(() => document.querySelector('[role="alert"]')?.textContent.includes('load your profile'));
  check(!document.querySelector('.auth-form') && !document.querySelector('#password-destination')
    && document.activeElement === document.querySelector('[role="alert"] button'),
  'a profile query failure focuses the retry action without sending the user to setup');
  profileUnavailable = false;
  document.querySelector('[role="alert"] button').click();
  await wait(() => document.querySelector('#password-destination')?.textContent === intended);
  check(passwordAttempts === 1 && profileChecks.length === 2
    && profileChecks.every(({ table, fields, column, id }) => table === 'profiles' && fields === 'username' && column === 'id' && id === user.id),
    'retry checks only the profile and continues to the intended page');

  mountPassword('/login?redirect=%2FLOGIN');
  await submitPassword();
  await wait(() => document.querySelector('#password-destination')?.textContent === '/');
  check(passwordAttempts === 2, 'an auth return link cannot loop password sign-in back to the login page');

  document.title = 'Social login checks passed';
} catch (error) {
  report.textContent += `\nFAIL ${error.message}`;
  document.title = 'Social login checks FAILED';
}
