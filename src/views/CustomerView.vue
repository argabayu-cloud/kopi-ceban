<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { menuItems, tableNumbers } from "../data/menu.js";
import { getCart, saveCart, rupiah } from "../services/cartStore.js";
import { createOrderInDb, subscribeOrderStatus } from "../services/firebaseDb.js";
import SplashScreen from "../components/SplashScreen.vue";
import PromoMarquee from "../components/PromoMarquee.vue";

const route = useRoute();
const router = useRouter();

const table = computed(() => {
  const raw = typeof route.query.table === "string" ? route.query.table : null;
  return tableNumbers.includes(raw) ? raw : null;
});

const cart = ref(getCart(table.value));
const cartOpen = ref(false);
const customerName = ref("");
const paymentMethod = ref("Cash");
const paymentProof = ref(null);
const paymentProofProcessing = ref(false);
const checkoutSubmitting = ref(false);
const paymentFileInput = ref(null);
const openCartBtn = ref(null);

const featuredItemId = ref("aren-palm-sugar");
const quickViewOpen = ref(false);
const quickViewItemId = ref(null);
const quickViewQty = ref(1);
const quickViewAngle = ref("primary");
const quickViewNote = ref("");
const quickViewPresets = ref([]);
const presetOptions = ["Less Sugar", "Less Ice", "Extra Ice", "No Sugar"];

const trackerOpen = ref(false);
const pendingOrder = ref(null);
let unsubscribeOrder = null;

const toastMessage = ref("");
const toastVisible = ref(false);
let toastTimer = null;

const scrolled = ref(false);
const scrollY = ref(0);
const heroShift = ref(0);
const visibleCards = ref(new Set());
let cardObserver = null;

const cartCount = computed(() => cart.value.reduce((sum, e) => sum + e.quantity, 0));
const cartTotal = computed(() =>
  cart.value.reduce((sum, entry) => {
    const item = menuItems.find(m => m.id === entry.id);
    return sum + (item?.price || 0) * entry.quantity;
  }, 0)
);

const cartDetailed = computed(() =>
  cart.value
    .map(entry => {
      const item = menuItems.find(m => m.id === entry.id);
      return item ? { ...entry, item } : null;
    })
    .filter(Boolean)
);

const featuredItem = computed(
  () => menuItems.find(m => m.id === featuredItemId.value) || menuItems[0]
);

const quickViewItem = computed(
  () => menuItems.find(m => m.id === quickViewItemId.value) || null
);

const quickViewPhoto = computed(() => {
  if (!quickViewItem.value) return "";
  return quickViewAngle.value === "swap"
    ? quickViewItem.value.hoverImage || quickViewItem.value.image
    : quickViewItem.value.image;
});

const canSubmitOrder = computed(() => {
  if (!table.value || !cart.value.length || checkoutSubmitting.value || paymentProofProcessing.value) {
    return false;
  }
  if (paymentMethod.value === "QRIS" && !paymentProof.value) return false;
  return true;
});

const stickyVisible = computed(
  () => scrollY.value > 340 && !cartOpen.value && !quickViewOpen.value && !trackerOpen.value
);

const trackerLevelIndex = computed(() => {
  const levels = ["Received", "Preparing", "Ready"];
  return levels.indexOf(pendingOrder.value?.status || "Received");
});

watch(table, newTable => {
  cart.value = getCart(newTable);
});

watch(paymentMethod, method => {
  if (method === "Cash") clearPaymentProof();
});

function showToast(msg) {
  toastMessage.value = msg;
  toastVisible.value = true;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastVisible.value = false;
  }, 2200);
}

function persistCart() {
  if (table.value) saveCart(cart.value, table.value);
}

