import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile } from 'firebase/auth';
import { addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp, where } from 'firebase/firestore';
import { auth, db, firebaseReady } from './firebase.js';
import { getProfile, listCategories, listMedicines } from './data.js';
import { addCartItem, createComplaint, createOrder, getCart, getFavorites, removeCartItem, toggleFavorite } from './actions.js';
import { $, $$, dateText, emptyState, escapeHtml, money, setupNotice, statusBadge, toast } from './ui.js';
import { uploadMedicineImage } from './imagekit.js';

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
  theme: localStorage.getItem('pharmacyti-theme') || 'light'
};

document.documentElement.dataset.theme = state.theme;

function errorText(error) {
  const map = { 'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.', 'auth/email-already-in-use': 'هذا البريد مستخدم مسبقاً.', 'auth/weak-password': 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', 'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة.', 'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.', FIREBASE_NOT_CONFIGURED: 'أضف إعداد Firebase الحقيقي أولاً.' };
  return map[error?.code] || map[error?.message] || error?.message || 'تعذر تنفيذ العملية.';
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
  <div class="grid grid-2"><section class="card" style="padding:22px"><div class="section-head" style="margin:0 0 14px"><div><h2>تدفق العمل</h2><p>كل خطوة مرتبطة بالبيانات الفعلية عند التفعيل.</p></div></div><div class="grid" style="gap:12px"><div class="setup-card">01 — اختر الدواء والكمية من المخزون المنشور.</div><div class="setup-card">02 — راجع العنوان ورصيد العملات قبل إرسال الطلب.</div><div class="setup-card">03 — تابع الحالة والإشعارات من صفحة الطلبات.</div></div></section><section class="card" style="padding:22px"><div class="section-head" style="margin:0 0 14px"><div><h2>التوصيل والخرائط</h2><p>OpenStreetMap وOpenRouteService ضمن طبقة آمنة.</p></div></div><div class="empty" style="padding:24px 10px"><div class="empty-icon">⌖</div><h3>الموقع يُحفظ مع الطلب</h3><p>بعد تفعيل Functions ومفتاح OpenRouteService الجديد، تُحسب المسافة والزمن ويظهر مسار التوصيل.</p></div></section></div>`;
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
  outlet.innerHTML = `<div class="section-head"><div><h2>السلة</h2><p>المبالغ بالعملات. التحقق النهائي يتم على الخادم.</p></div></div><div class="card">${state.cart.length ? `<div class="table-wrap"><table><thead><tr><th>الدواء</th><th>الصيدلية</th><th>الكمية</th><th>السعر</th><th></th></tr></thead><tbody>${state.cart.map((item) => `<tr><td><strong>${escapeHtml(item.medicine_name)}</strong></td><td>${escapeHtml(item.pharmacy_id || '—')}</td><td>${money(item.quantity)}</td><td>${money(item.unit_price * item.quantity)} عملة</td><td><button class="button danger small" data-remove-cart="${item.id}">إزالة</button></td></tr>`).join('')}</tbody></table></div><div style="display:flex;justify-content:space-between;align-items:center;padding:18px;gap:12px"><strong>الإجمالي: ${money(total)} عملة</strong><button class="button" id="create-order" ${state.profile?.coins < total ? 'disabled' : ''}>تأكيد الطلب</button></div>${state.profile?.coins < total ? '<div class="setup-card" style="margin:0 18px 18px">رصيدك غير كافٍ. اشحن المحفظة قبل إتمام الطلب.</div>' : ''}` : emptyState('السلة فارغة', 'أضف دواءً من الكتالوج، وستظهر العناصر هنا من Firestore.', '◌')}</div>`;
  $$('[data-remove-cart]').forEach((button) => button.addEventListener('click', async () => { await removeCartItem(button.dataset.removeCart); toast('تمت إزالة العنصر.'); render(); }));
  $('#create-order')?.addEventListener('click', async () => { const button = $('#create-order'); button.disabled = true; try { await createOrder(); toast('تم إنشاء الطلب بنجاح.'); navigate('orders'); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
}

async function renderOrders(outlet) {
  const snapshot = await getDocs(query(collection(db, 'orders'), where('user_id', '==', state.user.uid), orderBy('created_at', 'desc'), limit(30)));
  state.orders = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>طلباتي</h2><p>التحديثات تصل من Firestore، والإشعارات من FCM.</p></div><button class="button secondary" data-route="medicines">طلب جديد</button></div><div class="card">${state.orders.length ? `<div class="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th>التوصيل</th></tr></thead><tbody>${state.orders.map((order) => `<tr><td><strong>#${escapeHtml(order.id.slice(0, 8).toUpperCase())}</strong></td><td>${dateText(order.created_at)}</td><td>${money(order.total_coins)} عملة</td><td>${statusBadge(order.status)}</td><td>${order.distance_km ? `${money(order.distance_km)} كم` : 'يُحسب بعد تحديد الموقع'}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد طلبات بعد', 'عند إنشاء أول طلب سيظهر هنا مع حالته ومسار التوصيل.', '≡')}</div>`;
  bindHome();
}

async function renderWallet(outlet) {
  const snapshot = await getDocs(query(collection(db, 'recharge_requests'), where('user_id', '==', state.user.uid), orderBy('created_at', 'desc'), limit(10)));
  const requests = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>المحفظة والعملات</h2><p>لا يمكن شراء دواء دون رصيد كافٍ.</p></div></div><div class="grid grid-2"><div class="card stat-card"><div class="stat-head"><span>الرصيد الحالي</span><span>◇</span></div><div class="stat-value">${money(state.profile?.coins)} عملة</div><div class="stat-note">يُحدّث تلقائياً بعد موافقة المدير.</div></div><section class="card" style="padding:22px"><h2 style="margin-top:0;font:700 1.1rem Tajawal">طلب شحن</h2><form id="recharge-form" class="form-grid"><div class="field"><label>المحفظة المستخدمة</label><input name="walletId" required placeholder="معرّف المحفظة من الإدارة" /></div><div class="field"><label>المبلغ بالعملات</label><input name="amount" type="number" min="1" required /></div><div class="field"><label>رقم العملية</label><input name="reference" required /></div><div class="field"><label>رابط إثبات التحويل</label><input name="proofUrl" type="url" required placeholder="ارفع الملف إلى Storage ثم ألصق الرابط" /></div><button class="button" type="submit">إرسال طلب الشحن</button></form></section></div><div class="section-head"><div><h2>طلبات الشحن السابقة</h2><p>حالة كل طلب مرتبطة بمراجعة المدير.</p></div></div><div class="card">${requests.length ? `<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>المبلغ</th><th>رقم العملية</th><th>الحالة</th></tr></thead><tbody>${requests.map((item) => `<tr><td>${dateText(item.created_at)}</td><td>${money(item.amount)} عملة</td><td>${escapeHtml(item.reference)}</td><td>${statusBadge(item.status)}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد طلبات شحن', 'أرسل أول طلب شحن بعد التحويل إلى محفظة معتمدة.', '◇')}</div>`;
  $('#recharge-form').addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); try { await addDoc(collection(db, 'recharge_requests'), { user_id: state.user.uid, wallet_id: data.get('walletId'), amount: Number(data.get('amount')), reference: data.get('reference'), proof_url: data.get('proofUrl'), status: 'pending', created_at: serverTimestamp() }); toast('تم إرسال طلب الشحن للمراجعة.'); renderWallet(outlet); } catch (error) { toast(errorText(error), 'error'); } });
}

