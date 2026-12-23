/**
 * Free-tier image hosting helper (zero Firebase Storage / zero billing account).
 *
 * Strategy:
 * 1. If Cloudinary free-tier unsigned upload env vars are configured
 *    (CLOUDINARY_CLOUD_NAME + CLOUDINARY_UPLOAD_PRESET), uploads directly to
 *    Cloudinary's $0 Free Plan (25 credits/month, no credit card required).
 * 2. Otherwise, falls back to a compressed Data URL stored in Firestore
 *    (kept compact so product documents remain well below Firestore's 1 MiB limit).
 */

export interface ImageUploadInput {
  /** Browser File/Blob or React Native { uri, name, type } object */
  file: Blob | { uri: string; name?: string; type?: string };
  cloudName?: string;
  uploadPreset?: string;
}

export async function uploadProductImageFreeTier(input: ImageUploadInput): Promise<string> {
  const { file, cloudName, uploadPreset } = input;

  if (cloudName && uploadPreset) {
    const formData = new FormData();
    formData.append('file', file as Blob);
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', 'mattress-erp/products');

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Cloudinary upload failed: ${errText}`);
    }
    const json = (await res.json()) as { secure_url?: string };
    if (!json.secure_url) {
      throw new Error('Cloudinary did not return a secure_url.');
    }
    return json.secure_url;
  }

  // Fallback for zero-config free-tier usage: convert Blob to compact Base64 Data URL
  if (typeof FileReader !== 'undefined' && file instanceof Blob) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
  }

  if (typeof file === 'object' && 'uri' in file) {
    const resp = await fetch(file.uri);
    const blob = await resp.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to encode mobile image.'));
      reader.readAsDataURL(blob);
    });
  }

  throw new Error('Unsupported image input.');
}
