<script setup lang="ts">
import AppLogo from './AppLogo.vue'

// Around the screens before the app itself: signing in and finishing an account.
</script>

<template>
  <div class="welcome">
    <header class="brand">
      <svg class="halves" viewBox="0 0 120 120" aria-hidden="true">
        <path d="M56 8a52 52 0 0 0 0 104z" fill="#fff" fill-opacity="0.09" />
        <path d="M64 16a52 52 0 0 1 0 104z" fill="#FFB31F" fill-opacity="0.92" />
      </svg>
      <div class="words">
        <AppLogo />
        <p class="slogan">Split the bill.<br />Keep the friends.</p>
        <p class="details">Track what you spend, share costs in groups, and see who owes whom.</p>
      </div>
    </header>
    <div class="content"><div class="inside"><slot /></div></div>
  </div>
</template>

<style scoped>
.welcome {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

.brand {
  position: relative;
  overflow: hidden;
  background: rgb(var(--v-theme-hero));
  color: rgb(var(--v-theme-on-hero));
}

.halves {
  position: absolute;
  top: 24px;
  right: -46px;
  width: 170px;
}

.words {
  position: relative;
  padding: calc(var(--safe-top) + 24px) 24px 64px;
}

.slogan {
  margin-top: 28px;
  font-size: 1.75rem;
  line-height: 1.15;
  font-weight: 750;
  font-stretch: 116%;
  letter-spacing: -0.015em;
}

.details {
  display: none;
}

.content {
  position: relative;
  flex: 1;
  margin-top: -36px;
  padding: 0 16px calc(var(--safe-bottom) + 32px);
}

.inside {
  max-width: 440px;
  margin-inline: auto;
}

@media (min-width: 960px) {
  .welcome {
    flex-direction: row;
  }

  .brand {
    flex: 1 1 50%;
    display: flex;
    align-items: center;
  }

  .halves {
    top: 50%;
    right: -150px;
    width: 520px;
    transform: translateY(-50%);
  }

  .words {
    padding: 48px 56px;
  }

  .slogan {
    margin-top: 40px;
    font-size: clamp(2.25rem, 3.4vw, 3.25rem);
  }

  .details {
    display: block;
    max-width: 320px;
    margin-top: 16px;
    font-size: 1.125rem;
    color: rgb(var(--v-theme-hero-muted));
  }

  .content {
    flex: 1 1 50%;
    display: flex;
    align-items: center;
    margin: 0;
    padding: 48px 40px;
  }

  .inside {
    width: 100%;
  }
}
</style>
