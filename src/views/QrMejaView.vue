<script setup>
import { computed, onMounted } from "vue";
import { tableNumbers } from "../data/menu.js";
import SplashScreen from "../components/SplashScreen.vue";

const tableCards = computed(() =>
  tableNumbers.map(table => {
    const link = `${window.location.origin}/?table=${table}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data=${encodeURIComponent(link)}`;
    return { table, link, qrUrl };
  })
);

function printAll() {
  window.print();
}

onMounted(() => {
  document.title = "QR Code Meja — Kopi Ceban";
  document.body.className = "qr-page";
});
</script>

<template>
  <div>
    <SplashScreen tagline="Table Service · QR Generator" />

    <main class="qr-page-main">
      <header class="qr-page-header">
        <div>
          <p class="eyebrow">KOPI CEBAN · TABLE SERVICE</p>
          <h1>QR Code Meja</h1>
          <p>Scan kode QR meja untuk membuka menu digital dan memesan Dine-In secara langsung.</p>
        </div>
        <div class="qr-header-actions">
          <button class="qr-print-button shimmer-button" type="button" @click="printAll">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="7" rx="1" />
            </svg>
            Cetak Semua QR
          </button>
          <RouterLink class="secondary-button qr-page-back" to="/admin">
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 12H5m6 6-6-6 6-6" />
            </svg>
            Kembali ke Dashboard
          </RouterLink>
        </div>
      </header>

      <section class="table-qr-grid" aria-label="QR Code untuk meja">
        <article v-for="card in tableCards" :key="card.table" class="table-qr-card">
          <div class="table-qr-card-heading">
            <p class="eyebrow">TABLE SERVICE</p>
            <h2>Table {{ card.table }}</h2>
          </div>
          <div class="table-qr-image">
            <img :src="card.qrUrl" :alt="`QR Code untuk Table ${card.table}`" loading="lazy">
          </div>
          <div class="table-qr-url">
            <span>URL meja</span>
            <a :href="card.link" target="_blank" rel="noopener">{{ card.link }}</a>
          </div>
          <a class="table-qr-open shimmer-button" :href="card.link" target="_blank" rel="noopener">
            <span>Buka Link Meja</span>
            <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </a>
        </article>
      </section>
    </main>
  </div>
</template>
