<template>
  <div class="promo-marquee" role="region" aria-label="Promo Kopi Ceban">
    <div class="promo-marquee-track">
      <div v-for="copy in 2" :key="copy" class="promo-marquee-group" :aria-hidden="copy === 2">
        <span class="promo-item">
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
          </svg>
          DAILY BREW PROMO · SEMUA MENU RP 10.000 – RP 13.000
        </span>
        <span class="promo-item">
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <path d="M14 14h3v3h-3zM20 14v3h-3M14 20h6v-3" />
          </svg>
          SCAN QR MEJA · PESAN LANGSUNG TANPA ANTRE
        </span>
        <span class="promo-item">
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M17 8h1.5a3.5 3.5 0 0 1 0 7H17M4 8h13v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8zM7 3v2M11 3v2M15 3v2" />
          </svg>
          FRESHLY BREWED ESPRESSO · BAYAR CASH ATAU QRIS INSTAN
        </span>
        <span class="promo-item">
          <svg class="pm-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          OPEN DAILY 10.00 – 22.00 · FREE WI-FI DI SEMUA MEJA
        </span>
      </div>
    </div>
  </div>
</template>
