const admin = require('firebase-admin');
const legacyFunctions = require('firebase-functions/v1');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const jwt = require('jsonwebtoken');

admin.initializeApp();
const db = admin.firestore();
const ORS_KEY = defineSecret('OPENROUTESERVICE_API_KEY');
const IMAGEKIT_PRIVATE_KEY = defineSecret('IMAGEKIT_PRIVATE_KEY');
const DEFAULT_ADMIN_EMAIL = 'd@pharmcy.com';

async function isAdmin(uid) {
  const tokenUser = await admin.auth().getUser(uid);
  if (tokenUser.customClaims?.admin === true) return true;
  const user = await db.doc(`users/${uid}`).get();
  return user.exists && user.data().role === 'admin';
}

async function isStaff(uid) {
  const user = await db.doc(`users/${uid}`).get();
  return user.exists && ['admin', 'pharmacy'].includes(user.data().role);
}

async function logAudit({ actorId = null, action, collection, documentId, details = {} }) {
  await db.collection('audit_logs').add({ actor_id: actorId, action, collection, document_id: documentId, details, created_at: admin.firestore.FieldValue.serverTimestamp() });
}

exports.imageKitAuth = onCall({ secrets: [IMAGEKIT_PRIVATE_KEY] }, async (request) => {
  if (!request.auth || !(await isStaff(request.auth.uid))) throw new HttpsError('permission-denied', 'رفع الصور متاح للمدير والصيدلية الموثقة فقط.');
  const { uploadPayload, expire = 3600 } = request.data || {};
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY || '';
  const privateKey = IMAGEKIT_PRIVATE_KEY.value();
  if (!publicKey || !privateKey) throw new HttpsError('failed-precondition', 'لم يتم إعداد مفاتيح ImageKit في Functions.');
  if (!uploadPayload || typeof uploadPayload.fileName !== 'string' || typeof uploadPayload.folder !== 'string') throw new HttpsError('invalid-argument', 'بيانات رفع الصورة غير مكتملة.');
  const safeExpire = Math.min(3600, Math.max(60, Number(expire) || 3600));
  const token = jwt.sign(uploadPayload, privateKey, { expiresIn: safeExpire, header: { alg: 'HS256', typ: 'JWT', kid: publicKey } });
  await logAudit({ actorId: request.auth.uid, action: 'imagekit_auth_issued', collection: 'imagekit', documentId: request.auth.uid, details: { file_name: uploadPayload.fileName } });
  return { token };
});

exports.onUserCreated = legacyFunctions.auth.user().onCreate(async (user) => {
  const isDefaultAdmin = (user.email || '').toLowerCase() === DEFAULT_ADMIN_EMAIL;
  const userRef = db.doc(`users/${user.uid}`);
  const existing = await userRef.get();
  if (!existing.exists) {
    await userRef.set({ id: user.uid, email: user.email || null, full_name: user.displayName || '', phone: '', avatar_url: '', role: isDefaultAdmin ? 'admin' : 'user', coins: 0, status: 'active', created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp() });
  }
  if (isDefaultAdmin) await admin.auth().setCustomUserClaims(user.uid, { admin: true });
  await logAudit({ actorId: user.uid, action: 'user_created', collection: 'users', documentId: user.uid, details: { role: isDefaultAdmin ? 'admin' : 'user' } });
});

