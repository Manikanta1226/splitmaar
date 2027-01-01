<script setup lang="ts">
// The dark panel with the main number of a screen. The two half discs are the logo: one bill, split.
</script>

<template>
  <section class="hero">
    <svg class="halves" viewBox="0 0 120 120" aria-hidden="true">
      <path d="M56 8a52 52 0 0 0 0 104z" />
      <path d="M64 16a52 52 0 0 1 0 104z" />
    </svg>
    <div class="inside"><slot /></div>
  </section>
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  border-radius: 28px;
  background: rgb(var(--v-theme-hero));
  color: rgb(var(--v-theme-on-hero));
  box-shadow: 0 18px 40px -24px rgb(var(--v-theme-hero));
}

.inside {
  position: relative;
  padding: 22px;
}

.halves {
  position: absolute;
  top: -44px;
  right: -40px;
  width: 210px;
  fill: #fff;
  opacity: 0.07;
}

.hero :deep(.muted) {
  color: rgb(var(--v-theme-hero-muted));
}

.hero :deep(.tile) {
  background: rgba(255, 255, 255, 0.16);
  color: #fff;
}

.hero :deep(.v-btn--variant-flat) {
  background: #fff;
  color: #1b2168;
}

.hero :deep(.v-btn--variant-tonal) {
  color: #fff;
}

.hero :deep(a:focus-visible),
.hero :deep(button:focus-visible) {
  outline-color: #fff;
}

@media (min-width: 960px) {
  .inside {
    padding: 28px;
  }
}
</style>
