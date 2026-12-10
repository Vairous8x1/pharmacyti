import { addDoc, collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase.js';

function assertReady() { if (!db) throw new Error('FIREBASE_NOT_CONFIGURED'); }

export async function getCart(uid) {
  assertReady();
  const snapshot = await getDocs(query(collection(db, 'cart_items'), where('user_id', '==', uid)));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function addCartItem(uid, medicine, quantity = 1) {
  assertReady();
  const id = `${uid}_${medicine.id}`;
  await setDoc(doc(db, 'cart_items', id), { user_id: uid, medicine_id: medicine.id, medicine_name: medicine.name, pharmacy_id: medicine.pharmacy_id, unit_price: Number(medicine.coin_price || medicine.price || 0), quantity: Math.max(1, Number(quantity) || 1), updated_at: serverTimestamp() }, { merge: true });
}

export async function removeCartItem(id) { assertReady(); await deleteDoc(doc(db, 'cart_items', id)); }

export async function getFavorites(uid) {
  assertReady();
  const snapshot = await getDocs(query(collection(db, 'favorites'), where('user_id', '==', uid)));
  return new Set(snapshot.docs.map((item) => item.data().medicine_id));
}

export async function toggleFavorite(uid, medicineId, active) {
  assertReady();
  const id = `${uid}_${medicineId}`;
  if (active) await setDoc(doc(db, 'favorites', id), { user_id: uid, medicine_id: medicineId, created_at: serverTimestamp() });
  else await deleteDoc(doc(db, 'favorites', id));
}

export async function createOrder(deliveryLocation) {
  if (!functions) throw new Error('FIREBASE_NOT_CONFIGURED');
  return httpsCallable(functions, 'createOrder')({ deliveryLocation });
}

export async function approveRecharge(requestId, approve, reason = '') {
  if (!functions) throw new Error('FIREBASE_NOT_CONFIGURED');
  return httpsCallable(functions, 'approveRechargeRequest')({ requestId, approve, reason });
}

export async function createComplaint(payload) {
  assertReady();
  return addDoc(collection(db, 'complaints'), { ...payload, status: 'open', created_at: serverTimestamp() });
}
