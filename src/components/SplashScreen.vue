<script setup>
import { ref, onMounted } from "vue";

const props = defineProps({
  tagline: {
    type: String,
    default: "Crafted Daily · Slow Bar"
  }
});

const hidden = ref(false);
const removed = ref(false);

onMounted(() => {
  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = prefersReduced ? 350 : 1350;
  document.body.classList.add("splash-active");

  window.setTimeout(() => {
    hidden.value = true;
    document.body.classList.remove("splash-active");
    window.setTimeout(() => {
      removed.value = true;
    }, 620);
  }, duration);
});
</script>

<template>
  <div
    v-if="!removed"
    class="app-splash"
    :class="{ 'is-hidden': hidden }"
    role="status"
    aria-label="Memuat Kopi Ceban"
  >
    <div class="splash-inner">
      <div class="splash-emblem" aria-hidden="true">
        <svg class="splash-steam" viewBox="0 0 72 44">
          <path d="M22 40c-6-10 7-16 1-28"></path>
          <path d="M36 40c-5-11 8-17 2-32"></path>
          <path d="M50 40c-6-10 7-16 1-28"></path>
        </svg>
        <div class="splash-logo-ring">
          <img src="/img/logo-ceban.jpg" alt="">
        </div>
      </div>
      <p class="splash-brand">Kopi <span>Ceban</span></p>
      <p class="splash-tagline">{{ props.tagline }}</p>
      <div class="splash-progress"><i></i></div>
    </div>
  </div>
</template>
