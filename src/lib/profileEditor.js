export function usernameError(value) {
  return /^[A-Za-z0-9_]{3,20}$/.test(value.trim()) ? '' : 'Use 3–20 letters, numbers, or underscores.';
}
async function requireProfileOwner(client, expectedUserId) {
  const {data: auth, error: authError} = await client.auth.getUser();
  if (authError || !auth?.user || auth.user.id !== expectedUserId) throw new Error('Your account session changed. Reload this page before saving.');
  if (!auth.user.email) throw new Error('Your account needs an email address before you can save a profile. Please sign in again.');
}

export async function savePublicProfile(client, expectedUserId, draft, { resolveAvatarUrl } = {}) {
  const validation = usernameError(draft.username);
  if (validation) throw new Error(validation);
  await requireProfileOwner(client, expectedUserId);
  const username = draft.username.trim();
  const {data: existing, error: checkError} = await client.from('profiles').select('id')
    .ilike('username', username.replace(/[\\%_]/g, '\\$&')).neq('id', expectedUserId).limit(1).maybeSingle();
  if (checkError) throw new Error('Unable to check username availability. Please try again.');
  if (existing) throw new Error('This username is already taken.');
  const avatarUrl = resolveAvatarUrl ? await resolveAvatarUrl() : draft.avatar_url;
  if (resolveAvatarUrl) await requireProfileOwner(client, expectedUserId);
  const saved = {username, avatar_url: avatarUrl};
  // The database supplies the private email from the authenticated account.
  const {data, error} = await client.from('profiles').upsert({id: expectedUserId, ...saved})
    .select('username, avatar_url').single();
  if (error) throw new Error(error.code === '23505' ? 'This username is already taken.' : 'Unable to save your profile. Please try again.');
  if (!data) throw new Error('Your profile could not be confirmed. Please reload and check it.');
  return data;
}