async function renderProfile(outlet) {
  outlet.innerHTML = `<div class="section-head"><div><h2>حسابي</h2><p>بياناتك الشخصية محفوظة في users.</p></div></div><section class="card" style="padding:24px;max-width:720px"><form id="profile-form" class="form-grid"><div class="field"><label>الاسم الكامل</label><input name="fullName" required value="${escapeHtml(state.profile?.full_name || state.user.displayName || '')}" /></div><div class="field"><label>البريد الإلكتروني</label><input disabled value="${escapeHtml(state.user.email || '')}" /></div><div class="field"><label>رقم الهاتف</label><input name="phone" value="${escapeHtml(state.profile?.phone || '')}" /></div><div class="field"><label>رابط الصورة الشخصية</label><input name="avatarUrl" type="url" value="${escapeHtml(state.profile?.avatar_url || '')}" /></div><button class="button" type="submit">حفظ التغييرات</button></form></section>`;
  $('#profile-form').addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); try { const { updateDoc, doc } = await import('firebase/firestore'); await updateDoc(doc(db, 'users', state.user.uid), { full_name: data.get('fullName'), phone: data.get('phone'), avatar_url: data.get('avatarUrl'), updated_at: serverTimestamp() }); await updateProfile(state.user, { displayName: data.get('fullName') }); state.profile = await getProfile(state.user.uid); toast('تم حفظ الحساب.'); render(); } catch (error) { toast(errorText(error), 'error'); } });
}

