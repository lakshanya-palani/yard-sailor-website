import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { validImages } from '../lib/listingEditor';
import { supabase } from '../lib/supabase';
import { safeRedirect } from '../lib/redirect';
import { uploadImage } from '../lib/uploads';
import { savePublicProfile, usernameError } from '../lib/profileEditor';
import { AccountLayout } from '../components/layout/AccountLayout';
import { PageShell } from '../components/layout/PageShell';
import { FormActions, FormCard, FormSection } from '../components/layout/FormLayout';
import { FormFieldSkeleton, FormSectionSkeleton, FormSkeleton } from '../components/layout/FormSkeleton';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { TextInput } from '../components/ui/TextInput';
import { FormAlert } from '../components/ui/FormAlert';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusMessage } from '../components/ui/StatusMessage';
import './Profile.css';

const EMPTY = { username: '', avatar_url: '' };
const TITLE = { setup: 'Set Up Your Profile', edit: 'Edit Profile' };
const SUBTITLE = 'Your username and photo appear with your listings and conversations.';

export default function Profile({ setup = false }) {
  const { user, loading, error } = useAuth();
  if (!user) {
    return (
      <ProfilePage setup={setup}>
        {loading ? <ProfileFormSkeleton /> : (
          <StatusMessage
            kind={error ? 'error' : 'empty'}
            title={error ? 'Unable to restore your account' : 'Sign in to edit your profile'}
            action={<Link to="/login?redirect=%2Fprofile">Return to login</Link>}
          />
        )}
      </ProfilePage>
    );
  }
  return <ProfileEditor key={user.id} ownerId={user.id} setup={setup} />;
}

