// إعدادات الرفع العامة فقط؛ لا يحتوي هذا الملف على أي مفتاح سري.
export const cloudinaryConfig = Object.freeze({
  cloudName: 'ucyv7lpd',
  uploadPreset: 'pharmacyti_unsigned'
});

export const cloudinaryReady = Boolean(
  cloudinaryConfig.cloudName && cloudinaryConfig.uploadPreset
);