exports.createOrder = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'يجب تسجيل الدخول.');
  const uid = request.auth.uid;
  const cartSnapshot = await db.collection('cart_items').where('user_id', '==', uid).get();
  if (cartSnapshot.empty) throw new HttpsError('failed-precondition', 'السلة فارغة.');
  const cart = cartSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const pharmacyIds = [...new Set(cart.map((item) => item.pharmacy_id).filter(Boolean))];
  if (pharmacyIds.length !== 1) throw new HttpsError('failed-precondition', 'يجب أن تكون عناصر الطلب من صيدلية واحدة.');
  const pharmacyId = pharmacyIds[0];
  const userRef = db.doc(`users/${uid}`);
  const orderRef = db.collection('orders').doc();
  const itemRefs = cart.map((item) => db.doc(`medicines/${item.medicine_id}`));
  let total = 0;
  await db.runTransaction(async (transaction) => {
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) throw new HttpsError('failed-precondition', 'ملف المستخدم غير موجود.');
    const user = userSnapshot.data();
    const medicines = [];
    for (const ref of itemRefs) medicines.push(await transaction.get(ref));
    const orderItems = [];
    for (let index = 0; index < cart.length; index += 1) {
      const item = cart[index];
      const medicineSnapshot = medicines[index];
      if (!medicineSnapshot.exists) throw new HttpsError('not-found', `الدواء ${item.medicine_name} غير موجود.`);
      const medicine = medicineSnapshot.data();
      const quantity = Math.max(1, Number(item.quantity) || 1);
      if (medicine.pharmacy_id !== pharmacyId || medicine.status !== 'active' || Number(medicine.stock) < quantity) throw new HttpsError('failed-precondition', `المخزون غير كافٍ للدواء ${item.medicine_name}.`);
      const unitPrice = Number(medicine.coin_price ?? medicine.price ?? 0);
      total += unitPrice * quantity;
      orderItems.push({ medicine_id: medicineSnapshot.id, medicine_name: medicine.name, pharmacy_id: pharmacyId, quantity, unit_price: unitPrice });
    }
    if (Number(user.coins || 0) < total) throw new HttpsError('failed-precondition', 'رصيد العملات غير كافٍ.');
    transaction.update(userRef, { coins: admin.firestore.FieldValue.increment(-total), updated_at: admin.firestore.FieldValue.serverTimestamp() });
    orderItems.forEach((item, index) => transaction.update(itemRefs[index], { stock: admin.firestore.FieldValue.increment(-item.quantity), updated_at: admin.firestore.FieldValue.serverTimestamp() }));
    transaction.set(orderRef, { user_id: uid, pharmacy_id: pharmacyId, items: orderItems, total_coins: total, status: 'pending', created_at: admin.firestore.FieldValue.serverTimestamp(), updated_at: admin.firestore.FieldValue.serverTimestamp() });
    cart.forEach((item) => transaction.delete(db.doc(`cart_items/${item.id}`)));
    transaction.set(db.collection('transactions').doc(), { user_id: uid, type: 'purchase', amount: -total, reference_id: orderRef.id, created_at: admin.firestore.FieldValue.serverTimestamp() });
  });
  await logAudit({ actorId: uid, action: 'order_created', collection: 'orders', documentId: orderRef.id, details: { total_coins: total, pharmacy_id: pharmacyId } });
  return { orderId: orderRef.id, totalCoins: total };
});

