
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

export async function uploadImage(file, kind) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024 || !file.size) {
    throw new Error('Choose a JPEG, PNG, or WebP image no larger than 5 MB.');
  }

  let uploadFile = file;

  try {
    uploadFile = await optimizeImage(file);
  } catch (error) {
    console.warn('Image optimization failed; using original:', error);
  }

  const { data, error } = await supabase.functions.invoke(
    'secure-image-upload',
    {
      body: uploadFile,
      headers: {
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
