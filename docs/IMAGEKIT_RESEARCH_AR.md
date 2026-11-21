# ربط ImageKit المجاني

## النتيجة

اختيار ImageKit Free مناسب لصور الأدوية فقط. الخطة الرسمية تعرض 3GB تخزين DAM و20GB نقل شهرياً، وهي مجانية بلا مدة محددة. الحد الأقصى للصورة في الخطة المجانية 25MB.

لن يوضع المفتاح الخاص داخل JavaScript أو Git. الواجهة تستخدم المفتاح العام فقط، بينما تنشئ Cloud Function رمز الرفع المؤقت باستخدام المفتاح الخاص.

## مصادر رسمية

- [1] https://imagekit.io/plans/ "ImageKit pricing and free plan"
- [2] https://imagekit.io/docs/integration/javascript "ImageKit JavaScript upload authentication"
- [3] https://imagekit.io/docs/api-reference/upload-file/upload-file-v2 "ImageKit secure client-side upload V2"
- [4] https://imagekit.io/docs/api-keys "ImageKit API keys and private-key security"

## إعدادات مطلوبة بعد إنشاء الحساب

- `VITE_IMAGEKIT_URL_ENDPOINT`: رابط URL Endpoint من ImageKit، وهو آمن للواجهة.
- `VITE_IMAGEKIT_PUBLIC_KEY`: المفتاح العام الذي يبدأ عادةً بـ `public_`، وهو آمن للواجهة.
- `IMAGEKIT_PRIVATE_KEY`: المفتاح الخاص، يحفظ كسر في Firebase Functions ولا يضاف إلى المشروع.

مصدر الحساب الخارجي يحتاج تسجيل المستخدم وتحقق البريد بنفسه. لا يتم إنشاء الحساب أو حفظ كلمة المرور بالنيابة عنه.