function flyToCart(id, sourceEl, quantity = 1) {
  const item = menuItems.find(m => m.id === id);
  const cartButton = openCartBtn.value;
  if (!item || !cartButton || !sourceEl || !table.value) return;

  const source = sourceEl.getBoundingClientRect();
  const destination = cartButton.getBoundingClientRect();
  const startX = source.left + source.width / 2;
  const startY = source.top + source.height / 2;
  const endX = destination.left + destination.width / 2;
  const endY = destination.top + destination.height / 2;

  const chip = document.createElement("div");
  chip.className = "fly-to-cart-chip";
  chip.setAttribute("aria-hidden", "true");
  chip.innerHTML = `<img src="${item.image}" alt=""><span>+${quantity} ${item.name}</span>`;
  chip.style.left = `${Math.max(12, Math.min(window.innerWidth - 190, startX - 60))}px`;
  chip.style.top = `${startY - 22}px`;
  chip.style.setProperty("--fly-x", `${endX - startX}px`);
  chip.style.setProperty("--fly-y", `${endY - startY}px`);
  chip.style.setProperty("--fly-x-85", `${(endX - startX) * 0.82}px`);
  chip.style.setProperty("--fly-y-85", `${(endY - startY) * 0.82}px`);
  chip.addEventListener("animationend", () => chip.remove(), { once: true });

  window.setTimeout(() => {
    if (!cartButton.isConnected) return;
    cartButton.classList.remove("cart-bump");
    void cartButton.offsetWidth;
    cartButton.classList.add("cart-bump");
  }, 780);

  document.body.appendChild(chip);
}

function addToCart(id, quantity = 1, note = "", sourceEl = null) {
  if (!table.value) return;
  const item = menuItems.find(m => m.id === id);
  if (!item) return;

  featuredItemId.value = id;
  if (sourceEl) flyToCart(id, sourceEl, quantity);

  const existing = cart.value.find(entry => entry.id === id);
  if (existing) {
    existing.quantity += quantity;
    if (note.trim()) {
      existing.note = existing.note ? `${existing.note}, ${note.trim()}` : note.trim();
    }
  } else {
    cart.value.push({ id, quantity, note: note.trim() });
  }
  persistCart();
  showToast(`+${quantity} ${item.name} masuk keranjang`);
}

function updateCartQuantity(id, delta) {
  if (!table.value) return;
  const entry = cart.value.find(i => i.id === id);
  if (!entry) return;
  entry.quantity += delta;
  if (entry.quantity <= 0) {
    cart.value = cart.value.filter(i => i.id !== id);
  }
  persistCart();
}

function updateCartNote(id, value) {
  const entry = cart.value.find(i => i.id === id);
  if (!entry) return;
  entry.note = value;
  persistCart();
}

function openQuickView(id) {
  featuredItemId.value = id;
  quickViewItemId.value = id;
  quickViewQty.value = 1;
  quickViewAngle.value = "primary";
  quickViewNote.value = "";
  quickViewPresets.value = [];
  quickViewOpen.value = true;
}

function togglePreset(preset) {
  const idx = quickViewPresets.value.indexOf(preset);
  if (idx >= 0) quickViewPresets.value.splice(idx, 1);
  else quickViewPresets.value.push(preset);
  quickViewNote.value = quickViewPresets.value.join(", ");
}

function handleQuickViewAdd(event) {
  if (!table.value || !quickViewItemId.value) return;
  addToCart(quickViewItemId.value, quickViewQty.value, quickViewNote.value, event.currentTarget);
  quickViewOpen.value = false;
}

function handleStickyPrimary(event) {
  if (!table.value) {
    router.push({ path: "/", query: { table: "01" }, hash: "#menu" });
    return;
  }
  if (cartCount.value > 0) {
    cartOpen.value = true;
  } else {
    addToCart(featuredItemId.value, 1, "", event.currentTarget);
  }
}

function compressPaymentProof(file) {
  return new Promise((resolve, reject) => {
    const sourceUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(sourceUrl);
      const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
      const scale = Math.min(1, 600 / longestSide);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas tidak tersedia."));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.7));
    };
    image.onerror = () => {
      URL.revokeObjectURL(sourceUrl);
      reject(new Error("File tidak dapat dibaca sebagai gambar."));
    };
    image.src = sourceUrl;
  });
}

