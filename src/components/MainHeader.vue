<script setup lang="ts">
import { mdiBellOutline } from '@mdi/js'
import { useDisplay } from 'vuetify'
import { useGroups } from '@/composables/useGroups'
import { useProfile } from '@/composables/useProfile'
import MemberAvatar from './MemberAvatar.vue'

// The top of the main screens. On a wide screen, notifications and the profile are in the side menu instead.
defineProps<{ title: string; subtitle?: string }>()
const { mobile } = useDisplay()
const { unreadCount } = useGroups()
const { profile } = useProfile()
</script>

<template>
  <header class="main-header">
    <div class="texts">
      <h1>{{ title }}</h1>
      <p v-if="subtitle" class="muted">{{ subtitle }}</p>
    </div>
    <slot />
    <template v-if="mobile">
      <RouterLink to="/notifications" class="round press" :aria-label="unreadCount > 0 ? `Notifications, ${unreadCount} new` : 'Notifications'">
        <v-icon :icon="mdiBellOutline" />
        <span v-if="unreadCount > 0" class="unread badge" aria-hidden="true">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </RouterLink>
      <RouterLink to="/profile" class="round press" aria-label="Profile">
        <MemberAvatar :name="profile?.display_name ?? ' '" :avatar="profile?.avatar" :size="44" />
      </RouterLink>
    </template>
  </header>
</template>

<style scoped>
.main-header {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 52px;
  margin-bottom: 16px;
}

.texts {
  flex: 1;
  min-width: 0;
}

.round {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: inherit;
  background: rgb(var(--v-theme-surface));
  box-shadow: var(--card-shadow);
}

.badge {
  position: absolute;
  top: -4px;
  right: -4px;
}

@media (min-width: 960px) {
  h1 {
    font-size: 2rem;
  }
}
</style>
