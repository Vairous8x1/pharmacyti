import { collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from './firebase.js';

export function requireDb() {
  if (!db) throw new Error('FIREBASE_NOT_CONFIGURED');
  return db;
}

export async function getProfile(uid) {
  const snapshot = await getDoc(doc(requireDb(), 'users', uid));
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function listMedicines(search = '', categoryId = '') {
  const base = [where('status', '==', 'active'), orderBy('name'), limit(60)];
  if (categoryId) base.unshift(where('category_id', '==', categoryId));
  const snapshot = await getDocs(query(collection(requireDb(), 'medicines'), ...base));
  const normalized = search.trim().toLocaleLowerCase('ar');
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).filter((item) => !normalized || `${item.name} ${item.generic_name || ''}`.toLocaleLowerCase('ar').includes(normalized));
}

export async function listCategories() {
  const snapshot = await getDocs(query(collection(requireDb(), 'medicine_categories'), where('status', '==', 'active'), orderBy('name')));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export function watchCollection(path, constraints, callback, onError) {
  const q = query(collection(requireDb(), path), ...constraints);
  return onSnapshot(q, (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))), onError);
}
