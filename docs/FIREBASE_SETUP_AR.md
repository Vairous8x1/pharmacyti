# ربط صيدليتي بمشروع Firebase مجاني

## إعداد Web App

إعداد Web App العام موجود بالفعل في `src/firebase-config.js` حتى تعمل المعاينة والبناء دون شاشة بيضاء. قيم `apiKey` و`authDomain` و`projectId` و`storageBucket` و`messagingSenderId` و`appId` مخصصة للمتصفح وليست Service Account. لا ترسل Service Account private key أو كلمة مرور.

اختر اسماً لحزمة Android لاحقاً إذا رغبت بتغليف PWA عبر Capacitor. هذا الإصدار يعمل كويب/PWA أولاً.

## الخدمات المطلوبة

أنشئ مشروع Firebase على خطة Spark المجانية، ثم فعّل Email/Password من Authentication. أنشئ Cloud Firestore في الوضع الإنتاجي، وفعّل Storage وCloud Messaging. الخدمة المجانية لها حدود استخدام؛ لا نضع بيانات وهمية لتجاوزها.

## وضع الإعداد في المشروع

يبقى `src/firebase-config.js.example` قالباً مرجعياً، بينما يستخدم التطبيق `src/firebase-config.js` الموجود في المشروع. لا تضع Service Account أو مفاتيح Functions الخاصة داخل هذا الملف.

أنشئ `.firebaserc` من `.firebaserc.example` واستبدل `REPLACE_WITH_FIREBASE_PROJECT_ID` بمعرف المشروع. ثبّت Firebase CLI ثم نفّذ:

```bash
npm install
cd functions && npm install && cd ..
npm run build
firebase login
firebase use YOUR_PROJECT_ID
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
firebase deploy --only hosting
```

قبل نشر Functions، اضبط مفتاح OpenRouteService الجديد كسرّ خارج الكود. المفتاح القديم الموجود في الملف المرسل مكشوف ويجب إلغاؤه/تدويره، ولا تضع أي مفتاح جديد في `src/`.

## المدير الافتراضي

عند إنشاء مستخدم بالبريد `d@pharmcy.com` تنشئ Function سجل `users` بدور `admin` وتضع Custom Claim للإدارة. إذا كان بريد المدير مختلفاً، غيّر الثابت في `functions/index.js` قبل النشر.

## روابط لوحة التحكم

- Firebase Console: `https://console.firebase.google.com/`
- Project settings: `https://console.firebase.google.com/project/YOUR_PROJECT_ID/settings/general`
- Authentication: `https://console.firebase.google.com/project/YOUR_PROJECT_ID/authentication`
- Firestore: `https://console.firebase.google.com/project/YOUR_PROJECT_ID/firestore`
- Storage: `https://console.firebase.google.com/project/YOUR_PROJECT_ID/storage`
- Cloud Messaging: `https://console.firebase.google.com/project/YOUR_PROJECT_ID/settings/cloudmessaging`
- OpenRouteService: `https://openrouteservice.org/dev/#/home`
