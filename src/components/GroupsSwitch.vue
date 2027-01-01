<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useDisplay } from 'vuetify'

// On a phone, groups and friends share one place in the navigation. The side menu of a wide screen has both.
const { mobile } = useDisplay()
const route = useRoute()
const PLACES = [{ title: 'Groups', to: '/groups' }, { title: 'Friends', to: '/friends' }]
</script>

<template>
  <nav v-if="mobile" class="switch mb-4" aria-label="Groups or friends">
    <RouterLink v-for="place in PLACES" :key="place.to" :to="place.to" replace class="place" :class="{ current: route.path === place.to }" :aria-current="route.path === place.to ? 'page' : undefined">
      {{ place.title }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.switch {
  display: grid;
  grid-template-columns: 1fr 1fr;
  height: 48px;
  padding: 4px;
  border-radius: 999px;
  background: rgb(var(--v-theme-soft));
}

.place {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  color: rgb(var(--v-theme-muted));
  font-weight: 650;
  text-decoration: none;
}

.place.current {
  color: rgb(var(--v-theme-on-surface));
  background: var(--segment);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
}
</style>
