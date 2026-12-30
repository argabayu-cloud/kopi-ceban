<script setup>
import { ref, computed, onMounted, onUnmounted } from "vue";
import { menuItems } from "../data/menu.js";
import { rupiah } from "../services/cartStore.js";
import {
  createOrderInDb,
  subscribeAllOrders,
  updateOrderStatusInDb,
  deleteTodayOrdersInDb
} from "../services/firebaseDb.js";
import SplashScreen from "../components/SplashScreen.vue";

const ADMIN_SESSION_KEY = "kopi_ceban_admin_active";

const locked = ref(sessionStorage.getItem(ADMIN_SESSION_KEY) !== "true");
const pinInput = ref("");
const pinError = ref("");
const activeTab = ref("orders");
const orders = ref([]);
let unsubscribeOrders = null;

const takeawayOpen = ref(false);
const walkinCustomer = ref("");
const walkinItem = ref(menuItems[0].id);
const walkinQuantity = ref(1);
const walkinPayment = ref("Cash");
const walkinQrisVerified = ref(false);

const proofModalOpen = ref(false);
const proofModalSrc = ref("");

const toastMessage = ref("");
const toastVisible = ref(false);
let toastTimer = null;

function showToast(msg) {
  toastMessage.value = msg;
  toastVisible.value = true;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastVisible.value = false;
  }, 2200);
}

function fromDatabaseOrder(order) {
  return {
    id: order.id,
    customer: order.customer_name,
    orderType: order.order_type,
    table: order.table_number,
    items: Array.isArray(order.items) ? order.items : [],
    total: Number(order.total_amount) || 0,
    payment: order.payment_method,
    paymentProof: order.payment_proof,
    status: ({ Menunggu: "Received", Diproses: "Preparing", Selesai: "Ready" })[order.status] || order.status,
    createdAt: order.created_at
  };
}

function toDatabaseStatus(status) {
  return ({ Preparing: "Diproses", Ready: "Selesai" })[status] || status;
}

function isTodayOrder(order, now = new Date()) {
  const createdAt = new Date(order.createdAt);
  return Number.isFinite(createdAt.getTime()) && createdAt.toDateString() === now.toDateString();
}

const todayOrders = computed(() => orders.value.filter(o => isTodayOrder(o)));
const activeOrdersCount = computed(
  () => todayOrders.value.filter(o => ["Received", "Preparing"].includes(o.status)).length
);
const completedOrders = computed(() => todayOrders.value.filter(o => o.status === "Ready"));
const settledOrders = computed(() =>
  todayOrders.value.filter(o => o.payment === "QRIS" || o.status === "Ready")
);
const todayRevenue = computed(() => settledOrders.value.reduce((s, o) => s + (o.total || 0), 0));
const todayCashTotal = computed(() =>
  settledOrders.value.filter(o => o.payment === "Cash").reduce((s, o) => s + (o.total || 0), 0)
);
const todayQrisTotal = computed(() =>
  settledOrders.value.filter(o => o.payment === "QRIS").reduce((s, o) => s + (o.total || 0), 0)
);
const pendingBadgeCount = computed(() => orders.value.filter(o => o.status !== "Ready").length);

const topSellers = computed(() => {
  const sales = new Map(menuItems.map(item => [item.id, { item, quantity: 0, subtotal: 0 }]));
  settledOrders.value.forEach(order => {
    (order.items || []).forEach(line => {
      const sale = sales.get(line.id);
      const qty = Number(line.quantity);
      if (!sale || !Number.isFinite(qty) || qty <= 0) return;
      const price = Number(line.price);
      sale.quantity += qty;
      sale.subtotal += (Number.isFinite(price) ? price : sale.item.price) * qty;
    });
  });
  return [...sales.values()]
    .filter(s => s.quantity > 0)
    .sort((a, b) => b.quantity - a.quantity || b.subtotal - a.subtotal);
});

function startRealtime() {
  if (unsubscribeOrders) return;
  unsubscribeOrders = subscribeAllOrders(
    data => {
      orders.value = data.map(fromDatabaseOrder);
    },
    err => {
      console.error("Realtime Firestore error:", err);
      showToast("Koneksi realtime pesanan terputus.");
    }
  );
}

function stopRealtime() {
  if (typeof unsubscribeOrders === "function") unsubscribeOrders();
  unsubscribeOrders = null;
}

function handlePinSubmit() {
  if (pinInput.value === "23312065") {
    pinError.value = "";
    locked.value = false;
    sessionStorage.setItem(ADMIN_SESSION_KEY, "true");
    document.body.classList.remove("admin-locked");
    startRealtime();
  } else {
    pinError.value = "PIN tidak sesuai.";
  }
}

