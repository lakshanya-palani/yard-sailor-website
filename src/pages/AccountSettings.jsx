import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { supabase } from '../lib/supabase';
import { AccountLayout } from '../components/layout/AccountLayout';
import { FormCard, FormSection } from '../components/layout/FormLayout';
import { FormFieldSkeleton, FormSectionSkeleton, FormSkeleton } from '../components/layout/FormSkeleton';
import { Field } from '../components/ui/Field';
import { TextInput } from '../components/ui/TextInput';
import { Button } from '../components/ui/Button';
import { FormAlert } from '../components/ui/FormAlert';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusMessage } from '../components/ui/StatusMessage';
import { useAsync } from '../hooks/useAsync';
import './AccountPages.css';

const PROVIDER_LABELS = { email: 'Email', google: 'Google', facebook: 'Facebook' };

async function loadAccount(ownerId) {
  const { data, error } = await supabase.auth.getUser();
  if (error || data?.user?.id !== ownerId) throw new Error('Unable to load your account.');
  return data.user;
}

export default function AccountSettings() {
  const { user, loading, error } = useAuth();
  return (
    <AccountLayout title="Account Settings" subtitle="Manage your sign-in methods and account security.">
      {user ? (
        <SettingsForUser
          key={user.id}
          ownerId={user.id}
          hasPasswordPlaceholder={user.identities?.some(identity => identity.provider === 'email')}
        />
      ) : loading ? <SettingsFormSkeleton />
          : <StatusMessage kind={error ? 'error' : 'empty'} title={error ? 'Unable to restore your account' : 'Sign in to manage your account'} />}
    </AccountLayout>
  );
}

