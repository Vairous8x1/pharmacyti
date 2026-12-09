import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile, getAuth as getSecondaryAuth } from 'firebase/auth';
import { addDoc, collection, deleteDoc, doc, getDocs, increment, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { auth, db, firebaseReady } from './firebase.js';
import { storage } from './firebase.js';
import { initializeApp, deleteApp } from 'firebase/app';
import { firebaseConfig } from './firebase-config.js';
import { getProfile, listCategories, listMedicines } from './data.js';
import { addCartItem, createComplaint, createOrder, getCart, getFavorites, removeCartItem, toggleFavorite } from './actions.js';
import { $, $$, dateText, emptyState, escapeHtml, money, setupNotice, statusBadge, toast } from './ui.js';

const state = {
  route: location.hash.replace('#', '') || 'home',
  authMode: 'login',
  user: null,
  profile: null,
  medicines: [],
  categories: [],
  cart: [],
  favorites: new Set(),
  orders: [],
  theme: localStorage.getItem('pharmacyti-theme') || 'light',
  adminTab: 'overview',
  adminEditId: null
};

document.documentElement.dataset.theme = state.theme;

function errorText(error) {
  const map = { 'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.', 'auth/email-already-in-use': 'هذا البريد مستخدم مسبقاً.', 'auth/weak-password': 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.', 'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.', 'permission-denied': 'ليست لديك صلاحية تنفيذ هذه العملية.', 'location-denied': 'تم رفض إذن الموقع. فعّل الموقع للسماح بإرسال الطلب.', 'location-unavailable': 'تعذر قراءة موقع الجهاز حالياً.', 'location-timeout': 'انتهت مهلة قراءة الموقع. حاول مرة أخرى.', FIREBASE_NOT_CONFIGURED: 'أضف إعداد Firebase الحقيقي أولاً.' };
  return map[error?.code] || map[error?.message] || error?.message || 'تعذر تنفيذ العملية.';
}

const MAX_STORAGE_FILE_BYTES = 10 * 1024 * 1024;

async function uploadAppFile(file, pathPrefix) {
  if (!storage) throw new Error('التخزين غير مهيأ في Firebase.');
  if (!file || !file.size) throw new Error('اختر ملفاً أولاً.');
  if (file.size > MAX_STORAGE_FILE_BYTES) throw new Error('حجم الملف يتجاوز 10MB.');
  const safeName = file.name.replace(/[^\w.\-\u0600-\u06ff ]/g, '-').slice(0, 100) || 'file';
  const path = `${pathPrefix}/${Date.now()}-${safeName}`;
  const objectRef = storageRef(storage, path);
  await uploadBytes(objectRef, file, { contentType: file.type || 'application/octet-stream' });
  return { url: await getDownloadURL(objectRef), path };
}

function readOneTimeLocation() {
  if (!navigator.geolocation) return Promise.reject(Object.assign(new Error('المتصفح لا يدعم تحديد الموقع.'), { code: 'location-unavailable' }));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(({ coords }) => {
    const latitude = Number(coords.latitude.toFixed(6));
    const longitude = Number(coords.longitude.toFixed(6));
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return reject(Object.assign(new Error('الموقع غير صالح.'), { code: 'location-unavailable' }));
    resolve({ latitude, longitude });
  }, (geoError) => {
    const code = geoError.code === 1 ? 'location-denied' : geoError.code === 3 ? 'location-timeout' : 'location-unavailable';
    reject(Object.assign(new Error('تعذر قراءة موقع الجهاز.'), { code }));
  }, { enableHighAccuracy: false, maximumAge: 0, timeout: 15000 }));
}

function initials(profile) {
  return (profile?.full_name || profile?.email || 'ص').trim().slice(0, 1).toUpperCase();
}

function pageTitle() {
  return ({ home: 'نظرة عامة', medicines: 'الأدوية', orders: 'الطلبات', wallet: 'المحفظة والعملات', profile: 'حسابي', admin: 'لوحة المدير', pharmacy: 'لوحة الصيدلية', complaints: 'البلاغات' })[state.route] || 'نظرة عامة';
}

function roleName() { return ({ admin: 'مدير النظام', pharmacy: 'الصيدلية', user: 'مستخدم' })[state.profile?.role] || 'حساب'; }

function render() {
  if (!state.user) return renderAuth();
  document.querySelector('#app').innerHTML = shellTemplate();
  bindShell();
  renderPage().catch((error) => {
    const outlet = $('#page-outlet');
    if (outlet) outlet.innerHTML = `${setupNotice()}<div class="card" style="padding:24px;margin-top:16px">${emptyState('تعذر تحميل البيانات', errorText(error), '×')}</div>`;
  });
}

function renderAuth() {
  const mode = state.authMode;
  const configuredNotice = firebaseReady ? '' : setupNotice();
  document.querySelector('#app').innerHTML = `<main class="auth-page">
    <section class="auth-card">
      <div class="auth-brand"><div class="brand-mark">ص</div><div><strong>صيدليتي</strong><small>PHARMACYTI</small></div></div>
      <h1>${mode === 'login' ? 'دخول آمن إلى حسابك' : mode === 'register' ? 'أنشئ حسابك الصحي' : 'استعادة كلمة المرور'}</h1>
      <p class="intro">${mode === 'login' ? 'تابع طلباتك، رصيدك، وأدويتك من مكان واحد.' : mode === 'register' ? 'حساب واحد لإدارة العناوين والمفضلة والطلبات.' : 'سنرسل رابط الاستعادة إلى بريدك الإلكتروني المسجل.'}</p>
      ${configuredNotice}
      <form id="auth-form" class="form-grid" style="margin-top:18px">
        ${mode === 'register' ? '<div class="field"><label for="full-name">الاسم الكامل</label><input id="full-name" name="fullName" required autocomplete="name" /></div>' : ''}
        <div class="field"><label for="email">البريد الإلكتروني</label><input id="email" name="email" type="email" required autocomplete="email" /></div>
        ${mode !== 'reset' ? '<div class="field"><label for="password">كلمة المرور</label><input id="password" name="password" type="password" minlength="6" required autocomplete="current-password" /></div>' : ''}
        <div id="auth-error" class="auth-error" hidden></div>
        <button class="button" type="submit" ${firebaseReady ? '' : 'disabled'}>${mode === 'login' ? 'تسجيل الدخول' : mode === 'register' ? 'إنشاء الحساب' : 'إرسال رابط الاستعادة'}</button>
      </form>
      <div class="auth-switch">
        <button data-auth-mode="login" class="${mode === 'login' ? 'active' : ''}">دخول</button>
        <button data-auth-mode="register" class="${mode === 'register' ? 'active' : ''}">حساب جديد</button>
        <button data-auth-mode="reset" class="${mode === 'reset' ? 'active' : ''}">استعادة</button>
      </div>
    </section>
  </main>`;
  $('#auth-form')?.addEventListener('submit', handleAuth);
  $$('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => { state.authMode = button.dataset.authMode; renderAuth(); }));
}

async function handleAuth(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const email = String(form.get('email') || '').trim();
  const error = $('#auth-error');
  try {
    if (!firebaseReady) throw new Error('FIREBASE_NOT_CONFIGURED');
    if (state.authMode === 'login') await signInWithEmailAndPassword(auth, email, String(form.get('password')));
    else if (state.authMode === 'register') {
      const credentials = await createUserWithEmailAndPassword(auth, email, String(form.get('password')));
      await updateProfile(credentials.user, { displayName: String(form.get('fullName') || '').trim() });
      toast('تم إنشاء الحساب. أكمل ملفك من حسابي.');
    } else {
      await sendPasswordResetEmail(auth, email);
      toast('تم إرسال رابط الاستعادة إلى بريدك.');
    }
  } catch (authError) {
    error.hidden = false;
    error.textContent = errorText(authError);
  }
}

function shellTemplate() {
  const roleLinks = state.profile?.role === 'admin' ? '<button class="nav-item" data-route="admin"><span class="icon">▦</span><span>الإدارة</span></button>' : state.profile?.role === 'pharmacy' ? '<button class="nav-item" data-route="pharmacy"><span class="icon">▤</span><span>الصيدلية</span></button>' : '';
  return `<div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><div class="brand-mark">ص</div><div><strong>صيدليتي</strong><small>PHARMACYTI</small></div></div>
      <div class="nav-label">المساحة الرئيسية</div>
      <nav class="nav-list">
        <button class="nav-item" data-route="home"><span class="icon">⌂</span><span>الرئيسية</span></button>
        <button class="nav-item" data-route="medicines"><span class="icon">⊞</span><span>الأدوية</span></button>
        <button class="nav-item" data-route="orders"><span class="icon">≡</span><span>الطلبات</span></button>
        <button class="nav-item" data-route="wallet"><span class="icon">◇</span><span>المحفظة</span></button>
        ${roleLinks}
        <button class="nav-item" data-route="profile"><span class="icon">◎</span><span>حسابي</span></button>
      </nav>
      <div class="sidebar-foot"><button class="nav-item" id="logout-button"><span class="icon">↪</span><span>تسجيل الخروج</span></button></div>
    </aside>
    <section class="main-area">
    <header class="topbar"><div class="topbar-title"><h1>${pageTitle()}</h1><p>${state.profile?.full_name ? `مرحباً ${escapeHtml(state.profile.full_name)} — ${roleName()}` : roleName()}</p></div><div class="top-actions"><button class="icon-btn" id="theme-toggle" title="تبديل الوضع" aria-label="تبديل الوضع">${state.theme === 'dark' ? '☼' : '◐'}</button><button class="icon-btn" data-route="cart" title="السلة" aria-label="السلة">${state.cart.length ? `◌ ${state.cart.length}` : '◌'}</button><button class="icon-btn logout-top" id="top-logout-button" title="تسجيل الخروج" aria-label="تسجيل الخروج">↪</button><div class="avatar">${escapeHtml(initials(state.profile))}</div></div></header>
      <main id="page-outlet" class="content"></main>
    </section>
  </div>`;
}

function bindShell() {
  $$('[data-route]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.route)));
  $('#logout-button')?.addEventListener('click', () => signOut(auth));
  $('#top-logout-button')?.addEventListener('click', () => signOut(auth));
  $('#theme-toggle')?.addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; localStorage.setItem('pharmacyti-theme', state.theme); document.documentElement.dataset.theme = state.theme; render(); });
  $$('.nav-item[data-route]').forEach((button) => button.classList.toggle('active', button.dataset.route === state.route));
}

async function renderPage() {
  const outlet = $('#page-outlet');
  if (!firebaseReady) { outlet.innerHTML = `${setupNotice()}${homeMarkup(true)}`; return; }
  if (state.route === 'medicines') return renderMedicines(outlet);
  if (state.route === 'orders') return renderOrders(outlet);
  if (state.route === 'wallet') return renderWallet(outlet);
  if (state.route === 'profile') return renderProfile(outlet);
  if (state.route === 'admin') return renderAdmin(outlet);
  if (state.route === 'pharmacy') return renderPharmacy(outlet);
  if (state.route === 'complaints') return renderComplaints(outlet);
  if (state.route === 'cart') return renderCart(outlet);
  outlet.innerHTML = homeMarkup(false);
  bindHome();
}

function homeMarkup(setup = false) {
  const coins = state.profile?.coins ?? 0;
  return `<section class="hero"><h2>صحتك وإدارتك في مكان واحد</h2><p>منصة صيدليتي تمنحك تجربة واضحة لشراء الأدوية، متابعة الطلبات، وإدارة خدمات الصيدلية بواجهة مصممة للعمل اليومي.</p><button class="button" data-route="medicines">استعرض الأدوية <span>←</span></button></section>
  <div class="grid grid-4 stats"><div class="card stat-card"><div class="stat-head"><span>رصيد العملات</span><span>◇</span></div><div class="stat-value">${money(coins)}</div><div class="stat-note">متاح للطلبات</div></div><div class="card stat-card"><div class="stat-head"><span>عناصر السلة</span><span>◌</span></div><div class="stat-value">${state.cart.length}</div><div class="stat-note">تتم مزامنتها مع حسابك</div></div><div class="card stat-card"><div class="stat-head"><span>الطلبات</span><span>≡</span></div><div class="stat-value">${state.orders.length || '—'}</div><div class="stat-note">من قاعدة Firebase</div></div><div class="card stat-card"><div class="stat-head"><span>حالة الحساب</span><span>✓</span></div><div class="stat-value" style="font-size:1.15rem">${statusBadge(state.profile?.status || 'active')}</div><div class="stat-note">التحقق والصلاحيات مفعّلة</div></div></div>
  <div class="grid grid-2"><section class="card" style="padding:22px"><div class="section-head" style="margin:0 0 14px"><div><h2>تدفق العمل</h2><p>كل خطوة مرتبطة بالبيانات الفعلية.</p></div></div><div class="grid" style="gap:12px"><div class="setup-card">01 — اختر الدواء والكمية من المخزون المنشور.</div><div class="setup-card">02 — راجع العنوان ورصيد العملات قبل إرسال الطلب.</div><div class="setup-card">03 — عند كل طلب سيطلب التطبيق موقعك الحالي مرة واحدة فقط.</div></div></section><section class="card" style="padding:22px"><div class="section-head" style="margin:0 0 14px"><div><h2>موقع التسليم</h2><p>يُرسل موقعك الحالي مع الطلب فقط.</p></div></div><div class="empty" style="padding:24px 10px"><div class="empty-icon">⌖</div><h3>لا يوجد تتبع للموقع</h3><p>لن يبدأ طلب الموقع إلا عند تأكيد الطلب، ولن تُحسب مسافة أو مدة توصيل.</p></div></section></div>`;
}

function bindHome() { $$('[data-route]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.route))); }

async function renderMedicines(outlet) {
  outlet.innerHTML = `${setupNotice()}<div class="section-head"><div><h2>كتالوج الأدوية</h2><p>بيانات المنتجات النشطة من Firestore فقط.</p></div></div><div class="toolbar"><div class="search-wrap"><span class="search-icon">⌕</span><input class="search-field" id="medicine-search" placeholder="ابحث باسم الدواء أو المادة الفعالة" /></div><select class="field" id="category-filter" style="width:auto;min-width:180px;padding:11px 14px"><option value="">كل التصنيفات</option></select><button class="button secondary" id="reload-medicines">تحديث</button></div><div id="medicine-grid" class="grid grid-3" style="margin-top:18px">${emptyState('جارٍ تحميل الكتالوج', 'يتم جلب المنتجات النشطة من Firebase.', '…')}</div>`;
  try { state.categories = await listCategories(); state.medicines = await listMedicines(); } catch (error) { $('#medicine-grid').innerHTML = emptyState('تعذر قراءة الكتالوج', errorText(error), '×'); return; }
  const select = $('#category-filter');
  state.categories.forEach((category) => { select.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`); });
  const draw = () => { const search = $('#medicine-search').value; const category = select.value; const items = state.medicines.filter((item) => (!category || item.category_id === category) && (!search || `${item.name} ${item.generic_name || ''}`.toLocaleLowerCase('ar').includes(search.toLocaleLowerCase('ar')))); $('#medicine-grid').innerHTML = items.length ? items.map(medicineCard).join('') : emptyState('لا توجد أدوية مطابقة', 'غيّر البحث أو التصنيف. لن نعرض منتجات وهمية.', '⌕'); bindMedicineActions(); };
  $('#medicine-search').addEventListener('input', draw); select.addEventListener('change', draw); $('#reload-medicines').addEventListener('click', () => renderMedicines(outlet)); draw();
}

function medicineCard(item) { const fav = state.favorites.has(item.id); return `<article class="card medicine-card"><div class="medicine-media">${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" />` : '✚'}</div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.generic_name || item.category_name || 'دواء')}</p><div style="margin-top:10px">${item.stock > 0 ? `<span class="badge">متوفر ${money(item.stock)}</span>` : '<span class="badge red">غير متوفر</span>'}</div><div class="medicine-footer"><span class="price">${money(item.coin_price ?? item.price)} عملة</span><div style="display:flex;gap:6px"><button class="icon-btn" data-fav="${item.id}" title="المفضلة">${fav ? '♥' : '♡'}</button><button class="button small" data-cart="${item.id}" ${item.stock <= 0 ? 'disabled' : ''}>أضف للسلة</button></div></div></article>`; }

function bindMedicineActions() {
  $$('[data-cart]').forEach((button) => button.addEventListener('click', async () => { const item = state.medicines.find((medicine) => medicine.id === button.dataset.cart); try { await addCartItem(state.user.uid, item); state.cart = await getCart(state.user.uid); toast('تمت إضافة الدواء إلى السلة.'); render(); } catch (error) { toast(errorText(error), 'error'); } }));
  $$('[data-fav]').forEach((button) => button.addEventListener('click', async () => { const id = button.dataset.fav; const active = !state.favorites.has(id); try { await toggleFavorite(state.user.uid, id, active); state.favorites = await getFavorites(state.user.uid); toast(active ? 'أضيف إلى المفضلة.' : 'أزيل من المفضلة.'); renderMedicines($('#page-outlet')); } catch (error) { toast(errorText(error), 'error'); } }));
}

async function renderCart(outlet) {
  state.cart = await getCart(state.user.uid);
  const total = state.cart.reduce((sum, item) => sum + (Number(item.unit_price) * Number(item.quantity)), 0);
  outlet.innerHTML = `<div class="section-head"><div><h2>السلة</h2><p>المبالغ بالعملات. عند التأكيد سيطلب التطبيق موقعك الحالي مرة واحدة لإرساله مع الطلب فقط.</p></div></div><div class="card">${state.cart.length ? `<div class="table-wrap"><table><thead><tr><th>الدواء</th><th>الصيدلية</th><th>الكمية</th><th>السعر</th><th></th></tr></thead><tbody>${state.cart.map((item) => `<tr><td><strong>${escapeHtml(item.medicine_name)}</strong></td><td>${escapeHtml(item.pharmacy_id || '—')}</td><td>${money(item.quantity)}</td><td>${money(item.unit_price * item.quantity)} عملة</td><td><button class="button danger small" data-remove-cart="${item.id}">إزالة</button></td></tr>`).join('')}</tbody></table></div><div style="display:flex;justify-content:space-between;align-items:center;padding:18px;gap:12px"><strong>الإجمالي: ${money(total)} عملة</strong><button class="button" id="create-order" ${state.profile?.coins < total ? 'disabled' : ''}>تأكيد الطلب وإرسال الموقع</button></div>${state.profile?.coins < total ? '<div class="setup-card" style="margin:0 18px 18px">رصيدك غير كافٍ. اشحن المحفظة قبل إتمام الطلب.</div>' : ''}` : emptyState('السلة فارغة', 'أضف دواءً من الكتالوج، وستظهر العناصر هنا من Firestore.', '◌')}</div>`;
  $$('[data-remove-cart]').forEach((button) => button.addEventListener('click', async () => { await removeCartItem(button.dataset.removeCart); toast('تمت إزالة العنصر.'); render(); }));
  $('#create-order')?.addEventListener('click', async () => { const button = $('#create-order'); button.disabled = true; try { toast('اسمح للموقع من نافذة المتصفح لإرسال نقطة التسليم فقط.'); const deliveryLocation = await readOneTimeLocation(); await createOrder(deliveryLocation); toast('تم إنشاء الطلب وإرسال الموقع الحالي فقط.'); navigate('orders'); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
}

async function renderOrders(outlet) {
  const snapshot = await getDocs(query(collection(db, 'orders'), where('user_id', '==', state.user.uid), orderBy('created_at', 'desc'), limit(30)));
  state.orders = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>طلباتي</h2><p>التحديثات تصل من Firestore، والموقع يُرسل مرة واحدة مع الطلب دون تتبع أو حساب مسافة.</p></div><button class="button secondary" data-route="medicines">طلب جديد</button></div><div class="card">${state.orders.length ? `<div class="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th>الموقع</th></tr></thead><tbody>${state.orders.map((order) => `<tr><td><strong>#${escapeHtml(order.id.slice(0, 8).toUpperCase())}</strong></td><td>${dateText(order.created_at)}</td><td>${money(order.total_coins)} عملة</td><td>${statusBadge(order.status)}</td><td>${order.delivery_location ? '<span class="badge">تم الإرسال</span>' : '<span class="badge red">غير متوفر</span>'}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد طلبات بعد', 'عند إنشاء أول طلب سيظهر هنا مع حالته ونقطة التسليم المرسلة مرة واحدة.', '≡')}</div>`;
  bindHome();
}

async function renderWallet(outlet) {
  const snapshot = await getDocs(query(collection(db, 'recharge_requests'), where('user_id', '==', state.user.uid), orderBy('created_at', 'desc'), limit(10)));
  const walletSnapshot = await getDocs(query(collection(db, 'wallet_accounts'), where('status', '==', 'active'), orderBy('name')));
  const requests = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const wallets = walletSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>المحفظة والعملات</h2><p>لا يمكن شراء دواء دون رصيد كافٍ.</p></div></div><div class="grid grid-2"><div class="card stat-card"><div class="stat-head"><span>الرصيد الحالي</span><span>◇</span></div><div class="stat-value">${money(state.profile?.coins)} عملة</div><div class="stat-note">يُحدّث تلقائياً بعد موافقة المدير.</div></div><section class="card" style="padding:22px"><h2 style="margin-top:0;font:700 1.1rem Tajawal">طلب شحن</h2><form id="recharge-form" class="form-grid"><div class="field"><label>المحفظة المستخدمة</label><select name="walletId" required><option value="">اختر المحفظة</option>${wallets.map((wallet) => `<option value="${escapeHtml(wallet.id)}">${escapeHtml(wallet.name || wallet.provider || wallet.id)} — ${escapeHtml(wallet.account_number || '')}</option>`).join('')}</select></div><div class="field"><label>المبلغ بالعملات</label><input name="amount" type="number" min="1" required /></div><div class="field"><label>رقم العملية</label><input name="reference" required /></div><div class="field"><label>إثبات التحويل</label><input name="proofFile" type="file" accept="image/*,application/pdf" required /><small>اختر صورة أو PDF من جهازك، وسيُرفع داخل التطبيق بشكل آمن.</small></div><button class="button" type="submit">إرسال طلب الشحن</button></form></section></div><div class="section-head"><div><h2>طلبات الشحن السابقة</h2><p>حالة كل طلب مرتبطة بمراجعة المدير.</p></div></div><div class="card">${requests.length ? `<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>المبلغ</th><th>رقم العملية</th><th>الحالة</th></tr></thead><tbody>${requests.map((item) => `<tr><td>${dateText(item.created_at)}</td><td>${money(item.amount)} عملة</td><td>${escapeHtml(item.reference)}</td><td>${statusBadge(item.status)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد طلبات شحن', 'أرسل أول طلب شحن بعد التحويل إلى محفظة معتمدة.', '◇')}</div>`;
  $('#recharge-form').addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true; try { const proof = await uploadAppFile(data.get('proofFile'), `payment_proofs/${state.user.uid}`); await addDoc(collection(db, 'recharge_requests'), { user_id: state.user.uid, wallet_id: data.get('walletId'), amount: Number(data.get('amount')), reference: data.get('reference'), proof_url: proof.url, proof_path: proof.path, status: 'pending', created_at: serverTimestamp() }); toast('تم رفع الإثبات وإرسال طلب الشحن للمراجعة.'); renderWallet(outlet); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
}

async function renderProfile(outlet) {
  outlet.innerHTML = `<div class="section-head"><div><h2>حسابي</h2><p>بياناتك الشخصية محفوظة في users.</p></div></div><section class="card" style="padding:24px;max-width:720px"><form id="profile-form" class="form-grid"><div class="field"><label>الاسم الكامل</label><input name="fullName" required value="${escapeHtml(state.profile?.full_name || state.user.displayName || '')}" /></div><div class="field"><label>البريد الإلكتروني</label><input disabled value="${escapeHtml(state.user.email || '')}" /></div><div class="field"><label>رقم الهاتف</label><input name="phone" value="${escapeHtml(state.profile?.phone || '')}" /></div><div class="field"><label>الصورة الشخصية</label><input name="avatarFile" type="file" accept="image/*" /><small>اختياري، اختر الصورة من جهازك دون إدخال رابط.</small></div><button class="button" type="submit">حفظ التغييرات</button></form></section>`;
  $('#profile-form').addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); try { const profilePatch = { full_name: data.get('fullName'), phone: data.get('phone'), updated_at: serverTimestamp() }; const avatarFile = data.get('avatarFile'); if (avatarFile?.size) { const avatar = await uploadAppFile(avatarFile, `avatars/${state.user.uid}`); profilePatch.avatar_url = avatar.url; profilePatch.avatar_path = avatar.path; } await updateDoc(doc(db, 'users', state.user.uid), profilePatch); await updateProfile(state.user, { displayName: data.get('fullName') }); state.profile = await getProfile(state.user.uid); toast('تم حفظ الحساب.'); render(); } catch (error) { toast(errorText(error), 'error'); } });
}

async function renderComplaints(outlet) {
  const snapshot = await getDocs(query(collection(db, 'complaints'), where('user_id', '==', state.user.uid), orderBy('created_at', 'desc'), limit(20)));
  const complaints = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>البلاغات</h2><p>تابع البلاغات المرسلة إلى الإدارة.</p></div></div><section class="card" style="padding:22px"><form id="complaint-form" class="form-grid"><div class="field"><label>عنوان البلاغ</label><input name="title" required /></div><div class="field"><label>التفاصيل</label><textarea name="description" required></textarea></div><button class="button" type="submit">إرسال البلاغ</button></form></section><div class="card" style="margin-top:18px">${complaints.length ? complaints.map((item) => `<div style="padding:17px;border-bottom:1px solid var(--line)"><strong>${escapeHtml(item.title)}</strong><div style="margin-top:6px;color:var(--muted);font-size:.83rem">${escapeHtml(item.description)}</div><div style="margin-top:10px">${statusBadge(item.status)}</div></div>`).join('') : emptyState('لا توجد بلاغات', 'ستظهر البلاغات والردود الإدارية هنا.', '×')}</div>`;
  $('#complaint-form').addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); try { await createComplaint({ user_id: state.user.uid, title: data.get('title'), description: data.get('description') }); toast('تم إرسال البلاغ.'); renderComplaints(outlet); } catch (error) { toast(errorText(error), 'error'); } });
}

function sortAdminRecords(records) {
  return [...records].sort((a, b) => {
    const left = a.created_at?.toDate ? a.created_at.toDate().getTime() : new Date(a.created_at || 0).getTime();
    const right = b.created_at?.toDate ? b.created_at.toDate().getTime() : new Date(b.created_at || 0).getTime();
    return right - left;
  });
}

async function readAdminCollection(name) {
  const snapshot = await getDocs(collection(db, name));
  return sortAdminRecords(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
}

function adminOptions(items, valueKey, labelFn, selected = '') {
  return `<option value="">اختر</option>${items.map((item) => `<option value="${escapeHtml(item[valueKey])}" ${item[valueKey] === selected ? 'selected' : ''}>${escapeHtml(labelFn(item))}</option>`).join('')}`;
}

async function loadAdminData() {
  const [users, pharmacies, medicines, categories, wallets, recharges, orders, complaints] = await Promise.all([
    readAdminCollection('users'), readAdminCollection('pharmacies'), readAdminCollection('medicines'), readAdminCollection('medicine_categories'),
    readAdminCollection('wallet_accounts'), readAdminCollection('recharge_requests'), readAdminCollection('orders'), readAdminCollection('complaints')
  ]);
  return { users, pharmacies, medicines, categories, wallets, recharges, orders, complaints };
}

function adminTabs() {
  const tabs = [['overview', 'نظرة عامة'], ['users', 'الحسابات والصلاحيات'], ['pharmacies', 'الصيدليات'], ['medicines', 'الأدوية والمخزون'], ['categories', 'التصنيفات'], ['wallets', 'المحافظ'], ['recharges', 'طلبات الشحن'], ['orders', 'الطلبات'], ['complaints', 'البلاغات']];
  return `<div class="admin-tabs">${tabs.map(([id, label]) => `<button class="admin-tab ${state.adminTab === id ? 'active' : ''}" data-admin-tab="${id}">${label}</button>`).join('')}</div>`;
}

function adminRecordName(item, fallback = '—') { return item?.name || item?.full_name || item?.email || fallback; }

function adminOverview(data) {
  const pending = data.recharges.filter((item) => item.status === 'pending').length;
  return `<div class="hero"><h2>مركز إدارة صيدليتي</h2><p>من هنا تنشئ وتدير البيانات التشغيلية مباشرة من داخل التطبيق، بدون تعديل يدوي في قاعدة البيانات.</p><div class="toolbar"><button class="button" data-admin-tab="medicines">إضافة دواء</button><button class="button secondary" data-admin-tab="pharmacies">إضافة صيدلية</button><button class="button secondary" data-admin-tab="users">إضافة حساب</button></div></div>
  <div class="grid grid-4 stats"><div class="card stat-card"><div class="stat-head"><span>الحسابات</span><span>◎</span></div><div class="stat-value">${data.users.length}</div><div class="stat-note">تعديل الدور والحالة والرصيد</div></div><div class="card stat-card"><div class="stat-head"><span>الصيدليات</span><span>▤</span></div><div class="stat-value">${data.pharmacies.length}</div><div class="stat-note">إضافة وتفعيل وإدارة الملاك</div></div><div class="card stat-card"><div class="stat-head"><span>الأدوية</span><span>✚</span></div><div class="stat-value">${data.medicines.length}</div><div class="stat-note">السعر والمخزون والتصنيف</div></div><div class="card stat-card"><div class="stat-head"><span>شحن معلّق</span><span>◇</span></div><div class="stat-value">${pending}</div><div class="stat-note">تحتاج مراجعة المدير</div></div></div>
  <div class="grid grid-2 admin-quick-grid"><button class="card admin-quick" data-admin-tab="wallets"><strong>المحافظ المعتمدة</strong><span>أضف بيانات التحويل التي تظهر للمستخدمين.</span></button><button class="card admin-quick" data-admin-tab="orders"><strong>متابعة الطلبات</strong><span>غيّر حالة الطلب من قيد المراجعة حتى التسليم.</span></button><button class="card admin-quick" data-admin-tab="complaints"><strong>البلاغات</strong><span>راجع البلاغات واكتب الردود للمستخدمين.</span></button><button class="card admin-quick" data-admin-tab="categories"><strong>تصنيفات الأدوية</strong><span>أنشئ التصنيفات التي تظهر في الكتالوج.</span></button></div>`;
}

function adminUsers(data, outlet) {
  const editing = data.users.find((item) => item.id === state.adminEditId) || {};
  const selectedPharmacy = editing.pharmacy_id || '';
  return `<div class="section-head"><div><h2>الحسابات والصلاحيات</h2><p>أنشئ حسابًا من داخل التطبيق أو عدّل الدور والحالة والرصيد.</p></div><button class="button secondary" data-admin-reset>حساب جديد</button></div>
  <section class="card admin-form-card"><form id="admin-user-form" class="admin-form-grid"><input type="hidden" name="uid" value="${escapeHtml(editing.id || '')}" /><div class="field"><label>الاسم الكامل</label><input name="fullName" required value="${escapeHtml(editing.full_name || '')}" /></div><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required ${editing.id ? 'disabled' : ''} value="${escapeHtml(editing.email || '')}" />${editing.id ? `<input type="hidden" name="email" value="${escapeHtml(editing.email || '')}" />` : ''}</div>${editing.id ? '' : '<div class="field"><label>كلمة مرور مؤقتة للحساب</label><input name="password" type="password" minlength="6" required autocomplete="new-password" /></div>'}<div class="field"><label>الدور</label><select name="role"><option value="user" ${editing.role === 'user' || !editing.role ? 'selected' : ''}>مستخدم</option><option value="pharmacy" ${editing.role === 'pharmacy' ? 'selected' : ''}>حساب صيدلية</option><option value="admin" ${editing.role === 'admin' ? 'selected' : ''}>مدير</option></select></div><div class="field"><label>الحالة</label><select name="status"><option value="active" ${editing.status !== 'inactive' ? 'selected' : ''}>نشط</option><option value="inactive" ${editing.status === 'inactive' ? 'selected' : ''}>موقوف</option></select></div><div class="field"><label>الرصيد الابتدائي</label><input name="coins" type="number" min="0" value="${Number(editing.coins || 0)}" /></div><div class="field"><label>الهاتف</label><input name="phone" value="${escapeHtml(editing.phone || '')}" /></div><div class="field"><label>الصيدلية المرتبطة</label><select name="pharmacyId">${adminOptions(data.pharmacies, 'id', (item) => item.name || item.id, selectedPharmacy)}</select></div><div class="toolbar admin-form-actions"><button class="button" type="submit">${editing.id ? 'حفظ التعديلات' : 'إنشاء الحساب'}</button>${editing.id ? '<button class="button danger" type="button" data-admin-disable-user>تعطيل الحساب</button>' : ''}</div></form></section>
  <div class="card"><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th><th>الحالة</th><th>الرصيد</th><th>إجراء</th></tr></thead><tbody>${data.users.length ? data.users.map((item) => `<tr><td>${escapeHtml(item.full_name || '—')}</td><td>${escapeHtml(item.email || '—')}</td><td>${escapeHtml(item.role || 'user')}</td><td>${statusBadge(item.status || 'active')}</td><td>${money(item.coins)} عملة</td><td><button class="button small secondary" data-admin-user-edit="${escapeHtml(item.id)}">تعديل</button></td></tr>`).join('') : '<tr><td colspan="6">لا توجد حسابات.</td></tr>'}</tbody></table></div></div>`;
}

function adminPharmacies(data) {
  const editing = data.pharmacies.find((item) => item.id === state.adminEditId) || {};
  const pharmacyUsers = data.users.filter((item) => item.role === 'pharmacy' || item.role === 'user');
  return `<div class="section-head"><div><h2>إدارة الصيدليات</h2><p>أضف الصيدليات واربط حساب الصيدلية بها.</p></div><button class="button secondary" data-admin-reset>صيدلية جديدة</button></div><section class="card admin-form-card"><form id="admin-pharmacy-form" class="admin-form-grid"><input type="hidden" name="id" value="${escapeHtml(editing.id || '')}" /><div class="field"><label>اسم الصيدلية</label><input name="name" required value="${escapeHtml(editing.name || '')}" /></div><div class="field"><label>رقم الهاتف</label><input name="phone" value="${escapeHtml(editing.phone || '')}" /></div><div class="field"><label>العنوان</label><input name="address" value="${escapeHtml(editing.address || '')}" /></div><div class="field"><label>حساب المالك</label><select name="ownerUserId">${adminOptions(pharmacyUsers, 'id', (item) => `${item.full_name || item.email || item.id}`, editing.owner_user_id || '')}</select></div><div class="field"><label>الحالة</label><select name="status"><option value="active" ${editing.status !== 'inactive' ? 'selected' : ''}>نشطة</option><option value="inactive" ${editing.status === 'inactive' ? 'selected' : ''}>غير نشطة</option></select></div><div class="field"><label>خط العرض</label><input name="latitude" type="number" step="any" value="${editing.latitude ?? ''}" /></div><div class="field"><label>خط الطول</label><input name="longitude" type="number" step="any" value="${editing.longitude ?? ''}" /></div><div class="toolbar admin-form-actions"><button class="button" type="submit">${editing.id ? 'حفظ الصيدلية' : 'إضافة الصيدلية'}</button></div></form></section><div class="card"><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>الهاتف</th><th>العنوان</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${data.pharmacies.length ? data.pharmacies.map((item) => `<tr><td><strong>${escapeHtml(item.name || '—')}</strong></td><td>${escapeHtml(item.phone || '—')}</td><td>${escapeHtml(item.address || '—')}</td><td>${statusBadge(item.status || 'active')}</td><td><button class="button small secondary" data-admin-pharmacy-edit="${escapeHtml(item.id)}">تعديل</button><button class="button small danger" data-admin-delete="pharmacies" data-id="${escapeHtml(item.id)}">حذف</button></td></tr>`).join('') : '<tr><td colspan="5">لا توجد صيدليات بعد.</td></tr>'}</tbody></table></div></div>`;
}

function adminMedicines(data) {
  const editing = data.medicines.find((item) => item.id === state.adminEditId) || {};
  return `<div class="section-head"><div><h2>الأدوية والمخزون</h2><p>أضف المنتج والسعر والكمية واختر الصورة من جهازك مباشرة.</p></div><button class="button secondary" data-admin-reset>دواء جديد</button></div><section class="card admin-form-card"><form id="admin-medicine-form" class="admin-form-grid"><input type="hidden" name="id" value="${escapeHtml(editing.id || '')}" /><div class="field"><label>اسم الدواء</label><input name="name" required value="${escapeHtml(editing.name || '')}" /></div><div class="field"><label>المادة الفعالة</label><input name="genericName" value="${escapeHtml(editing.generic_name || '')}" /></div><div class="field"><label>الصيدلية</label><select name="pharmacyId" required>${adminOptions(data.pharmacies.filter((item) => item.status !== 'inactive'), 'id', (item) => item.name || item.id, editing.pharmacy_id || '')}</select></div><div class="field"><label>التصنيف</label><select name="categoryId">${adminOptions(data.categories.filter((item) => item.status !== 'inactive'), 'id', (item) => item.name || item.id, editing.category_id || '')}</select></div><div class="field"><label>السعر بالعملات</label><input name="coinPrice" type="number" min="0" step="1" required value="${Number(editing.coin_price ?? editing.price ?? 0)}" /></div><div class="field"><label>المخزون</label><input name="stock" type="number" min="0" step="1" required value="${Number(editing.stock || 0)}" /></div><div class="field"><label>الحالة</label><select name="status"><option value="active" ${editing.status !== 'inactive' ? 'selected' : ''}>ظاهر في الكتالوج</option><option value="inactive" ${editing.status === 'inactive' ? 'selected' : ''}>مخفي</option></select></div><div class="field"><label>صورة الدواء</label><input name="imageFile" type="file" accept="image/*" /><small>اختياري، تُرفع داخل Firebase Storage دون كتابة رابط.</small></div><div class="toolbar admin-form-actions"><button class="button" type="submit">${editing.id ? 'حفظ الدواء' : 'إضافة الدواء'}</button></div></form></section><div class="card"><div class="table-wrap"><table><thead><tr><th>الدواء</th><th>الصيدلية</th><th>السعر</th><th>المخزون</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${data.medicines.length ? data.medicines.map((item) => `<tr><td><strong>${escapeHtml(item.name || '—')}</strong><br><small>${escapeHtml(item.generic_name || '')}</small></td><td>${escapeHtml(data.pharmacies.find((p) => p.id === item.pharmacy_id)?.name || item.pharmacy_id || '—')}</td><td>${money(item.coin_price ?? item.price)} عملة</td><td>${money(item.stock)}</td><td>${statusBadge(item.status || 'active')}</td><td><button class="button small secondary" data-admin-medicine-edit="${escapeHtml(item.id)}">تعديل</button><button class="button small danger" data-admin-delete="medicines" data-id="${escapeHtml(item.id)}">حذف</button></td></tr>`).join('') : '<tr><td colspan="6">لا توجد أدوية بعد.</td></tr>'}</tbody></table></div></div>`;
}

function adminCategories(data) {
  const editing = data.categories.find((item) => item.id === state.adminEditId) || {};
  return `<div class="section-head"><div><h2>تصنيفات الأدوية</h2><p>أنشئ التصنيفات التي تظهر للمستخدم في البحث.</p></div><button class="button secondary" data-admin-reset>تصنيف جديد</button></div><section class="card admin-form-card"><form id="admin-category-form" class="admin-form-grid"><input type="hidden" name="id" value="${escapeHtml(editing.id || '')}" /><div class="field"><label>اسم التصنيف</label><input name="name" required value="${escapeHtml(editing.name || '')}" /></div><div class="field"><label>الحالة</label><select name="status"><option value="active" ${editing.status !== 'inactive' ? 'selected' : ''}>نشط</option><option value="inactive" ${editing.status === 'inactive' ? 'selected' : ''}>غير نشط</option></select></div><div class="toolbar admin-form-actions"><button class="button" type="submit">${editing.id ? 'حفظ التصنيف' : 'إضافة التصنيف'}</button></div></form></section><div class="card"><div class="table-wrap"><table><thead><tr><th>التصنيف</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${data.categories.length ? data.categories.map((item) => `<tr><td>${escapeHtml(item.name || '—')}</td><td>${statusBadge(item.status || 'active')}</td><td><button class="button small secondary" data-admin-category-edit="${escapeHtml(item.id)}">تعديل</button></td></tr>`).join('') : '<tr><td colspan="3">لا توجد تصنيفات بعد.</td></tr>'}</tbody></table></div></div>`;
}

function adminWallets(data) {
  const editing = data.wallets.find((item) => item.id === state.adminEditId) || {};
  return `<div class="section-head"><div><h2>المحافظ المعتمدة</h2><p>بيانات التحويل التي سيستخدمها العملاء لطلب شحن الرصيد.</p></div><button class="button secondary" data-admin-reset>محفظة جديدة</button></div><section class="card admin-form-card"><form id="admin-wallet-form" class="admin-form-grid"><input type="hidden" name="id" value="${escapeHtml(editing.id || '')}" /><div class="field"><label>اسم المحفظة</label><input name="name" required value="${escapeHtml(editing.name || '')}" placeholder="مثال: محفظة الصيدلية" /></div><div class="field"><label>المزوّد</label><input name="provider" required value="${escapeHtml(editing.provider || '')}" placeholder="اسم الخدمة" /></div><div class="field"><label>رقم الحساب أو الهاتف</label><input name="accountNumber" required value="${escapeHtml(editing.account_number || '')}" /></div><div class="field"><label>التعليمات</label><textarea name="instructions">${escapeHtml(editing.instructions || '')}</textarea></div><div class="field"><label>الحالة</label><select name="status"><option value="active" ${editing.status !== 'inactive' ? 'selected' : ''}>ظاهرة</option><option value="inactive" ${editing.status === 'inactive' ? 'selected' : ''}>مخفية</option></select></div><div class="toolbar admin-form-actions"><button class="button" type="submit">${editing.id ? 'حفظ المحفظة' : 'إضافة المحفظة'}</button></div></form></section><div class="card"><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>المزوّد</th><th>الحساب</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${data.wallets.length ? data.wallets.map((item) => `<tr><td>${escapeHtml(item.name || '—')}</td><td>${escapeHtml(item.provider || '—')}</td><td>${escapeHtml(item.account_number || '—')}</td><td>${statusBadge(item.status || 'active')}</td><td><button class="button small secondary" data-admin-wallet-edit="${escapeHtml(item.id)}">تعديل</button><button class="button small danger" data-admin-delete="wallet_accounts" data-id="${escapeHtml(item.id)}">حذف</button></td></tr>`).join('') : '<tr><td colspan="5">لا توجد محافظ بعد.</td></tr>'}</tbody></table></div></div>`;
}

function adminRecharges(data) {
  return `<div class="section-head"><div><h2>طلبات شحن المحافظ</h2><p>راجع الإثبات ثم وافق أو ارفض. الموافقة تضيف العملات إلى رصيد المستخدم.</p></div></div><div class="card"><div class="table-wrap"><table><thead><tr><th>المستخدم</th><th>المبلغ</th><th>رقم العملية</th><th>الحالة</th><th>الإثبات</th><th>إجراء</th></tr></thead><tbody>${data.recharges.length ? data.recharges.map((item) => { const user = data.users.find((u) => u.id === item.user_id); return `<tr><td>${escapeHtml(user?.full_name || user?.email || item.user_id || '—')}</td><td>${money(item.amount)} عملة</td><td>${escapeHtml(item.reference || '—')}</td><td>${statusBadge(item.status || 'pending')}</td><td>${item.proof_url ? `<a class="button small secondary" href="${escapeHtml(item.proof_url)}" target="_blank" rel="noopener">فتح الإثبات</a>` : '—'}</td><td>${item.status === 'pending' ? `<button class="button small" data-recharge-action="approve" data-id="${escapeHtml(item.id)}">موافقة</button><button class="button small danger" data-recharge-action="reject" data-id="${escapeHtml(item.id)}">رفض</button>` : 'تمت المعالجة'}</td></tr>`; }).join('') : '<tr><td colspan="6">لا توجد طلبات شحن.</td></tr>'}</tbody></table></div></div>`;
}

function adminOrders(data) {
  return `<div class="section-head"><div><h2>إدارة الطلبات</h2><p>غيّر حالة الطلب ليتابع العميل والصيدلية سيره.</p></div></div><div class="card"><div class="table-wrap"><table><thead><tr><th>الطلب</th><th>العميل</th><th>الصيدلية</th><th>الإجمالي</th><th>الحالة</th><th>حفظ</th></tr></thead><tbody>${data.orders.length ? data.orders.map((item) => { const user = data.users.find((u) => u.id === item.user_id); return `<tr><td>#${escapeHtml(item.id.slice(0, 8).toUpperCase())}</td><td>${escapeHtml(user?.full_name || user?.email || item.user_id || '—')}</td><td>${escapeHtml(data.pharmacies.find((p) => p.id === item.pharmacy_id)?.name || item.pharmacy_id || '—')}</td><td>${money(item.total_coins)} عملة</td><td><select class="status-select" data-order-status="${escapeHtml(item.id)}"><option value="pending" ${item.status === 'pending' ? 'selected' : ''}>قيد المراجعة</option><option value="confirmed" ${item.status === 'confirmed' ? 'selected' : ''}>مؤكد</option><option value="preparing" ${item.status === 'preparing' ? 'selected' : ''}>قيد التجهيز</option><option value="out_for_delivery" ${item.status === 'out_for_delivery' ? 'selected' : ''}>خرج للتوصيل</option><option value="delivered" ${item.status === 'delivered' ? 'selected' : ''}>تم التسليم</option><option value="cancelled" ${item.status === 'cancelled' ? 'selected' : ''}>ملغى</option></select></td><td><button class="button small" data-order-save="${escapeHtml(item.id)}">حفظ</button></td></tr>`; }).join('') : '<tr><td colspan="6">لا توجد طلبات.</td></tr>'}</tbody></table></div></div>`;
}

function adminComplaints(data) {
  return `<div class="section-head"><div><h2>البلاغات</h2><p>راجع بلاغات العملاء وأرسل الرد من نفس الشاشة.</p></div></div><div class="card"><div class="table-wrap"><table><thead><tr><th>العنوان</th><th>العميل</th><th>التفاصيل</th><th>الحالة</th><th>الرد</th><th>حفظ</th></tr></thead><tbody>${data.complaints.length ? data.complaints.map((item) => { const user = data.users.find((u) => u.id === item.user_id); return `<tr><td>${escapeHtml(item.title || '—')}</td><td>${escapeHtml(user?.full_name || user?.email || item.user_id || '—')}</td><td>${escapeHtml(item.description || '—')}</td><td><select class="status-select" data-complaint-status="${escapeHtml(item.id)}"><option value="open" ${item.status === 'open' ? 'selected' : ''}>مفتوح</option><option value="in_progress" ${item.status === 'in_progress' ? 'selected' : ''}>قيد المعالجة</option><option value="resolved" ${item.status === 'resolved' ? 'selected' : ''}>تم الحل</option><option value="rejected" ${item.status === 'rejected' ? 'selected' : ''}>مرفوض</option></select></td><td><input class="inline-input" data-complaint-response="${escapeHtml(item.id)}" value="${escapeHtml(item.response || '')}" placeholder="اكتب الرد" /></td><td><button class="button small" data-complaint-save="${escapeHtml(item.id)}">حفظ</button></td></tr>`; }).join('') : '<tr><td colspan="6">لا توجد بلاغات.</td></tr>'}</tbody></table></div></div>`;
}

async function createManagedUser(formData) {
  const secondaryName = `manager-create-${Date.now()}`;
  const secondaryApp = initializeApp(firebaseConfig, secondaryName);
  const secondaryAuth = getSecondaryAuth(secondaryApp);
  try {
    const credentials = await createUserWithEmailAndPassword(secondaryAuth, String(formData.get('email')).trim(), String(formData.get('password')));
    await updateProfile(credentials.user, { displayName: String(formData.get('fullName') || '').trim() });
    await signOut(secondaryAuth);
    return credentials.user.uid;
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

async function syncMembership(uid, pharmacyId, role) {
  const memberships = await getDocs(query(collection(db, 'pharmacy_users'), where('user_id', '==', uid)));
  await Promise.all(memberships.docs.map((item) => deleteDoc(item.ref)));
  if (role === 'pharmacy' && pharmacyId) await setDoc(doc(db, 'pharmacy_users', `${pharmacyId}_${uid}`), { pharmacy_id: pharmacyId, user_id: uid, role: 'pharmacy', status: 'active', created_at: serverTimestamp(), updated_at: serverTimestamp() });
}

async function processRecharge(requestId, approve) {
  const rechargeRef = doc(db, 'recharge_requests', requestId);
  const status = approve ? 'approved' : 'rejected';
  let recharge;
  await runTransaction(db, async (transaction) => {
    const rechargeSnapshot = await transaction.get(rechargeRef);
    recharge = rechargeSnapshot.exists() ? rechargeSnapshot.data() : null;
    if (!recharge || recharge.status !== 'pending') throw new Error('طلب الشحن غير موجود أو تمت معالجته سابقاً.');
    transaction.update(rechargeRef, { status, reviewed_by: state.user.uid, reviewed_at: serverTimestamp(), review_reason: approve ? '' : 'تم رفض الطلب من الإدارة.' });
    if (approve) transaction.update(doc(db, 'users', recharge.user_id), { coins: increment(Number(recharge.amount) || 0), updated_at: serverTimestamp() });
  });
  await addDoc(collection(db, 'notifications'), { user_id: recharge.user_id, type: 'recharge', title: approve ? 'تمت الموافقة على الشحن' : 'تم رفض طلب الشحن', body: approve ? `تمت إضافة ${recharge.amount} عملة إلى رصيدك.` : 'يرجى مراجعة بيانات التحويل.', read: false, created_at: serverTimestamp() });
}

async function saveAdminForm(form, collectionName, fieldMap) {
  const formData = new FormData(form);
  const id = String(formData.get('id') || '').trim();
  const payload = { ...fieldMap(formData), updated_at: serverTimestamp() };
  if (id) await updateDoc(doc(db, collectionName, id), payload);
  else await addDoc(collection(db, collectionName), { ...payload, created_at: serverTimestamp() });
}

async function bindAdminActions(outlet, data) {
  $$('[data-admin-tab]').forEach((button) => button.addEventListener('click', () => { state.adminTab = button.dataset.adminTab; state.adminEditId = null; renderAdmin(outlet); }));
  $$('[data-admin-reset]').forEach((button) => button.addEventListener('click', () => { state.adminEditId = null; renderAdmin(outlet); }));
  $$('[data-admin-user-edit]').forEach((button) => button.addEventListener('click', () => { state.adminEditId = button.dataset.adminUserEdit; state.adminTab = 'users'; renderAdmin(outlet); }));
  $$('[data-admin-pharmacy-edit]').forEach((button) => button.addEventListener('click', () => { state.adminEditId = button.dataset.adminPharmacyEdit; state.adminTab = 'pharmacies'; renderAdmin(outlet); }));
  $$('[data-admin-medicine-edit]').forEach((button) => button.addEventListener('click', () => { state.adminEditId = button.dataset.adminMedicineEdit; state.adminTab = 'medicines'; renderAdmin(outlet); }));
  $$('[data-admin-category-edit]').forEach((button) => button.addEventListener('click', () => { state.adminEditId = button.dataset.adminCategoryEdit; state.adminTab = 'categories'; renderAdmin(outlet); }));
  $$('[data-admin-wallet-edit]').forEach((button) => button.addEventListener('click', () => { state.adminEditId = button.dataset.adminWalletEdit; state.adminTab = 'wallets'; renderAdmin(outlet); }));
  $$('[data-admin-delete]').forEach((button) => button.addEventListener('click', async () => { if (!window.confirm('هل تريد حذف هذا السجل؟')) return; try { await deleteDoc(doc(db, button.dataset.adminDelete, button.dataset.id)); toast('تم الحذف.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); } }));

  $('#admin-user-form')?.addEventListener('submit', async (event) => { event.preventDefault(); const formData = new FormData(event.currentTarget); const uid = String(formData.get('uid') || ''); try { let userId = uid; if (!uid) userId = await createManagedUser(formData); const role = String(formData.get('role')); await setDoc(doc(db, 'users', userId), { id: userId, email: String(formData.get('email')).trim(), full_name: String(formData.get('fullName') || '').trim(), phone: String(formData.get('phone') || '').trim(), role, status: String(formData.get('status')), coins: Math.max(0, Number(formData.get('coins')) || 0), pharmacy_id: String(formData.get('pharmacyId') || ''), updated_at: serverTimestamp(), ...(uid ? {} : { created_at: serverTimestamp() }) }, { merge: true }); await syncMembership(userId, String(formData.get('pharmacyId') || ''), role); state.adminEditId = null; toast(uid ? 'تم تحديث الحساب والصلاحيات.' : 'تم إنشاء الحساب بنجاح.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); } });
  $$('[data-admin-disable-user]').forEach((button) => button.addEventListener('click', async () => { if (!state.adminEditId) return; try { await updateDoc(doc(db, 'users', state.adminEditId), { status: 'inactive', updated_at: serverTimestamp() }); toast('تم إيقاف الحساب.'); state.adminEditId = null; await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); } }));
  $('#admin-pharmacy-form')?.addEventListener('submit', async (event) => { event.preventDefault(); const formData = new FormData(event.currentTarget); try { const id = String(formData.get('id') || ''); const ownerUserId = String(formData.get('ownerUserId') || ''); const previousOwnerId = data.pharmacies.find((item) => item.id === id)?.owner_user_id || ''; const payload = { name: String(formData.get('name')).trim(), phone: String(formData.get('phone') || '').trim(), address: String(formData.get('address') || '').trim(), owner_user_id: ownerUserId, status: String(formData.get('status')), latitude: Number(formData.get('latitude')) || null, longitude: Number(formData.get('longitude')) || null, updated_at: serverTimestamp() }; let pharmacyId = id; if (id) await updateDoc(doc(db, 'pharmacies', id), payload); else { const created = await addDoc(collection(db, 'pharmacies'), { ...payload, created_at: serverTimestamp() }); pharmacyId = created.id; } if (previousOwnerId && previousOwnerId !== ownerUserId) { await updateDoc(doc(db, 'users', previousOwnerId), { role: 'user', pharmacy_id: '', updated_at: serverTimestamp() }); await syncMembership(previousOwnerId, '', 'user'); } if (ownerUserId) { await updateDoc(doc(db, 'users', ownerUserId), { role: 'pharmacy', pharmacy_id: pharmacyId, updated_at: serverTimestamp() }); await syncMembership(ownerUserId, pharmacyId, 'pharmacy'); } state.adminEditId = null; toast('تم حفظ الصيدلية.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); } });
  $('#admin-medicine-form')?.addEventListener('submit', async (event) => { event.preventDefault(); const formData = new FormData(event.currentTarget); const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true; try { const id = String(formData.get('id') || '').trim(); const pharmacyId = String(formData.get('pharmacyId')); const medicinePayload = { name: String(formData.get('name')).trim(), generic_name: String(formData.get('genericName') || '').trim(), pharmacy_id: pharmacyId, category_id: String(formData.get('categoryId') || ''), coin_price: Math.max(0, Number(formData.get('coinPrice')) || 0), price: Math.max(0, Number(formData.get('coinPrice')) || 0), stock: Math.max(0, Number(formData.get('stock')) || 0), status: String(formData.get('status')), updated_at: serverTimestamp() }; const medicineRef = id ? doc(db, 'medicines', id) : doc(collection(db, 'medicines')); if (id) await updateDoc(medicineRef, medicinePayload); else await setDoc(medicineRef, { ...medicinePayload, created_at: serverTimestamp(), image_url: '' }); const imageFile = formData.get('imageFile'); if (imageFile?.size) { const image = await uploadAppFile(imageFile, `medicines/${pharmacyId}`); await updateDoc(medicineRef, { image_url: image.url, image_path: image.path, updated_at: serverTimestamp() }); } state.adminEditId = null; toast('تم حفظ الدواء والمخزون.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
  $('#admin-category-form')?.addEventListener('submit', async (event) => { event.preventDefault(); try { await saveAdminForm(event.currentTarget, 'medicine_categories', (formData) => ({ name: String(formData.get('name')).trim(), status: String(formData.get('status')) })); state.adminEditId = null; toast('تم حفظ التصنيف.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); } });
  $('#admin-wallet-form')?.addEventListener('submit', async (event) => { event.preventDefault(); try { await saveAdminForm(event.currentTarget, 'wallet_accounts', (formData) => ({ name: String(formData.get('name')).trim(), provider: String(formData.get('provider')).trim(), account_number: String(formData.get('accountNumber')).trim(), instructions: String(formData.get('instructions') || '').trim(), status: String(formData.get('status')) })); state.adminEditId = null; toast('تم حفظ المحفظة.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); } });
  $$('[data-recharge-action]').forEach((button) => button.addEventListener('click', async () => { button.disabled = true; try { await processRecharge(button.dataset.id, button.dataset.rechargeAction === 'approve'); toast(button.dataset.rechargeAction === 'approve' ? 'تمت الموافقة وإضافة الرصيد.' : 'تم رفض طلب الشحن.'); await renderAdmin(outlet); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } }));
  $$('[data-order-save]').forEach((button) => button.addEventListener('click', async () => { try { const status = $(`[data-order-status="${button.dataset.orderSave}"]`).value; await updateDoc(doc(db, 'orders', button.dataset.orderSave), { status, updated_at: serverTimestamp() }); toast('تم تحديث حالة الطلب.'); } catch (error) { toast(errorText(error), 'error'); } }));
  $$('[data-complaint-save]').forEach((button) => button.addEventListener('click', async () => { try { const id = button.dataset.complaintSave; await updateDoc(doc(db, 'complaints', id), { status: $(`[data-complaint-status="${id}"]`).value, response: $(`[data-complaint-response="${id}"]`).value.trim(), responded_by: state.user.uid, updated_at: serverTimestamp() }); toast('تم حفظ رد البلاغ.'); } catch (error) { toast(errorText(error), 'error'); } }));
}

async function renderAdmin(outlet) {
  if (state.profile?.role !== 'admin') { outlet.innerHTML = emptyState('ليس لديك صلاحية', 'هذه المساحة للمدير فقط.', '×'); return; }
  outlet.innerHTML = `<div class="section-head"><div><h2>لوحة المدير</h2><p>كل عمليات الإدارة متاحة من داخل التطبيق.</p></div><button class="button secondary" id="admin-refresh">تحديث البيانات</button></div>${adminTabs()}<div id="admin-workspace">${emptyState('جارٍ تحميل لوحة الإدارة', 'يتم جلب البيانات الحالية من Firebase.', '…')}</div>`;
  try {
    const data = await loadAdminData();
    let content = adminOverview(data);
    if (state.adminTab === 'users') content = adminUsers(data, outlet);
    if (state.adminTab === 'pharmacies') content = adminPharmacies(data);
    if (state.adminTab === 'medicines') content = adminMedicines(data);
    if (state.adminTab === 'categories') content = adminCategories(data);
    if (state.adminTab === 'wallets') content = adminWallets(data);
    if (state.adminTab === 'recharges') content = adminRecharges(data);
    if (state.adminTab === 'orders') content = adminOrders(data);
    if (state.adminTab === 'complaints') content = adminComplaints(data);
    $('#admin-workspace').innerHTML = content;
    $('#admin-refresh').addEventListener('click', () => renderAdmin(outlet));
    await bindAdminActions(outlet, data);
  } catch (error) {
    $('#admin-workspace').innerHTML = emptyState('تعذر تحميل لوحة الإدارة', errorText(error), '×');
  }
}

async function renderPharmacy(outlet) {
  if (state.profile?.role !== 'pharmacy') { outlet.innerHTML = emptyState('ليس لديك صلاحية', 'هذه المساحة لحسابات الصيدليات.', '×'); return; }
  const snapshot = await getDocs(query(collection(db, 'medicines'), where('pharmacy_id', '==', state.profile.pharmacy_id), orderBy('name'), limit(40)));
  const categorySnapshot = await getDocs(query(collection(db, 'medicine_categories'), where('status', '==', 'active'), orderBy('name')));
  const medicines = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  const categories = categorySnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>إدارة الصيدلية</h2><p>أضف أدوية صيدليتك وعدّل أسعارها ومخزونها مباشرة.</p></div></div><section class="card admin-form-card"><form id="pharmacy-medicine-form" class="admin-form-grid"><div class="field"><label>اسم الدواء</label><input name="name" required /></div><div class="field"><label>المادة الفعالة</label><input name="genericName" /></div><div class="field"><label>التصنيف</label><select name="categoryId"><option value="">بدون تصنيف</option>${categories.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')}</select></div><div class="field"><label>السعر بالعملات</label><input name="coinPrice" type="number" min="0" required /></div><div class="field"><label>المخزون</label><input name="stock" type="number" min="0" required /></div><div class="field"><label>صورة الدواء</label><input name="imageFile" type="file" accept="image/*" /><small>اختياري، اختر الصورة من جهازك وسيتم حفظها داخل Firebase Storage.</small></div><button class="button" type="submit">إضافة الدواء</button></form></section><section class="card" style="padding:20px;margin-bottom:18px"><form id="medicine-image-form" class="form-grid"><div class="field"><label>رفع صورة لدواء موجود</label><select name="medicineId" required>${medicines.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')}</select></div><div class="field"><label>الصورة</label><input name="image" type="file" accept="image/*" required /></div><button class="button" type="submit" ${medicines.length ? '' : 'disabled'}>رفع الصورة وحفظها</button></form></section><div class="card">${medicines.length ? `<div class="table-wrap"><table><thead><tr><th>الدواء</th><th>السعر</th><th>المخزون</th><th>الحالة</th><th>الصورة</th></tr></thead><tbody>${medicines.map((item) => `<tr><td><strong>${escapeHtml(item.name)}</strong><br><small>${escapeHtml(item.generic_name || '')}</small></td><td>${money(item.coin_price ?? item.price)} عملة</td><td>${money(item.stock)}</td><td>${statusBadge(item.status)}</td><td>${item.image_url ? '<span class="badge">موجودة</span>' : '<span class="badge red">غير مضافة</span>'}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد أدوية بعد', 'أضف أول دواء من النموذج أعلاه.', '✚')}</div>`;
  $('#pharmacy-medicine-form').addEventListener('submit', async (event) => { event.preventDefault(); const formData = new FormData(event.currentTarget); const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true; try { const medicineRef = doc(collection(db, 'medicines')); await setDoc(medicineRef, { name: String(formData.get('name')).trim(), generic_name: String(formData.get('genericName') || '').trim(), pharmacy_id: state.profile.pharmacy_id, category_id: String(formData.get('categoryId') || ''), coin_price: Math.max(0, Number(formData.get('coinPrice')) || 0), price: Math.max(0, Number(formData.get('coinPrice')) || 0), stock: Math.max(0, Number(formData.get('stock')) || 0), image_url: '', status: 'active', created_at: serverTimestamp(), updated_at: serverTimestamp() }); const imageFile = formData.get('imageFile'); if (imageFile?.size) { const image = await uploadAppFile(imageFile, `medicines/${state.profile.pharmacy_id}`); await updateDoc(medicineRef, { image_url: image.url, image_path: image.path, updated_at: serverTimestamp() }); } toast('تمت إضافة الدواء.'); await renderPharmacy(outlet); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
  $('#medicine-image-form')?.addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const file = data.get('image'); const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true; try { const image = await uploadAppFile(file, `medicines/${state.profile.pharmacy_id}`); await updateDoc(doc(db, 'medicines', data.get('medicineId')), { image_url: image.url, image_path: image.path, updated_at: serverTimestamp() }); toast('تم رفع الصورة وحفظها داخل التخزين.'); await renderPharmacy(outlet); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
}

function navigate(route) { state.route = route; location.hash = route; render(); }

window.addEventListener('hashchange', () => { state.route = location.hash.replace('#', '') || 'home'; render(); });

if (firebaseReady) {
  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    if (user) {
      try { state.profile = await getProfile(user.uid); if (state.profile?.status === 'inactive') { toast('هذا الحساب موقوف من الإدارة.', 'error'); await signOut(auth); return; } state.cart = await getCart(user.uid); state.favorites = await getFavorites(user.uid); } catch (error) { toast(errorText(error), 'error'); }
    } else { state.profile = null; state.cart = []; state.favorites = new Set(); }
    render();
  });
} else {
  renderAuth();
}

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
