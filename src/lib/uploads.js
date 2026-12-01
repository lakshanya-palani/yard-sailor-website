
import { supabase } from './supabase';

async function optimizeImage(file) {
  const bitmap = await createImageBitmap(file);

  try {
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to process image.');

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise(resolve =>
      canvas.toBlob(resolve, 'image/webp', 0.82)
    );

    if (!blob || blob.type !== 'image/webp') {
      return file;
    }

    const optimized = new File(
      [blob],
      file.name.replace(/\.[^.]+$/, '') + '.webp',
      { type: 'image/webp' }
    );

    return optimized.size < file.size ? optimized : file;
  } finally {
    bitmap.close();
  }
}

export async function uploadImage(file, kind, expectedOwnerId) {
  const sessionChanged = 'Your session has changed. Please log in again before uploading.';
  if (!expectedOwnerId) throw new Error(sessionChanged);
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024 || !file.size) {
    throw new Error('Choose a JPEG, PNG, or WebP image no larger than 5 MB.');
  }

  let uploadFile = file;

  try {
    uploadFile = await optimizeImage(file);
  } catch {
    console.warn('Image optimization failed; using original.');
  }

  // Processing can outlive the editor's account. Resolve and verify the session
  // afterwards, then pin its token so the SDK cannot use a later account's token.
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const session = sessionData?.session;
  if (sessionError || !session?.access_token || session.user?.id !== expectedOwnerId) {
    throw new Error(sessionChanged);
  }
  const token = session.access_token;
  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (authError || authData?.user?.id !== expectedOwnerId) throw new Error(sessionChanged);

  const { data, error } = await supabase.functions.invoke(
    'secure-image-upload',
    {
      body: uploadFile,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': uploadFile.type,
        'x-upload-kind': kind
      }
    }
  );

  if (error || !data?.url) {
    throw new Error('Image upload failed. Check the file limits and try again. If uploads remain unavailable, contact support.');
  }

  return data.url;
}