exports.approveRechargeRequest = onCall(async (request) => {
  if (!request.auth || !(await isAdmin(request.auth.uid))) throw new HttpsError('permission-denied', 'هذه العملية للمدير فقط.');
  const { requestId, approve, reason = '' } = request.data || {};
  if (!requestId || typeof approve !== 'boolean') throw new HttpsError('invalid-argument', 'بيانات الطلب غير مكتملة.');
  const rechargeRef = db.doc(`recharge_requests/${requestId}`);
  await db.runTransaction(async (transaction) => {
    const rechargeSnapshot = await transaction.get(rechargeRef);
    if (!rechargeSnapshot.exists) throw new HttpsError('not-found', 'طلب الشحن غير موجود.');
    const recharge = rechargeSnapshot.data();
    if (recharge.status !== 'pending') throw new HttpsError('failed-precondition', 'تمت معالجة الطلب سابقاً.');
    const userRef = db.doc(`users/${recharge.user_id}`);
    const userSnapshot = await transaction.get(userRef);
    if (!userSnapshot.exists) throw new HttpsError('not-found', 'المستخدم غير موجود.');
    const status = approve ? 'approved' : 'rejected';
    transaction.update(rechargeRef, { status, reviewed_by: request.auth.uid, reviewed_at: admin.firestore.FieldValue.serverTimestamp(), review_reason: reason });
    if (approve) {
      transaction.update(userRef, { coins: admin.firestore.FieldValue.increment(Number(recharge.amount) || 0), updated_at: admin.firestore.FieldValue.serverTimestamp() });
      transaction.set(db.collection('transactions').doc(), { user_id: recharge.user_id, type: 'recharge', amount: Number(recharge.amount) || 0, reference_id: requestId, created_at: admin.firestore.FieldValue.serverTimestamp() });
    }
    transaction.set(db.collection('notifications').doc(), { user_id: recharge.user_id, type: 'recharge', title: approve ? 'تمت الموافقة على الشحن' : 'تم رفض طلب الشحن', body: approve ? `تمت إضافة ${recharge.amount} عملة إلى رصيدك.` : reason || 'يرجى مراجعة بيانات التحويل.', read: false, created_at: admin.firestore.FieldValue.serverTimestamp() });
  });
  await logAudit({ actorId: request.auth.uid, action: approve ? 'recharge_approved' : 'recharge_rejected', collection: 'recharge_requests', documentId: requestId });
  return { ok: true };
});

exports.routeOrder = onCall({ secrets: [ORS_KEY] }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'يجب تسجيل الدخول.');
  const { orderId, start, end } = request.data || {};
  if (!orderId || !Array.isArray(start) || !Array.isArray(end)) throw new HttpsError('invalid-argument', 'إحداثيات المسار غير مكتملة.');
  const key = ORS_KEY.value();
  if (!key) throw new HttpsError('failed-precondition', 'لم يتم إعداد مفتاح OpenRouteService في أسرار Functions.');
  const response = await fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', { method: 'POST', headers: { Authorization: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ coordinates: [start, end] }) });
  if (!response.ok) throw new HttpsError('unavailable', 'تعذر حساب المسار حالياً.');
  const result = await response.json();
  const summary = result.features?.[0]?.properties?.summary || {};
  await db.doc(`orders/${orderId}`).update({ route_geojson: result, distance_km: Number(summary.distance || 0) / 1000, duration_minutes: Number(summary.duration || 0) / 60, updated_at: admin.firestore.FieldValue.serverTimestamp() });
  return { distanceKm: Number(summary.distance || 0) / 1000, durationMinutes: Number(summary.duration || 0) / 60, route: result };
});

exports.notifyOrderCreated = onDocumentCreated('orders/{orderId}', async (event) => {
  const order = event.data?.data();
  if (!order?.user_id) return;
  await db.collection('notifications').add({ user_id: order.user_id, type: 'order', title: 'طلب جديد', body: `طلبك ${event.params.orderId.slice(0, 8).toUpperCase()} قيد المراجعة.`, read: false, created_at: admin.firestore.FieldValue.serverTimestamp() });
  const tokenSnapshot = await db.collection('fcm_tokens').where('user_id', '==', order.user_id).get();
  const tokens = tokenSnapshot.docs.map((item) => item.data().token).filter(Boolean);
  if (tokens.length) await admin.messaging().sendEachForMulticast({ tokens, notification: { title: 'صيدليتي', body: 'تم إنشاء طلب جديد ومتابعته من حسابك.' }, data: { orderId: event.params.orderId } });
});

exports.auditDocumentWrites = onDocumentWritten('{collectionId}/{documentId}', async (event) => {
  const collection = event.params.collectionId;
  if (collection === 'audit_logs') return;
  const after = event.data?.after;
  const before = event.data?.before;
  const action = !before?.exists && after?.exists ? 'created' : before?.exists && !after?.exists ? 'deleted' : 'updated';
  await logAudit({ action, collection, documentId: event.params.documentId, details: { automated: true } });
});