async function handleProofChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("Pilih file gambar untuk bukti pembayaran QRIS.");
    event.target.value = "";
    return;
  }
  paymentProofProcessing.value = true;
  try {
    paymentProof.value = await compressPaymentProof(file);
  } catch (err) {
    console.error(err);
    showToast("Bukti pembayaran tidak dapat diproses.");
  } finally {
    paymentProofProcessing.value = false;
  }
}

function clearPaymentProof() {
  paymentProof.value = null;
  paymentProofProcessing.value = false;
  if (paymentFileInput.value) paymentFileInput.value.value = "";
}

function toDisplayStatus(status) {
  return ({ Menunggu: "Received", Diproses: "Preparing", Selesai: "Ready" })[status] || status;
}

async function handleCheckout() {
  if (!table.value) {
    showToast("Scan QR code meja untuk memesan Dine-In.");
    return;
  }
  if (!customerName.value.trim()) {
    showToast("Masukkan nama pelanggan terlebih dahulu.");
    return;
  }
  if (!cart.value.length) {
    showToast("Keranjang masih kosong.");
    return;
  }
  if (paymentMethod.value === "QRIS" && !paymentProof.value) {
    showToast("Unggah bukti pembayaran QRIS sebelum memesan.");
    return;
  }

  const orderId = `CEBAN-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const items = cartDetailed.value.map(({ item, quantity, note }) => ({
    id: item.id,
    name: item.name,
    quantity,
    price: item.price,
    note
  }));

  checkoutSubmitting.value = true;
  try {
    const order = {
      id: orderId,
      customer_name: customerName.value.trim(),
      order_type: "Dine-In",
      table_number: table.value,
      items,
      total_amount: cartTotal.value,
      payment_method: paymentMethod.value,
      payment_proof: paymentMethod.value === "QRIS" ? paymentProof.value : null,
      status: "Menunggu",
      created_at: new Date().toISOString()
    };
    await createOrderInDb(order);

    pendingOrder.value = { id: order.id, status: "Received" };
    cart.value = [];
    persistCart();
    customerName.value = "";
    paymentMethod.value = "Cash";
    clearPaymentProof();
    cartOpen.value = false;
    trackerOpen.value = true;

    if (typeof unsubscribeOrder === "function") unsubscribeOrder();
    unsubscribeOrder = subscribeOrderStatus(order.id, updated => {
      if (pendingOrder.value) {
        pendingOrder.value = {
          ...pendingOrder.value,
          status: toDisplayStatus(updated.status)
        };
      }
    });
  } catch (error) {
    console.error("Gagal menyimpan pesanan ke Firebase Firestore.", error);
    showToast("Pesanan gagal disimpan. Periksa koneksi lalu coba lagi.");
  } finally {
    checkoutSubmitting.value = false;
  }
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleScroll() {
  scrollY.value = window.scrollY;
  scrolled.value = window.scrollY > 20;
  heroShift.value = window.innerWidth <= 768 ? 0 : Math.min(window.scrollY * 0.08, 38);
}

function handleKeydown(event) {
  if (event.key === "Escape") {
    if (quickViewOpen.value) quickViewOpen.value = false;
    if (cartOpen.value) cartOpen.value = false;
  }
}

onMounted(() => {
  document.body.className = "has-marquee";
  document.title = "Aplikasi Web Self-Service Order & Digital Menu — Kopi Ceban";
  handleScroll();
  window.addEventListener("scroll", handleScroll, { passive: true });
  window.addEventListener("keydown", handleKeydown);

  cardObserver = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          visibleCards.value.add(entry.target.dataset.menuId);
          visibleCards.value = new Set(visibleCards.value);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll(".menu-card").forEach(el => cardObserver.observe(el));
});

onUnmounted(() => {
  window.removeEventListener("scroll", handleScroll);
  window.removeEventListener("keydown", handleKeydown);
  if (cardObserver) cardObserver.disconnect();
  if (typeof unsubscribeOrder === "function") unsubscribeOrder();
});
</script>

<template>
  <div>
    <SplashScreen tagline="Crafted Daily · Slow Bar" />
    <PromoMarquee />

    <header class="navbar" :class="{ scrolled }" id="siteHeader">
      <a class="brand" href="#top" aria-label="Kopi Ceban home">
        <div class="brand-circle">
          <img src="/img/logo-ceban.jpg" alt="Logo Kopi Ceban">
        </div>
        <span class="brand-name">Kopi <span>Ceban</span></span>
      </a>
      <nav class="header-actions" aria-label="Main navigation">
        <div class="table-badge" :class="{ takeaway: !table }" role="status" aria-live="polite">
          <span>{{ table ? "TABLE" : "CATALOG" }}</span>
          <strong v-if="table">{{ table }}</strong>
        </div>
        <button
          v-if="table"
          ref="openCartBtn"
          class="cart-button"
          type="button"
          aria-label="Open cart"
          :aria-expanded="cartOpen"
          @click="cartOpen = !cartOpen"
        >
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 8h12l-1 11.2a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8L6 8Z"></path>
            <path d="M9 8V6a3 3 0 0 1 6 0v2"></path>
          </svg>
          <span>{{ cartCount }}</span>
        </button>
      </nav>
    </header>

    <main id="top">
      <section class="hero">
        <div class="hero-copy">
          <span class="hero-pill">Slow Bar · Small Batch · Every Day</span>
          <h1>Coffee, in its<br><em>honest hour.</em></h1>
          <p class="hero-intro">
            Thoughtfully roasted, precisely brewed, and served fresh right to your table—minimalist craft, honest price.
          </p>
          <div class="hero-actions">
            <a class="hero-cta shimmer-button" href="#menu">
              <span>Explore the menu</span>
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14m-6-6 6 6 6-6" />
              </svg>
            </a>
          </div>
          <div class="hero-highlights" aria-label="Highlights">
            <div class="hero-highlight-item">
              <strong>Rp10k–13k</strong>
              <span>Honest daily pricing</span>
            </div>
            <div class="hero-highlight-item">
              <strong>6 Curated</strong>
              <span>Signature house brews</span>
            </div>
            <div class="hero-highlight-item">
              <strong>Live Order</strong>
              <span>Direct to barista bar</span>
            </div>
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <svg class="steam" viewBox="0 0 260 220">
            <path class="steam-a" d="M112 210c-22-28 25-48 2-78-16-21-5-43 13-60"></path>
            <path class="steam-b" d="M150 210c-18-32 30-47 7-82-13-20 1-43 16-55"></path>
            <path class="steam-c" d="M78 208c-12-23 16-35 4-58"></path>
          </svg>
          <div class="hero-photo-frame">
            <img
              src="https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=900&q=85"
              alt="Fresh pour-over coffee"
              class="hero-photo"
              :style="{ transform: heroShift ? `translateY(calc(-4% + ${heroShift}px))` : undefined }"
            >
          </div>
          <div class="hero-floating-card">
            <div class="hero-floating-dot">
              <svg class="pm-icon" viewBox="0 0 24 24">
                <path d="M17 8h1.5a3.5 3.5 0 0 1 0 7H17M4 8h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Zm3-5v2m4-2v2m4-2v2"></path>
              </svg>
            </div>
            <div>
              <strong>Freshly Brewed</strong>
              <span>Served to your table</span>
            </div>
          </div>
          <svg class="roastery-crest" viewBox="0 0 160 160">
            <defs>
              <path id="crestPath" d="M80,80 m-48,0 a48,48 0 1,1 96,0 a48,48 0 1,1 -96,0"></path>
            </defs>
            <circle cx="80" cy="80" r="62"></circle>
            <text>
              <textPath href="#crestPath" startOffset="0%" textLength="300" lengthAdjust="spacingAndGlyphs">
                KOPI CEBAN • DAILY BREW •
              </textPath>
            </text>
            <path class="crest-bean" d="M80 54c-18 9-20 38-5 51 18-8 20-38 5-51Zm-5 51c9-13 12-29 5-51"></path>
          </svg>
        </div>
      </section>

      <section class="menu-section" id="menu">
        <div class="section-heading">
          <div>
            <p class="eyebrow">THE DAILY LIST</p>
            <h2>Choose your cup</h2>
          </div>
          <p class="menu-note">Six house favorites, prepared fresh.</p>
        </div>

        <aside v-if="!table" class="order-mode-banner" aria-live="polite">
          <p>
            Untuk pemesanan Dine-In, silakan scan QR code pada meja Anda. Untuk Takeaway, silakan pesan langsung di kasir.
          </p>
          <RouterLink class="shimmer-button" :to="{ path: '/', query: { table: '01' }, hash: '#menu' }">
            <span>Simulasi Scan Meja 01</span>
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </RouterLink>
        </aside>

        <div class="menu-grid" aria-live="polite">
          <article
            v-for="(item, index) in menuItems"
            :key="item.id"
            class="menu-card"
            :class="{ visible: visibleCards.has(item.id) }"
            :data-menu-id="item.id"
          >
            <div class="menu-image" @click="openQuickView(item.id)">
              <img
                class="menu-img-primary"
                :src="item.image"
                :alt="item.name"
                :loading="index < 3 ? 'eager' : 'lazy'"
              >
              <img
                class="menu-img-swap"
                :src="item.hoverImage || item.image"
                alt=""
                aria-hidden="true"
                loading="lazy"
              >
              <span class="menu-number">{{ String(index + 1).padStart(2, "0") }}</span>
              <span class="menu-price-glass">{{ rupiah(item.price) }}</span>
              <button
                class="quick-view-trigger"
                type="button"
                :aria-label="`Quick view ${item.name}`"
                @click.stop="openQuickView(item.id)"
              >
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>Quick View</span>
              </button>
            </div>
            <div class="menu-info">
              <div class="menu-name-row">
                <h3>
                  <button class="menu-name-trigger" type="button" @click="openQuickView(item.id)">
                    {{ item.name }}
                  </button>
                </h3>
              </div>
              <p class="menu-description">{{ item.description }}</p>
              <div class="menu-footer">
                <span class="menu-tag">{{ item.tag }}</span>
                <button
                  class="add-button shimmer-button"
                  type="button"
                  :disabled="!table"
                  :aria-label="`Add ${item.name}`"
                  @click="addToCart(item.id, 1, '', $event.currentTarget)"
                >
                  <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 8h12l-1 11.2a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8L6 8Z" />
                    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
                    <path d="M12 11.5v5M9.5 14h5" />
                  </svg>
                  <span>Pesan</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="footer-main">
        <section class="footer-identity">
          <h2 class="footer-brand">Kopi Ceban</h2>
          <p class="footer-description">Honest daily brew, crafted fresh to your table.</p>
          <address>Kopi Ceban · Indonesia</address>
          <p class="footer-hours"><span>Open Daily</span> · 10.00 – 22.00</p>
        </section>
        <section class="footer-table-info">
          <h2 class="footer-section-title">A little more for your visit</h2>
          <p class="footer-wifi">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2.5 8.8a15 15 0 0 1 19 0M5.8 12.2a10 10 0 0 1 12.4 0M9.2 15.6a5 5 0 0 1 5.6 0"></path>
              <circle cx="12" cy="19" r="1"></circle>
            </svg>
            <span>Wi-Fi: <strong>KopiCeban_Guest</strong><br>Pass: <strong>ceban10k</strong></span>
          </p>
          <p class="footer-help">Butuh bantuan atau pesanan khusus? Silakan hubungi barista di kasir.</p>
        </section>
      </div>
      <div class="footer-bottom">
        <div class="footer-copyright">
          <p>© 2026 Kopi Ceban</p>
        </div>
        <button class="back-to-top" type="button" @click="scrollToTop">
          Back to Top
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 19V5m-6 6 6-6 6 6"></path>
          </svg>
        </button>
      </div>
    </footer>

    <!-- Sticky Add to Cart Dock -->
    <aside class="sticky-cart-bar" :class="{ visible: stickyVisible }" :aria-hidden="!stickyVisible">
      <div class="sticky-cart-inner">
        <div class="sticky-cart-item">
          <img class="sticky-cart-thumb" :src="featuredItem.image" :alt="featuredItem.name">
          <div class="sticky-cart-meta">
            <span class="sticky-cart-eyebrow">
              <template v-if="!table">CATALOG MODE</template>
              <template v-else-if="cartCount > 0">{{ cartCount }} CUP DI KERANJANG · TABLE {{ table }}</template>
              <template v-else>TABLE {{ table }} · QUICK ORDER</template>
            </span>
            <strong class="sticky-cart-title">
              {{ !table ? `${featuredItem.name} · ${rupiah(featuredItem.price)}` : featuredItem.name }}
            </strong>
          </div>
        </div>
        <div class="sticky-cart-actions">
          <button
            v-if="table && cartCount > 0"
            class="sticky-quick-add"
            type="button"
            aria-label="Tambah cepat ke keranjang"
            @click="addToCart(featuredItemId, 1, '', $event.currentTarget)"
          >
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>+1</span>
          </button>
          <button class="sticky-primary-cta shimmer-button" type="button" @click="handleStickyPrimary">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 8h12l-1 11.2a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8L6 8Z"></path>
              <path d="M9 8V6a3 3 0 0 1 6 0v2"></path>
            </svg>
            <span>
              <template v-if="!table">Simulasi Meja 01</template>
              <template v-else-if="cartCount > 0">Keranjang · {{ rupiah(cartTotal) }}</template>
              <template v-else>Tambah · {{ rupiah(featuredItem.price) }}</template>
            </span>
          </button>
        </div>
      </div>
    </aside>

    <!-- Quick View Modal -->
    <div class="modal quick-view-modal" :class="{ open: quickViewOpen }" :aria-hidden="!quickViewOpen">
      <div class="modal-backdrop" @click="quickViewOpen = false"></div>
      <section v-if="quickViewItem" class="quick-view-panel" role="dialog" aria-modal="true">
        <button class="icon-button quick-view-close" type="button" aria-label="Tutup Quick View" @click="quickViewOpen = false">
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
        <div class="quick-view-media">
          <img :src="quickViewPhoto" :alt="quickViewItem.name">
          <span class="menu-price-glass quick-view-price">{{ rupiah(quickViewItem.price) }}</span>
          <div class="quick-view-angle-switch" role="group" aria-label="Ganti sudut foto">
            <button type="button" class="angle-btn" :class="{ active: quickViewAngle === 'primary' }" @click="quickViewAngle = 'primary'">Foto 1</button>
            <button type="button" class="angle-btn" :class="{ active: quickViewAngle === 'swap' }" @click="quickViewAngle = 'swap'">Foto 2</button>
          </div>
        </div>
        <div class="quick-view-body">
          <p class="eyebrow">{{ quickViewItem.tag }}</p>
          <h2>{{ quickViewItem.name }}</h2>
          <p class="quick-view-subtitle">{{ quickViewItem.indonesian }}</p>
          <p class="quick-view-description">{{ quickViewItem.description }}</p>
          <div class="quick-view-specs">
            <div class="qv-spec">
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 8h1.5a3.5 3.5 0 0 1 0 7H17M4 8h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8z" /></svg>
              <span>{{ quickViewItem.serving }}</span>
            </div>
            <div class="qv-spec">
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" /></svg>
              <span>{{ quickViewItem.notes }}</span>
            </div>
          </div>

          <div class="quick-view-presets">
            <span>Catatan cepat</span>
            <div class="preset-chips">
              <button
                v-for="preset in presetOptions"
                :key="preset"
                type="button"
                class="preset-chip"
                :class="{ active: quickViewPresets.includes(preset) }"
                @click="togglePreset(preset)"
              >
                {{ preset }}
              </button>
            </div>
            <input v-model="quickViewNote" type="text" placeholder="Atau tulis catatan khusus untuk barista...">
          </div>

          <div class="quick-view-footer">
            <div class="quantity qv-quantity">
              <button type="button" aria-label="Kurangi jumlah" @click="quickViewQty = Math.max(1, quickViewQty - 1)">
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
              </button>
              <span>{{ quickViewQty }}</span>
              <button type="button" aria-label="Tambah jumlah" @click="quickViewQty = Math.min(20, quickViewQty + 1)">
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
            </div>
            <button class="primary-button shimmer-button" type="button" :disabled="!table" @click="handleQuickViewAdd">
              <span class="btn-label">
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 8h12l-1 11.2a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8L6 8Z"></path>
                  <path d="M9 8V6a3 3 0 0 1 6 0v2"></path>
                </svg>
                <b>{{ table ? `Tambah · ${rupiah(quickViewItem.price * quickViewQty)}` : "Scan QR Meja untuk Pesan" }}</b>
              </span>
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
            </button>
          </div>
        </div>
      </section>
    </div>

    <!-- Cart Drawer -->
    <aside class="cart-drawer" :class="{ open: cartOpen }" :aria-hidden="!cartOpen">
      <div class="drawer-backdrop" @click="cartOpen = false"></div>
      <div class="drawer-panel" role="dialog" aria-modal="true" aria-labelledby="cartTitle">
        <div class="drawer-header">
          <div>
            <p class="eyebrow">YOUR ORDER</p>
            <h2 id="cartTitle">The cart</h2>
          </div>
          <button class="icon-button" type="button" aria-label="Close cart" @click="cartOpen = false">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        <div class="cart-items">
          <div v-for="entry in cartDetailed" :key="entry.id" class="cart-item">
            <img :src="entry.item.image" alt="">
            <div>
              <div class="cart-item-name">{{ entry.item.name }}</div>
              <div class="cart-item-price">{{ rupiah(entry.item.price) }}</div>
            </div>
            <div class="quantity">
              <button type="button" :disabled="!table" @click="updateCartQuantity(entry.id, -1)">
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
              </button>
              <span>{{ entry.quantity }}</span>
              <button type="button" :disabled="!table" @click="updateCartQuantity(entry.id, 1)">
                <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
            </div>
            <div class="item-note">
              <input
                type="text"
                :value="entry.note"
                placeholder="Note: less sugar / extra ice"
                :disabled="!table"
                @input="updateCartNote(entry.id, $event.target.value)"
              >
            </div>
          </div>
        </div>

        <div class="cart-empty" :class="{ show: cartDetailed.length === 0 }">
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 8h12l-1 11.2a2 2 0 0 1-2 1.8H9a2 2 0 0 1-2-1.8L6 8Z"></path>
            <path d="M9 8V6a3 3 0 0 1 6 0v2"></path>
          </svg>
          <p>Your cup is waiting.</p>
        </div>

        <form class="checkout-form" @submit.prevent="handleCheckout">
          <label>
            Customer name
            <input v-model="customerName" type="text" autocomplete="name" placeholder="Your name" required>
          </label>
          <div class="checkout-order-type">
            <span>Order type</span>
            <strong>{{ table ? `Dine-In · Table ${table}` : "Catalog only" }}</strong>
            <small v-if="!table">Scan QR code pada meja untuk memesan Dine-In.</small>
          </div>
          <fieldset>
            <legend>Payment method</legend>
            <div class="payment-options">
              <label>
                <input v-model="paymentMethod" type="radio" name="payment" value="Cash">
                <span><b>Cash</b><small>Pay at counter</small></span>
              </label>
              <label>
                <input v-model="paymentMethod" type="radio" name="payment" value="QRIS">
                <span><b>QRIS</b><small>Scan & pay</small></span>
              </label>
            </div>
          </fieldset>

          <section v-if="paymentMethod === 'QRIS'" class="customer-qris-panel" aria-label="QRIS payment">
            <div class="customer-qris-heading">
              <span>Scan untuk membayar</span>
              <strong>{{ rupiah(cartTotal) }}</strong>
            </div>
            <div class="customer-qris-code">
              <img src="/img/qris-ceban.png" alt="QRIS Kopi Ceban">
              <a href="/img/qris-ceban.png" download="QRIS-Kopi-Ceban.png">Download QRIS</a>
            </div>
            <p class="proof-section-label">Upload bukti pembayaran</p>
            <input
              ref="paymentFileInput"
              class="proof-file-input"
              id="paymentProofInput"
              type="file"
              accept="image/*"
              :disabled="paymentProofProcessing || checkoutSubmitting"
              @change="handleProofChange"
            >
            <label v-if="!paymentProof && !paymentProofProcessing" class="proof-upload-area" for="paymentProofInput">
              <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 16V4m-5 5 5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
              </svg>
              <strong>Upload bukti pembayaran</strong>
              <small>Format gambar apa pun · maksimal 600 px</small>
            </label>
            <div v-if="paymentProof" class="payment-proof-preview">
              <img :src="paymentProof" alt="Preview bukti pembayaran QRIS">
              <div class="payment-proof-actions">
                <button type="button" :disabled="checkoutSubmitting" @click="paymentFileInput?.click()">Ganti bukti</button>
                <button type="button" :disabled="checkoutSubmitting" @click="clearPaymentProof">Hapus</button>
              </div>
            </div>
          </section>

          <p v-if="paymentMethod === 'QRIS' && !canSubmitOrder" class="qris-proof-hint">
            {{
              checkoutSubmitting
                ? "Pesanan sedang disimpan..."
                : paymentProofProcessing
                ? "Bukti pembayaran sedang disiapkan..."
                : "Unggah bukti pembayaran QRIS untuk memunculkan tombol pesan"
            }}
          </p>

          <div class="cart-total">
            <span>Total</span>
            <strong>{{ rupiah(cartTotal) }}</strong>
          </div>

          <button
            v-if="paymentMethod !== 'QRIS' || paymentProof || checkoutSubmitting"
            class="primary-button shimmer-button"
            type="submit"
            :disabled="!canSubmitOrder"
          >
            <span>{{ checkoutSubmitting ? "Placing order..." : "Place order" }}</span>
            <svg v-if="!checkoutSubmitting" class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </form>
      </div>
    </aside>

    <!-- Live Order Tracker -->
    <section class="tracker-toast" :class="{ open: trackerOpen }" aria-live="polite" :aria-hidden="!trackerOpen">
      <button class="icon-button tracker-close" type="button" aria-label="Close tracker" @click="trackerOpen = false">
        <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
      <p class="eyebrow">PAYMENT CONFIRMED</p>
      <h3>Pembayaran dikonfirmasi, harap menunggu pesanan</h3>
      <div class="tracker-card">
        <div class="tracker-meta">
          <span>ORDER {{ pendingOrder?.id || "#000" }}</span>
          <strong>{{ pendingOrder?.status || "Received" }}</strong>
        </div>
        <div class="tracker-steps">
          <div class="step" :class="{ active: trackerLevelIndex >= 0 }"><span>1</span><small>Received</small></div>
          <div class="track-line" :class="{ done: trackerLevelIndex >= 1 }"><i></i></div>
          <div class="step" :class="{ active: trackerLevelIndex >= 1 }"><span>2</span><small>Preparing</small></div>
          <div class="track-line" :class="{ done: trackerLevelIndex >= 2 }"><i></i></div>
          <div class="step" :class="{ active: trackerLevelIndex >= 2 }"><span>3</span><small>Ready</small></div>
        </div>
      </div>
    </section>

    <div class="toast" :class="{ show: toastVisible }" role="status" aria-live="polite">{{ toastMessage }}</div>
  </div>
</template>
