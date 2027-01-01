<script setup lang="ts">
import type { Notification } from '@/api/notifications'
import { notificationLink, notificationText } from '@/composables/useNotifications'
import { formatTime } from '@/domain/dates'
import { activityLook } from '@/labels'
import MemberAvatar from './MemberAvatar.vue'

defineProps<{ item: Notification }>()
</script>

<template>
  <RouterLink :to="notificationLink(item)" class="item press">
    <span class="who">
      <MemberAvatar :name="item.names[item.actorId] ?? '?'" :avatar="item.actorAvatar" />
      <span class="what" :style="{ background: activityLook(item.action).color }"><v-icon :icon="activityLook(item.action).icon" size="13" /></span>
    </span>
    <span class="text">
      <span class="d-block" :class="{ strong: item.isUnread }">{{ notificationText(item) }}</span>
      <span class="small muted"><span v-if="item.isUnread" class="unread">New</span> {{ item.groupName }} · {{ formatTime(item.createdAt) }}</span>
    </span>
  </RouterLink>
</template>

<style scoped>
.item {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 10px 12px;
  border-radius: 18px;
  color: inherit;
  text-decoration: none;
}

.item:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.who {
  position: relative;
  flex: none;
}

.what {
  position: absolute;
  right: -4px;
  bottom: -3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid rgb(var(--v-theme-surface));
  color: #fff;
}

.unread {
  display: inline-block;
  margin-right: 4px;
}

.text {
  flex: 1;
  min-width: 0;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
</style>
