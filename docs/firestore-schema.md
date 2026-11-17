# مخطط Firestore

يستخدم النظام Collections منفصلة مع `created_at` و`updated_at` في السجلات التشغيلية. لا توجد بيانات seed داخل المستودع.

| Collection | الغرض | المفتاح/العلاقة |
|---|---|---|
| `users` | الحساب والرصيد والدور | id = Firebase Auth UID |
| `pharmacies` | ملف الصيدلية والموقع | `owner_user_id`، `latitude`، `longitude` |
| `pharmacy_users` | عضوية المستخدم في الصيدلية | id = `{pharmacy_id}_{user_id}` |
| `medicine_categories` | التصنيفات | `name`, `status` |
| `medicines` | المنتجات والمخزون والسعر | `pharmacy_id`, `category_id` |
| `medicine_images` | صور المنتجات | `medicine_id`, `pharmacy_id` |
| `favorites` | مفضلة المستخدم | `user_id`, `medicine_id` |
| `cart_items` | السلة | `user_id`, `medicine_id`, `pharmacy_id` |
| `orders` | رأس الطلب والمسار | `user_id`, `pharmacy_id`, `address_id` |
| `order_items` | عناصر الطلب | `order_id`, `medicine_id` |
| `wallet_accounts` | محافظ التحويل المعتمدة | يديرها المدير |
| `recharge_requests` | طلبات الشحن وإثباتاتها | `user_id`, `wallet_id` |
| `transactions` | دفتر الحركات المالية | يكتب عبر Functions |
| `complaints` | البلاغات والردود | `user_id` |
| `notifications` | إشعارات داخلية | `user_id` |
| `offers` | العروض | `pharmacy_id` اختياري |
| `addresses` | عناوين التوصيل | `user_id` |
| `sales_reports` | تقارير مجمعة | `pharmacy_id` |
| `settings` | إعدادات عامة | يديرها المدير |
| `audit_logs` | سجل التدقيق | يكتب عبر Functions |
| `fcm_tokens` | أجهزة الإشعارات | `user_id` |

البيانات الحساسة مثل الرصيد وحالات الموافقة وإنشاء الطلبات لا تُعدّل من الواجهة مباشرة؛ القواعد تمنع الكتابة المباشرة، والوظائف الخلفية تنفّذ المعاملة وتكتب سجل التدقيق.