function SettingsForUser({ ownerId, hasPasswordPlaceholder }) {
  const { data: user, error: loadError, loading, reload } = useAsync(() => loadAccount(ownerId), [ownerId]);
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [nonce, setNonce] = useState('');
  const [needsCode, setNeedsCode] = useState(false), [working, setWorking] = useState(null), [feedback, setFeedback] = useState(null);
  const busy = useRef(false), passwordInput = useRef(null), confirmInput = useRef(null);
  const mounted = useRef(false), codeInput = useRef(null), codeButton = useRef(null), focusAfter = useRef(null);
  const navigate = useNavigate();
  const providers = [...new Set((user?.identities || []).map(identity => identity.provider))];
  const saving = Boolean(working);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (working) return;
    focusAfter.current?.current?.focus();
    focusAfter.current = null;
  }, [working]);

  function report(section, message, tone = 'error') {
    if (mounted.current) setFeedback({ section, message, tone });
  }

  async function perform(kind, action) {
    if (busy.current) return;
    const section = kind === 'others' || kind === 'global' ? 'sessions' : 'password';
    busy.current = true;
    setWorking(kind);
    setFeedback(null);
    try {
      const { data, error } = await supabase.auth.getUser();
      if (!mounted.current) return;
      if (error || data?.user?.id !== ownerId) {
        report(section, 'Sign in again to continue.');
        return;
      }
      await action();
    } catch { report(section, 'Unable to complete this action. Try again.'); }
    finally {
      busy.current = false;
      if (mounted.current) setWorking(null);
    }
  }

  function updatePassword(event) {
    event.preventDefault(); if (busy.current) return;
    if (password.length < 8) { report('password', 'Use at least 8 characters for your new password.'); passwordInput.current?.focus(); return; }
    if (password !== confirm) { report('password', 'The passwords do not match.'); confirmInput.current?.focus(); return; }
    perform('password', async () => {
      const { error } = await supabase.auth.updateUser({ password, ...(nonce.trim() ? { nonce: nonce.trim() } : {}) });
      if (!mounted.current) return;
      if (error) {
        if (error.code === 'reauthentication_needed' || error.code === 'reauthentication_not_valid') {
          setNeedsCode(true);
          focusAfter.current = codeButton;
          report('password', 'Send a verification code, then enter it to change your password.');
        } else {
          report('password', 'Unable to change your password. Check the password requirements or sign in again.');
        }
        return;
      }
      setPassword(''); setConfirm(''); setNonce(''); setNeedsCode(false);
      report('password', 'Password updated.', 'success');
    });
  }

  function requestCode() {
    perform('verification', async () => {
      const { error } = await supabase.auth.reauthenticate();
      if (!mounted.current) return;
      if (error) { report('password', 'Unable to send a verification code. Sign in again and retry.'); return; }
      setNonce('');
      focusAfter.current = codeInput;
      report('password', 'Verification code sent. Check your confirmed contact method.', 'success');
    });
  }

  function signOut(scope) {
    perform(scope, async () => {
      const { error } = await supabase.auth.signOut({ scope });
      if (error) throw error;
      if (scope === 'others') {
        report('sessions', 'Other sessions signed out. Their existing access tokens may work until they expire.', 'success');
      } else {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (!sessionError && !data?.session) navigate('/', { replace: true });
      }
    });
  }

  if (loading) return <SettingsFormSkeleton hasPassword={hasPasswordPlaceholder} />;
  if (loadError) return <StatusMessage kind="error" title="Unable to load your account" onRetry={reload} />;

  return (
    <FormCard className="account-settings">
      <FormSection title="Connected sign-in methods" description="Manage a Google or Facebook password with that provider. Linking and unlinking providers is not available here.">
        <ul className="account-provider-list">
          {providers.length
            ? providers.map(provider => <li key={provider}>{PROVIDER_LABELS[provider] || provider}</li>)
            : <li>No sign-in methods could be listed.</li>}
        </ul>
      </FormSection>

      {providers.includes('email') && (
        <FormSection title="Change password">
          <form className="account-settings__form" onSubmit={updatePassword} aria-busy={saving}>
            <Field label="Account email (private)">
              <TextInput type="email" value={user.email || ''} readOnly />
            </Field>
            <Field label="New password" hint="Use at least 8 characters.">
              <TextInput ref={passwordInput} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} required readOnly={saving} />
            </Field>
            <Field label="Confirm new password">
              <TextInput ref={confirmInput} type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required readOnly={saving} />
            </Field>
            {needsCode && (
              <>
                <Button ref={codeButton} variant="secondary" disabled={saving} loading={working === 'verification'} onClick={requestCode}>Send verification code</Button>
                <Field label="Verification code">
                  <TextInput ref={codeInput} value={nonce} onChange={e => setNonce(e.target.value)} inputMode="numeric" autoComplete="one-time-code" required readOnly={saving} />
                </Field>
              </>
            )}
            {feedback?.section === 'password' && <FormAlert tone={feedback.tone}>{feedback.message}</FormAlert>}
            <Button type="submit" disabled={saving} loading={working === 'password'}>{working === 'password' ? 'Changing password…' : 'Change Password'}</Button>
          </form>
        </FormSection>
      )}

      <FormSection title="Sessions" description="Keep this device signed in while signing out other sessions.">
        <div className="account-settings__actions">
          <Button variant="secondary" disabled={saving} loading={working === 'others'} onClick={() => signOut('others')}>Sign Out Other Sessions</Button>
          <Button variant="danger" disabled={saving} loading={working === 'global'} onClick={() => signOut('global')}>Sign Out Everywhere</Button>
        </div>
        {feedback?.section === 'sessions' && <FormAlert tone={feedback.tone}>{feedback.message}</FormAlert>}
      </FormSection>

      <FormSection title="Account and privacy help" description="To request account deletion, email our support team. This opens your email app; it does not automatically delete your account. We may need to verify your identity.">
        <div className="account-settings__actions">
          <Button variant="secondary" href="mailto:app.yardsailor@gmail.com?subject=Yard%20Sailor%20account%20deletion%20request">Request Account Deletion</Button>
        </div>
        <p className="account-settings__links"><Link to="/privacy">Read the Privacy Policy</Link> · <Link to="/profile">Edit public profile</Link></p>
      </FormSection>
    </FormCard>
  );
}

function SettingsFormSkeleton({ hasPassword = false }) {
  return (
    <FormCard className="account-settings">
      <FormSkeleton label="Loading account settings…">
        <FormSectionSkeleton hint>
          <Skeleton width="6rem" height={18} />
        </FormSectionSkeleton>
        {hasPassword && (
          <FormSectionSkeleton>
            <FormFieldSkeleton />
            <FormFieldSkeleton hint />
            <FormFieldSkeleton />
            <Skeleton width="9rem" height={44} />
          </FormSectionSkeleton>
        )}
        <FormSectionSkeleton hint>
          <div className="account-settings__actions">
            <Skeleton width="min(12rem, 100%)" height={44} />
            <Skeleton width="min(10rem, 100%)" height={44} />
          </div>
        </FormSectionSkeleton>
        <FormSectionSkeleton hint>
          <Skeleton width="min(12rem, 100%)" height={44} />
          <Skeleton width="min(14rem, 100%)" height={16} />
        </FormSectionSkeleton>
      </FormSkeleton>
    </FormCard>
  );
}
