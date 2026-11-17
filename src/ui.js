import './styles.css';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#039;', '"': '&quot;' }[char]));
}

export function money(value = 0) {
  return new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 0 }).format(Number(value) || 0);
}

export function dateText(value) {
  const date = value?.toDate ? value.toDate() : (value ? new Date(value) : null);
  return date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(date) : '—';
}

export function toast(message, type = 'success') {
  const region = $('#toast-region');
  if (!region) return;
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = message;
  region.appendChild(node);
  window.setTimeout(() => node.remove(), 4200);
}

export function emptyState(title, description, icon = '⌁') {
  return `<div class="empty"><div class="empty-icon">${icon}</div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></div>`;
}

export function setupNotice() {
  return `<div class="setup-card"><strong>الربط بانتظار إعداد Firebase</strong><br>هذه الواجهة لا تعرض بيانات تجريبية. انسخ <code>src/firebase-config.js.example</code> إلى <code>src/firebase-config.js</code> وضع إعداد مشروعك الحقيقي، ثم فعّل Authentication وFirestore وStorage من Firebase Console.</div>`;
}

export function statusBadge(status) {
  const labels = { pending: 'قيد المراجعة', confirmed: 'مؤكد', preparing: 'قيد التجهيز', out_for_delivery: 'خرج للتوصيل', delivered: 'تم التسليم', cancelled: 'ملغى', approved: 'مقبول', rejected: 'مرفوض', active: 'نشط', inactive: 'غير نشط' };
  const danger = ['cancelled', 'rejected', 'inactive'].includes(status);
  const gold = ['pending', 'preparing'].includes(status);
  return `<span class="badge ${danger ? 'red' : gold ? 'gold' : ''}">${escapeHtml(labels[status] || status || 'غير محدد')}</span>`;
}