async function renderComplaints(outlet) {
  const snapshot = await getDocs(query(collection(db, 'complaints'), where('user_id', '==', state.user.uid), orderBy('created_at', 'desc'), limit(20)));
  const complaints = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>البلاغات</h2><p>تابع البلاغات المرسلة إلى الإدارة.</p></div></div><section class="card" style="padding:22px"><form id="complaint-form" class="form-grid"><div class="field"><label>عنوان البلاغ</label><input name="title" required /></div><div class="field"><label>التفاصيل</label><textarea name="description" required></textarea></div><button class="button" type="submit">إرسال البلاغ</button></form></section><div class="card" style="margin-top:18px">${complaints.length ? complaints.map((item) => `<div style="padding:17px;border-bottom:1px solid var(--line)"><strong>${escapeHtml(item.title)}</strong><div style="margin-top:6px;color:var(--muted);font-size:.83rem">${escapeHtml(item.description)}</div><div style="margin-top:10px">${statusBadge(item.status)}</div></div>`).join('') : emptyState('لا توجد بلاغات', 'ستظهر البلاغات والردود الإدارية هنا.', '×')}</div>`;
  $('#complaint-form').addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); try { await createComplaint({ user_id: state.user.uid, title: data.get('title'), description: data.get('description') }); toast('تم إرسال البلاغ.'); renderComplaints(outlet); } catch (error) { toast(errorText(error), 'error'); } });
}

async function renderAdmin(outlet) {
  if (state.profile?.role !== 'admin') { outlet.innerHTML = emptyState('ليس لديك صلاحية', 'هذه المساحة للمدير فقط.', '×'); return; }
  const [users, pharmacies, orders] = await Promise.all([getDocs(query(collection(db, 'users'), orderBy('created_at', 'desc'), limit(8))), getDocs(query(collection(db, 'pharmacies'), orderBy('created_at', 'desc'), limit(8))), getDocs(query(collection(db, 'orders'), orderBy('created_at', 'desc'), limit(8)))]);
  outlet.innerHTML = `<div class="hero"><h2>لوحة تحكم الإدارة</h2><p>مركز عمليات موحد للمستخدمين والصيدليات والطلبات. كل الأرقام أدناه تُقرأ من مشروع Firebase الحالي.</p></div><div class="grid grid-3 stats"><div class="card stat-card"><div class="stat-head"><span>المستخدمون المعروضون</span><span>◎</span></div><div class="stat-value">${users.size}</div></div><div class="card stat-card"><div class="stat-head"><span>الصيدليات المعروضة</span><span>▤</span></div><div class="stat-value">${pharmacies.size}</div></div><div class="card stat-card"><div class="stat-head"><span>آخر الطلبات</span><span>≡</span></div><div class="stat-value">${orders.size}</div></div></div><div class="grid grid-2"><section class="card" style="padding:20px"><div class="section-head" style="margin:0 0 8px"><div><h2>آخر المستخدمين</h2><p>إدارة الحسابات والصلاحيات من Functions.</p></div></div>${users.size ? `<div class="table-wrap"><table><thead><tr><th>الاسم</th><th>البريد</th><th>الدور</th></tr></thead><tbody>${users.docs.map((item) => { const user = item.data(); return `<tr><td>${escapeHtml(user.full_name || '—')}</td><td>${escapeHtml(user.email || '—')}</td><td>${escapeHtml(user.role || 'user')}</td></tr>`; }).join('')}</tbody></table></div>` : emptyState('لا يوجد مستخدمون', 'لن نعرض بيانات غير موجودة.', '◎')}</section><section class="card" style="padding:20px"><div class="section-head" style="margin:0 0 8px"><div><h2>آخر الطلبات</h2><p>مراجعة الحالات والإيرادات.</p></div></div>${orders.size ? `<div class="table-wrap"><table><thead><tr><th>المعرف</th><th>التاريخ</th><th>الحالة</th></tr></thead><tbody>${orders.docs.map((item) => { const order = item.data(); return `<tr><td>#${item.id.slice(0, 8).toUpperCase()}</td><td>${dateText(order.created_at)}</td><td>${statusBadge(order.status)}</td></tr>`; }).join('')}</tbody></table></div>` : emptyState('لا توجد طلبات', 'ستظهر الطلبات عند إنشائها فعلياً.', '≡')}</section></div>`;
}

async function renderPharmacy(outlet) {
  if (state.profile?.role !== 'pharmacy') { outlet.innerHTML = emptyState('ليس لديك صلاحية', 'هذه المساحة لحسابات الصيدليات.', '×'); return; }
  const snapshot = await getDocs(query(collection(db, 'medicines'), where('pharmacy_id', '==', state.profile.pharmacy_id), orderBy('name'), limit(40)));
  const medicines = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  outlet.innerHTML = `<div class="section-head"><div><h2>إدارة الصيدلية</h2><p>إدارة أدوية صيدليتك فقط حسب قواعد الملكية.</p></div><button class="button" id="add-medicine">إضافة دواء</button></div><section class="card" style="padding:20px;margin-bottom:18px"><form id="medicine-image-form" class="form-grid"><div class="field"><label>الدواء</label><select name="medicineId" required>${medicines.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')}</select></div><div class="field"><label>الصورة الدائمة</label><input name="image" type="file" accept="image/*" required /><small>حتى 25MB، تُحفظ في ImageKit بشكل دائم.</small></div><button class="button" type="submit" ${medicines.length ? '' : 'disabled'}>رفع الصورة وحفظ الرابط</button></form></section><div class="card">${medicines.length ? `<div class="table-wrap"><table><thead><tr><th>الدواء</th><th>السعر</th><th>المخزون</th><th>الحالة</th><th>الصورة</th></tr></thead><tbody>${medicines.map((item) => `<tr><td><strong>${escapeHtml(item.name)}</strong><br><small>${escapeHtml(item.generic_name || '')}</small></td><td>${money(item.coin_price ?? item.price)} عملة</td><td>${money(item.stock)}</td><td>${statusBadge(item.status)}</td><td>${item.image_url ? '<span class="badge">موجودة</span>' : '<span class="badge red">غير مضافة</span>'}</td></tr>`).join('')}</tbody></table></div>` : emptyState('لا توجد أدوية بعد', 'استخدم إضافة دواء لإنشاء أول منتج في صيدليتك.', '✚')}</div>`;
  $('#add-medicine').addEventListener('click', () => toast('نموذج إضافة الدواء سيكتب مباشرة إلى medicines بعد تفعيل الصلاحيات.', 'success'));
  $('#medicine-image-form')?.addEventListener('submit', async (event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const file = data.get('image'); const button = event.currentTarget.querySelector('button[type="submit"]'); button.disabled = true; try { const uploaded = await uploadMedicineImage(file); const { updateDoc, doc } = await import('firebase/firestore'); await updateDoc(doc(db, 'medicines', data.get('medicineId')), { image_url: uploaded.url, image_file_id: uploaded.fileId, updated_at: serverTimestamp() }); toast('تم رفع الصورة وحفظ رابطها الدائم.'); await renderPharmacy(outlet); } catch (error) { toast(errorText(error), 'error'); button.disabled = false; } });
}

function navigate(route) { state.route = route; location.hash = route; render(); }

window.addEventListener('hashchange', () => { state.route = location.hash.replace('#', '') || 'home'; render(); });

if (firebaseReady) {
  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    if (user) {
      try { state.profile = await getProfile(user.uid); state.cart = await getCart(user.uid); state.favorites = await getFavorites(user.uid); } catch (error) { toast(errorText(error), 'error'); }
    } else { state.profile = null; state.cart = []; state.favorites = new Set(); }
    render();
  });
} else {
  renderAuth();
}

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