function lockScreen() {
  locked.value = true;
  pinInput.value = "";
  pinError.value = "";
  sessionStorage.removeItem(ADMIN_SESSION_KEY);
  document.body.classList.add("admin-locked");
  stopRealtime();
}

async function handleStatusUpdate(orderId, status) {
  try {
    await updateOrderStatusInDb(orderId, toDatabaseStatus(status));
  } catch (err) {
    console.error(err);
    showToast("Status pesanan gagal diperbarui.");
  }
}

function openTakeawayModal() {
  walkinCustomer.value = "";
  walkinItem.value = menuItems[0].id;
  walkinQuantity.value = 1;
  walkinPayment.value = "Cash";
  walkinQrisVerified.value = false;
  takeawayOpen.value = true;
}

async function submitTakeawayOrder() {
  const item = menuItems.find(m => m.id === walkinItem.value);
  const qty = Number(walkinQuantity.value);
  if (!walkinCustomer.value.trim() || !item || !Number.isInteger(qty) || qty < 1) {
    showToast("Periksa nama, menu, dan jumlah.");
    return;
  }
  if (walkinPayment.value === "QRIS" && !walkinQrisVerified.value) {
    showToast("Konfirmasi pembayaran QRIS yang sudah diverifikasi kasir.");
    return;
  }
  try {
    await createOrderInDb({
      id: `CEBAN-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      customer_name: walkinCustomer.value.trim(),
      order_type: "Takeaway",
      table_number: null,
      payment_method: walkinPayment.value,
      payment_proof: null,
      items: [{ id: item.id, name: item.name, quantity: qty, price: item.price, note: "" }],
      total_amount: item.price * qty,
      status: "Menunggu",
      created_at: new Date().toISOString()
    });
    takeawayOpen.value = false;
    showToast("Pesanan takeaway ditambahkan.");
  } catch (err) {
    console.error(err);
    showToast("Pesanan takeaway gagal disimpan.");
  }
}

function openProof(src) {
  proofModalSrc.value = src;
  proofModalOpen.value = true;
}

async function resetTodayOrders() {
  if (!window.confirm("Hapus semua pesanan hari ini? Tindakan ini tidak dapat dibatalkan.")) return;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  try {
    await deleteTodayOrdersInDb(start.toISOString(), end.toISOString());
    showToast("Data pesanan hari ini berhasil direset.");
  } catch (err) {
    console.error(err);
    showToast("Data pesanan gagal dihapus.");
  }
}

onMounted(() => {
  document.title = "Admin / Kasir — Kopi Ceban";
  document.body.className = locked.value ? "admin-page admin-locked" : "admin-page";
  if (!locked.value) startRealtime();
});

onUnmounted(() => {
  stopRealtime();
});
</script>

<template>
  <div>
    <SplashScreen tagline="Staff Access · Barista POS" />

    <section v-if="locked" class="admin-login-screen" aria-labelledby="adminLoginTitle">
      <form class="admin-login-card" @submit.prevent="handlePinSubmit">
        <div class="admin-login-brand">
          <div class="brand-circle">
            <img src="/img/logo-ceban.jpg" alt="Logo Kopi Ceban">
          </div>
          <span class="brand-name">Kopi <span>Ceban</span></span>
        </div>
        <p class="eyebrow">STAFF ACCESS</p>
        <h1 id="adminLoginTitle">Kasir login</h1>
        <p class="admin-login-subtitle">Masukkan PIN kasir untuk memantau pesanan masuk secara real-time.</p>
        <label for="adminPin">PIN Kasir</label>
        <input
          id="adminPin"
          v-model="pinInput"
          type="password"
          inputmode="numeric"
          maxlength="8"
          autocomplete="current-password"
          placeholder="••••••••"
          required
        >
        <p class="form-error" aria-live="polite">{{ pinError }}</p>
        <button class="primary-button shimmer-button" type="submit">
          <span>Buka Dashboard</span>
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
        </button>
      </form>
    </section>

    <main v-else>
      <section class="dashboard" id="adminDashboard" aria-labelledby="dashboardTitle">
        <div class="dashboard-header">
          <div class="dashboard-title-group">
            <div class="brand-circle">
              <img src="/img/logo-ceban.jpg" alt="Logo Kopi Ceban">
            </div>
            <div>
              <p class="eyebrow">KOPI CEBAN · LIVE FLOOR</p>
              <h2 id="dashboardTitle">Admin / Kasir</h2>
            </div>
          </div>
          <div class="dashboard-actions">
            <RouterLink class="secondary-button qr-page-link" to="/qr">
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                <path d="M14 14h3v3h-3zM20 14v3h-3M14 20h6v-3" />
              </svg>
              QR Code Meja
            </RouterLink>
            <button class="secondary-button admin-lock-button" type="button" @click="lockScreen">
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
              Kunci Layar
            </button>
          </div>
        </div>

        <div class="dashboard-kpis" aria-live="polite">
          <article class="kpi-card"><span>Pesanan Aktif</span><strong>{{ activeOrdersCount }}</strong></article>
          <article class="kpi-card"><span>Pesanan Selesai</span><strong>{{ completedOrders.length }}</strong></article>
          <article class="kpi-card"><span>Total Pendapatan</span><strong>{{ rupiah(todayRevenue) }}</strong></article>
        </div>

        <div class="dashboard-tabs" role="tablist">
          <button class="tab" :class="{ active: activeTab === 'orders' }" type="button" @click="activeTab = 'orders'">
            Pesanan masuk <span>{{ pendingBadgeCount }}</span>
          </button>
          <button class="tab" :class="{ active: activeTab === 'recap' }" type="button" @click="activeTab = 'recap'">
            Rekap Hari Ini
          </button>
        </div>

        <div class="dashboard-content">
          <div class="tab-pane" :class="{ active: activeTab === 'orders' }">
            <div class="orders-toolbar">
              <span>Pesanan aktif dan pesanan baru</span>
              <button class="new-takeaway-order-button shimmer-button" type="button" @click="openTakeawayModal">
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                Pesanan Takeaway
              </button>
            </div>
            <div class="orders-list">
              <template v-if="orders.length">
                <article v-for="order in orders" :key="order.id" class="order-card">
                  <div class="order-card-head">
                    <strong>{{ order.id }}</strong>
                    <span>{{ String(order.status).toUpperCase() }}</span>
                  </div>
                  <div class="order-meta">
                    <span>{{ order.customer }}</span>
                    <span>{{ order.orderType === "Dine-In" ? `Table ${order.table}` : "TAKEAWAY" }}</span>
                    <span>
                      {{
                        order.payment === "QRIS"
                          ? order.paymentProof
                            ? "QRIS · verifikasi bukti"
                            : "Lunas via QRIS (Kasir)"
                          : "Bayar Cash"
                      }}
                    </span>
                  </div>
                  <div class="order-items">
                    <div v-for="(item, i) in order.items" :key="i" class="order-item">
                      <div>
                        {{ item.quantity }}× {{ item.name }}
                        <small v-if="item.note">Note: {{ item.note }}</small>
                      </div>
                      <span>{{ rupiah(item.price * item.quantity) }}</span>
                    </div>
                  </div>
                  <div class="order-total">
                    <span>Total</span>
                    <strong>{{ rupiah(order.total) }}</strong>
                  </div>
                  <div v-if="order.payment === 'QRIS' && order.paymentProof" class="order-proof-actions">
                    <button type="button" @click="openProof(order.paymentProof)">Lihat Bukti QRIS</button>
                  </div>
                  <div class="order-actions">
                    <button type="button" :disabled="order.status !== 'Received'" @click="handleStatusUpdate(order.id, 'Preparing')">
                      Terima &amp; Proses Pesanan
                    </button>
                    <button type="button" :disabled="order.status === 'Ready'" @click="handleStatusUpdate(order.id, 'Ready')">
                      Konfirmasi Pesanan Selesai
                    </button>
                  </div>
                </article>
              </template>
              <div v-else class="cart-empty show">
                <p>No incoming orders.</p>
              </div>
            </div>
          </div>

          <div class="tab-pane" :class="{ active: activeTab === 'recap' }">
            <div class="recap-header">
              <div>
                <p class="eyebrow">DAILY SUMMARY</p>
                <h3>Rekap Hari Ini</h3>
              </div>
              <button class="reset-today-button" type="button" @click="resetTodayOrders">Reset Data Hari Ini</button>
            </div>
            <div class="payment-summary-grid">
              <article class="summary-card"><span>Pembayaran Cash</span><strong>{{ rupiah(todayCashTotal) }}</strong></article>
              <article class="summary-card"><span>Pembayaran QRIS</span><strong>{{ rupiah(todayQrisTotal) }}</strong></article>
            </div>
            <section class="recap-section">
              <h4>Penjualan per Menu</h4>
              <div class="menu-sales-list">
                <template v-if="topSellers.length">
                  <div v-for="sale in topSellers" :key="sale.item.id" class="menu-sale-row">
                    <span class="menu-sale-name">{{ sale.item.name }}</span>
                    <span class="menu-sale-quantity">{{ sale.quantity }} cup{{ sale.quantity === 1 ? "" : "s" }}</span>
                    <span class="menu-sale-subtotal">{{ rupiah(sale.subtotal) }}</span>
                  </div>
                </template>
                <div v-else class="recap-empty">Belum ada menu terjual dari pesanan lunas hari ini.</div>
              </div>
            </section>
            <section class="recap-section">
              <h4>Riwayat Pesanan Selesai</h4>
              <div class="completed-orders-list">
                <template v-if="completedOrders.length">
                  <div class="completed-order-head">
                    <span>ID Pesanan</span><span>Nama</span><span>Tipe / Meja</span><span>Metode Bayar</span><span>Total</span>
                  </div>
                  <div v-for="order in completedOrders" :key="order.id" class="completed-order-row">
                    <span class="completed-order-id" data-label="ID Pesanan">{{ order.id }}</span>
                    <span class="completed-order-name" data-label="Nama">{{ order.customer }}</span>
                    <span data-label="Tipe / Meja">{{ order.orderType === "Dine-In" ? `Table ${order.table}` : "TAKEAWAY" }}</span>
                    <span data-label="Metode Bayar">
                      {{ order.payment === "QRIS" ? (order.paymentProof ? "QRIS · verifikasi bukti" : "Lunas via QRIS (Kasir)") : order.payment }}
                    </span>
                    <span class="completed-order-total" data-label="Total">{{ rupiah(order.total) }}</span>
                  </div>
                </template>
                <div v-else class="recap-empty">Belum ada pesanan selesai hari ini.</div>
              </div>
            </section>
          </div>
        </div>
      </section>
    </main>

    <!-- Takeaway Modal -->
    <div class="modal" :class="{ open: takeawayOpen }" :aria-hidden="!takeawayOpen">
      <div class="modal-backdrop" @click="takeawayOpen = false"></div>
      <section class="takeaway-panel" role="dialog" aria-modal="true">
        <div class="drawer-header">
          <div>
            <p class="eyebrow">WALK-IN ORDER</p>
            <h2>Pesanan Takeaway</h2>
          </div>
          <button class="icon-button" type="button" aria-label="Close takeaway form" @click="takeawayOpen = false">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <form class="takeaway-form" @submit.prevent="submitTakeawayOrder">
          <label>
            Nama Pelanggan
            <input v-model="walkinCustomer" type="text" autocomplete="name" required>
          </label>
          <label>
            Pilih Menu
            <select v-model="walkinItem" required>
              <option v-for="item in menuItems" :key="item.id" :value="item.id">
                {{ item.name }} · {{ rupiah(item.price) }}
              </option>
            </select>
          </label>
          <label>
            Jumlah
            <input v-model.number="walkinQuantity" type="number" min="1" step="1" required>
          </label>
          <fieldset>
            <legend>Metode Pembayaran</legend>
            <div class="payment-options">
              <label>
                <input v-model="walkinPayment" type="radio" name="walkinPayment" value="Cash">
                <span><b>Cash</b><small>Pay at counter</small></span>
              </label>
              <label>
                <input v-model="walkinPayment" type="radio" name="walkinPayment" value="QRIS">
                <span><b>QRIS</b><small>Scan & pay</small></span>
              </label>
            </div>
          </fieldset>
          <div v-if="walkinPayment === 'QRIS'" class="takeaway-qris-confirmation">
            <label>
              <input v-model="walkinQrisVerified" type="checkbox">
              <span>Pembayaran QRIS sudah diterima &amp; diverifikasi kasir</span>
            </label>
          </div>
          <button class="primary-button shimmer-button" type="submit">
            <span>Tambahkan Pesanan</span>
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </button>
        </form>
      </section>
    </div>

    <!-- Payment Proof Modal -->
    <div class="modal" :class="{ open: proofModalOpen }" :aria-hidden="!proofModalOpen">
      <div class="modal-backdrop" @click="proofModalOpen = false"></div>
      <section class="payment-proof-panel" role="dialog" aria-modal="true">
        <div class="drawer-header">
          <div>
            <p class="eyebrow">QRIS PAYMENT PROOF</p>
            <h2>Bukti Pembayaran</h2>
          </div>
          <button class="icon-button" type="button" aria-label="Tutup bukti pembayaran" @click="proofModalOpen = false">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <img v-if="proofModalSrc" :src="proofModalSrc" alt="Bukti pembayaran QRIS pelanggan">
      </section>
    </div>

    <div class="toast" :class="{ show: toastVisible }" role="status" aria-live="polite">{{ toastMessage }}</div>
  </div>
</template>
