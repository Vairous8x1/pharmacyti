# صيدليتي — PHARMACYTI

منصة ويب/PWA عربية بواجهة HTML5 وCSS3 وJavaScript متصلة بمشروع Firebase `pharmacyti`. لا تستخدم النسخة بيانات وهمية؛ عند غياب إعداد Firebase تعرض شاشة ربط واضحة.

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

إعداد Web App العام موجود في `src/firebase-config.js` حتى تعمل المعاينة والبناء مباشرة. هذه القيم ليست Service Account ولا مفتاحاً خاصاً؛ حماية البيانات تعتمد على Authentication وقواعد Firestore. أنشئ `.firebaserc` من `.firebaserc.example` عند النشر. تفاصيل الخدمات والقواعد وأوامر النشر في `docs/FIREBASE_SETUP_AR.md`.

بعد تجهيز المشروع، وبعد تسجيل الدخول إلى Firebase CLI، يمكن نشر القواعد والفهارس والوظائف:

```bash
cd functions && npm install && cd ..
npm run build
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
firebase deploy --only hosting
```

لا تضع Service Account أو مفتاح OpenRouteService أو مفتاح ImageKit الخاص داخل الواجهة. مفاتيح OpenRouteService وImageKit الخاصة تُضبط كأسرار في Functions بعد تفعيل الخطة التي تسمح بتشغيل Cloud Functions. لا يتم تفعيل الفوترة تلقائياً من هذا المشروع.

## المجلدات المهمة

- `src/`: الواجهة، المصادقة، قراءة Firestore، السلة، الطلبات، والمحفظة.
- `firestore/`: قواعد Firestore وStorage والفهارس.
- `functions/`: وظائف إنشاء الطلب والشحن والمسارات والتدقيق والإشعارات.
- `docs/`: مخطط البيانات وتعليمات الربط.
- `dist/`: النسخة المبنية الجاهزة للاستضافة.

## ImageKit

تم تجهيز الواجهة للرفع الآمن إلى ImageKit Free، وتبقى الصور المرفوعة دائمة بينما رمز JWT مؤقت للحماية فقط. تشغيل الرفع الآمن في الإنتاج يحتاج نشر `imageKitAuth` مع `IMAGEKIT_PRIVATE_KEY` في Secret Manager؛ Google Cloud عرضت أن ذلك يتطلب حساب فوترة، لذلك لم تتم إضافة بطاقة أو تفعيل الفوترة.

## ملاحظة مهمة

حساب المدير أُنشئ في مشروع Firebase الحقيقي وفق بيانات المالك، ولا تُحفظ كلمة المرور في ملفات المشروع أو الحزمة. وظيفة `onUserCreated` تنشئ سجل المستخدم تلقائياً عند التسجيل وتمنح دور المدير للبريد المحدد في الكود عند نشر Functions.
