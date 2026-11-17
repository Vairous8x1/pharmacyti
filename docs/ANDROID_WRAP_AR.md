# تحويل صيدليتي إلى Android

الواجهة الحالية HTML/CSS/JavaScript وPWA. بعد ربط Firebase النهائي يمكن تغليف نفس الواجهة عبر Capacitor بدلاً من إعادة كتابة النظام بـ Java:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init صيدليتي com.pharmacyti.app --web-dir=dist
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

يحتاج إخراج APK إلى Android Studio وAndroid SDK. لا توجد بيانات Firebase داخل المستودع؛ سيستخدم التطبيق نفس ملف الإعداد الموجود في الواجهة عند بناء الحزمة.
