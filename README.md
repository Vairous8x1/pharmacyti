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

بعد تجهيز المشروع، وبعد تسجيل الدخول إلى Firebase CLI، يمكن نشر قواعد Firestore وفهارسه فقط على خطة Spark:

```bash
cd functions && npm install && cd ..
npm run build
firebase deploy --only firestore:rules,firestore:indexes
firebase deploy --only hosting
```

لا تضع Service Account أو أي مفاتيح خاصة داخل الواجهة. إعدادات Web SDK العامة وبيانات Cloudinary الخاصة بالرفع غير الموقّع عامة بطبيعتها، ولا تحتوي على API secret. وظائف الخادم موجودة في `functions/` لكنها غير منشورة لأن نشرها يتطلب خطة مدفوعة؛ لذلك يجب مراجعة قواعد Firestore عند إضافة بيانات حقيقية.

## المجلدات المهمة

- `src/`: الواجهة، المصادقة، قراءة Firestore، السلة، الطلبات، والمحفظة.
- `firestore/`: قواعد Firestore وStorage والفهارس.
- `functions/`: وظائف إنشاء الطلب والشحن والتدقيق والإشعارات.
- `docs/`: مخطط البيانات وتعليمات الربط.
- `dist/`: النسخة المبنية الجاهزة للاستضافة.

## رفع الملفات والموقع

تُرفع صور الأدوية والصور الشخصية وإثباتات الشحن من داخل التطبيق إلى Cloudinary عبر Upload preset غير موقّع باسم `pharmacyti_unsigned`، دون مطالبة المستخدم بإدخال رابط أو كشف API secret. عند تأكيد كل طلب يطلب التطبيق الموقع ويرسل إحداثيات نقطة واحدة فقط، دون تتبع مستمر أو حساب مسافة. يلزم أن يبقى الـ preset مضبوطاً على Unsigned في لوحة Cloudinary.

## ملاحظة مهمة

حساب المدير أُنشئ في مشروع Firebase الحقيقي وفق بيانات المالك، ولا تُحفظ كلمة المرور في ملفات المشروع أو الحزمة. وظيفة `onUserCreated` تنشئ سجل المستخدم تلقائياً عند التسجيل وتمنح دور المدير للبريد المحدد في الكود عند نشر Functions.
