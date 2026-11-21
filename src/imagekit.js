import { httpsCallable } from 'firebase/functions';
import { functions, firebaseReady } from './firebase.js';
import { imageKitConfig, imageKitReady } from './imagekit-config.js';

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export function imageKitStatus() {
  if (!firebaseReady) return { ready: false, message: 'Firebase غير مهيأ بعد.' };
  if (!imageKitReady) return { ready: false, message: 'أضف إعدادات ImageKit العامة إلى متغيرات البيئة.' };
  return { ready: true, message: 'ImageKit جاهز للرفع الآمن.' };
}

export async function uploadMedicineImage(file, { folder = '/pharmacyti/medicines' } = {}) {
  if (!file || !file.type?.startsWith('image/')) throw new Error('اختر ملف صورة صالحاً.');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('حجم الصورة يتجاوز 25MB في الخطة المجانية.');
  const status = imageKitStatus();
  if (!status.ready) throw new Error(status.message);

  const fileName = file.name.replace(/[^\w.\-\u0600-\u06ff ]/g, '-').slice(0, 120) || `medicine-${Date.now()}.jpg`;
  const uploadPayload = { fileName, useUniqueFileName: 'true', folder };
  const auth = await httpsCallable(functions, 'imageKitAuth')({ uploadPayload, expire: 3600 });
  const formData = new FormData();
  formData.append('file', file);
  formData.append('fileName', fileName);
  formData.append('useUniqueFileName', 'true');
  formData.append('folder', folder);
  formData.append('token', auth.data.token);

  const response = await fetch('https://upload.imagekit.io/api/v2/files/upload', { method: 'POST', body: formData });
  if (!response.ok) throw new Error('تعذر رفع الصورة إلى ImageKit.');
  const uploaded = await response.json();
  return { url: uploaded.url, fileId: uploaded.fileId, name: uploaded.name, thumbnailUrl: uploaded.thumbnailUrl || uploaded.url };
}

export { imageKitConfig };
