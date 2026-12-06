# معلومات مشروع Firebase الحالي

تم إنشاء المشروع وربط تطبيق ويب به من حساب Google المسجل في Firebase Console.

| العنصر | القيمة |
|---|---|
| اسم المشروع | Pharmacyti |
| Project ID | `pharmacyti` |
| الخطة الحالية | Spark — No-cost ($0/month) |
| تطبيق الويب | Pharmacyti Web |
| Auth domain | `pharmacyti.firebaseapp.com` |
| Storage bucket | `pharmacyti.firebasestorage.app` |
| Messaging sender ID | `309992078709` |
| Firebase App ID | `1:309992078709:web:40ffa8850f4ff1c6e7a73c` |

إعدادات Web SDK موجودة في `src/firebase-config.js` ومضمنة كي لا تتوقف المعاينة بسبب ملف إعداد مفقود. هذه القيم مخصصة لتطبيق الويب وليست مفاتيح Service Account. لا تضع أي Service Account أو مفتاح OpenRouteService داخل الواجهة.

## روابط المشروع

- [لوحة المشروع](https://console.firebase.google.com/project/pharmacyti/overview)
- [إعدادات المشروع](https://console.firebase.google.com/project/pharmacyti/settings/general)
- [تطبيقات المشروع](https://console.firebase.google.com/project/pharmacyti/settings/general)
- [Authentication](https://console.firebase.google.com/project/pharmacyti/authentication)
- [Firestore](https://console.firebase.google.com/project/pharmacyti/firestore)
- [Storage](https://console.firebase.google.com/project/pharmacyti/storage)
- [Cloud Messaging](https://console.firebase.google.com/project/pharmacyti/settings/cloudmessaging)

## تنبيه التكلفة

تم التحقق من أن المشروع حالياً على Spark المجانية. لا يمكن ضمان مجانية مدى الحياة لأن Google قد تغير الحدود والسياسات. لم يتم تفعيل الفوترة أو الترقية إلى Blaze. إنشاء Firestore أو Storage قد يطلب اختيار موقع بيانات لا يمكن تغييره لاحقاً، لذلك يجب تأكيد الموقع قبل إنشائه.