function ProfileEditor({ ownerId, setup }) {
  const [email, setEmail] = useState(''), [draft, setDraft] = useState(EMPTY), [saved, setSaved] = useState(EMPTY);
  const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(''), [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false), [checkingPhoto, setCheckingPhoto] = useState(false);
  const [error, setError] = useState(''), [status, setStatus] = useState(''), [touched, setTouched] = useState(false);
  const [photo, setPhoto] = useState(null), [photoError, setPhotoError] = useState('');
  const busy = useRef(false), input = useRef(null), usernameInput = useRef(null);
  const mounted = useRef(false);
  const previewUrls = useRef(new Set()), uploadedPhoto = useRef(null);
  const navigate = useNavigate(); const [params] = useSearchParams();
  const avatarSrc = photo?.preview ?? draft.avatar_url;
  const dirty = Boolean(photo) || draft.username !== saved.username || draft.avatar_url !== saved.avatar_url;
  const validation = touched ? usernameError(draft.username) : '';

  useLayoutEffect(() => {
    mounted.current = true;
    const urls = previewUrls.current;
    return () => {
      mounted.current = false;
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  // Kept as a hand-written effect (not useAsync): the retry counter re-runs it and
  // a successful load seeds two pieces of state (draft + saved) at once.
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true); setLoadError('');
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (!active || !mounted.current) return;
        if (authError || auth?.user?.id !== ownerId) throw new Error('Please log in again to edit your profile.');
        const { data, error: profileError } = await supabase.from('profiles').select('username, avatar_url').eq('id', ownerId).maybeSingle();
        if (profileError) throw new Error('Your profile could not be loaded. Please retry.');
        if (!active || !mounted.current) return;
        const initial = { username: data?.username || '', avatar_url: data?.avatar_url || '' };
        setEmail(auth.user.email || '');
        setDraft(initial);
        setSaved(initial);
      } catch (e) { if (active && mounted.current) setLoadError(e.message); }
      finally { if (active && mounted.current) setLoading(false); }
    }
    load(); return () => { active = false; };
  }, [ownerId, retry]);

  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function releasePreview(url) {
    if (previewUrls.current.delete(url)) URL.revokeObjectURL(url);
  }

  function clearPhoto() {
    releasePreview(photo?.preview);
    setPhoto(null);
    setPhotoError('');
    uploadedPhoto.current = null;
  }

  function revert() {
    clearPhoto();
    setDraft(saved);
    setTouched(false);
    setError('');
    setStatus('Changes reverted.');
  }

  function removePhoto() {
    clearPhoto();
    setDraft(value => ({ ...value, avatar_url: '' }));
    setStatus('Photo removed from preview. Save Changes to apply.');
  }

  async function choosePhoto(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || busy.current) return;
    if (!validImages([file])) {
      setPhotoError('Choose a JPEG, PNG, or WebP image up to 5 MB.');
      return;
    }
    busy.current = true;
    setCheckingPhoto(true);
    setPhotoError('');
    setError('');
    let preview;
    try {
      preview = URL.createObjectURL(file);
      previewUrls.current.add(preview);
      const image = new Image();
      image.src = preview;
      await image.decode();
      if (!mounted.current) return;
      releasePreview(photo?.preview);
      setPhoto({ file, preview });
      preview = null;
      uploadedPhoto.current = null;
      setStatus('');
    } catch {
      if (mounted.current) setPhotoError('Unable to preview this photo. Choose another image.');
    } finally {
      releasePreview(preview);
      busy.current = false;
      if (mounted.current) setCheckingPhoto(false);
    }
  }

  async function uploadSelectedPhoto() {
    if (!mounted.current) throw new Error('The profile editor was closed.');
    const cached = uploadedPhoto.current;
    if (cached?.file === photo.file) return cached.url;
    const url = await uploadImage(photo.file, 'avatars', ownerId);
    if (!mounted.current) throw new Error('The profile editor was closed.');
    uploadedPhoto.current = { file: photo.file, url };
    return url;
  }

  async function save(event) {
    event.preventDefault(); if (busy.current) return;
    setTouched(true); setError(''); setStatus('');
    if (usernameError(draft.username)) { usernameInput.current?.focus(); return; }
    busy.current = true; setSaving(true);
    try {
      const result = await savePublicProfile(supabase, ownerId, draft, {
        resolveAvatarUrl: photo ? uploadSelectedPhoto : undefined,
      });
      if (!mounted.current) return;
      clearPhoto();
      setSaved(result); setDraft(result); setStatus('Your profile changes are saved.');
      window.dispatchEvent(new Event('yardSailorProfileUpdated'));
      if (setup) navigate(safeRedirect(params.get('redirect')), { replace: true });
    } catch (e) {
      if (mounted.current) setError(e.message);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  const locked = saving || checkingPhoto;
  const body = loading ? (
    <ProfileFormSkeleton />
  ) : loadError ? (
    <StatusMessage
      kind="error"
      title={loadError}
      onRetry={() => setRetry(v => v + 1)}
      retryLabel="Retry"
      action={<Link to="/login?redirect=%2Fprofile">Return to login</Link>}
    />
  ) : (
    <>
      <FormSection title="Public profile preview" description="Only your username and photo are shown here. Your account email stays private." stacked>
        <div className="profile-identity">
          <Avatar src={avatarSrc || null} name={draft.username || 'Y'} alt="Profile photo preview" size={80} />
          <strong className="profile-identity__name">{draft.username.trim() || 'Your username'}</strong>
        </div>
        <div className="profile-photo-actions">
          <input ref={input} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose profile photo" onChange={choosePhoto} disabled={locked} />
          <Button variant="secondary" size="sm" disabled={locked} loading={checkingPhoto} onClick={() => input.current?.click()}>{checkingPhoto ? 'Checking photo…' : 'Choose Photo'}</Button>
          <Button variant="secondary" size="sm" disabled={locked || !avatarSrc} onClick={removePhoto}>Remove Photo</Button>
        </div>
        {photoError && <FormAlert>{photoError}</FormAlert>}
        <p className="profile-help">JPEG, PNG, or WebP up to 5 MB. Photos upload when you save.</p>
      </FormSection>

      <FormSection stacked>
        <form className="profile-form" onSubmit={save} noValidate aria-busy={locked}>
          <Field label="Public username" hint="3–20 letters, numbers, or underscores." error={validation} id="profile-username">
            <TextInput ref={usernameInput} value={draft.username} onChange={e => { setDraft(value => ({ ...value, username: e.target.value })); setStatus(''); }} onBlur={() => setTouched(true)} maxLength={20} autoComplete="username" disabled={locked} />
          </Field>
          <Field label="Account email (private)" id="profile-email">
            <TextInput type="email" value={email} readOnly />
          </Field>
          {error && <FormAlert tone="error">{error}</FormAlert>}
          <p role="status" className="profile-help">{status || (dirty ? 'You have unsaved changes.' : 'No unsaved changes.')}</p>
          <FormActions>
            <Button variant="secondary" disabled={locked || !dirty} onClick={revert}>Revert Changes</Button>
            <Button type="submit" disabled={locked || (!setup && !dirty)}>{saving ? 'Saving…' : setup ? 'Complete Profile' : 'Save Changes'}</Button>
          </FormActions>
        </form>
      </FormSection>
    </>
  );

  return <ProfilePage setup={setup}>{body}</ProfilePage>;
}

function ProfileFormSkeleton() {
  return (
    <FormSkeleton label="Loading profile…">
      <FormSectionSkeleton hint stacked>
        <div className="profile-identity">
          <Skeleton width={80} height={80} radius="50%" />
          <Skeleton width="min(9rem, 50%)" height={22} />
        </div>
        <div className="profile-photo-actions">
          <Skeleton width="7rem" height={36} />
          <Skeleton width="7rem" height={36} />
        </div>
        <Skeleton width="min(17rem, 100%)" height={16} />
      </FormSectionSkeleton>
      <FormSectionSkeleton bare stacked>
        <div className="profile-form">
          <FormFieldSkeleton hint />
          <FormFieldSkeleton />
          <Skeleton width="min(9rem, 100%)" height={16} />
          <FormActions>
            <Skeleton width="8rem" height={44} />
            <Skeleton width="8rem" height={44} />
          </FormActions>
        </div>
      </FormSectionSkeleton>
    </FormSkeleton>
  );
}

function ProfilePage({ setup, children }) {
  if (setup) {
    return (
      <PageShell width="narrow">
        <FormCard title={TITLE.setup} subtitle={SUBTITLE} headingAs="h1">{children}</FormCard>
      </PageShell>
    );
  }
  return (
    <AccountLayout title={TITLE.edit} subtitle={SUBTITLE}>
      <FormCard className="profile-card">{children}</FormCard>
    </AccountLayout>
  );
}
