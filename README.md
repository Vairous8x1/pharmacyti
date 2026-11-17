# صيدليتي — PHARMACYTI

منصة ويب/PWA عربية بواجهة HTML5 وCSS3 وJavaScript متصلة بـ Firebase عند إضافة إعداد المشروع الحقيقي. النسخة الحالية لا تستخدم بيانات وهمية؛ عند غياب إعداد Firebase تعرض شاشة ربط واضحة.

## التشغيل المحلي

يتطلب المشروع Node.js. نفّذ الأوامر التالية من جذر المشروع:

```bash
npm install
npm run dev
```

ثم افتح عنوان Vite المحلي. لبناء نسخة الإنتاج:

```bash
npm run build
```

ستجد النسخة الجاهزة داخل `dist/`.

## ربط Firebase

انسخ `src/firebase-config.js.example` إلى `src/firebase-config.js`، ثم ضع قيم Web App الحقيقية من Firebase Console. أنشئ `.firebaserc` من `.firebaserc.example`. تفاصيل الخدمات والقواعد وأوامر النشر في `docs/FIREBASE_SETUP_AR.md`.

بعد تجهيز المشروع:

```bash
cd functions && npm install && cd ..
npm run build
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
firebase deploy --only hosting
```

لا تضع Service Account أو مفتاح OpenRouteService داخل الواجهة. مفتاح OpenRouteService يُضبط كسِر في Functions بعد تدوير المفتاح المكشوف سابقاً.

## المجلدات المهمة

- `src/`: الواجهة، المصادقة، قراءة Firestore، السلة، الطلبات، والمحفظة.
- `firestore/`: قواعد Firestore وStorage والفهارس.
- `functions/`: وظائف إنشاء الطلب والشحن والمسارات والتدقيق والإشعارات.
- `docs/`: مخطط البيانات وتعليمات الربط.
- `dist/`: النسخة المبنية الجاهزة للاستضافة.

## ملاحظة مهمة

لم يتم إنشاء أي سجل بيانات أو حساب مدير وهمي. Function `onUserCreated` تنشئ سجل المستخدم تلقائياً عند التسجيل؛ وتمنح دور المدير فقط للبريد المحدد في الكود بعد تفعيل Functions في مشروعك الحقيقي.
