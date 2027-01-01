<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { avatarUrl } from '@/api/profile'

// The name is always shown or read out next to it, so the picture itself has no alt text.
const props = withDefaults(defineProps<{ name: string; avatar?: string | null; size?: number }>(), { avatar: null, size: 44 })

/** White text on each of these passes WCAG AA. */
const COLORS = ['#C2410C', '#B45309', '#4D7C0F', '#047857', '#0E7490', '#1D4ED8', '#6D28D9', '#BE185D']
const color = computed(() => COLORS[[...props.name].reduce((hash, letter) => (hash * 31 + letter.codePointAt(0)!) >>> 0, 7) % COLORS.length])

// Without a connection the picture may not load. The first letter does.
const failed = ref(false)
watch(() => props.avatar, () => (failed.value = false))
</script>

<template>
  <span class="avatar" :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.42}px`, background: color }" aria-hidden="true">
    <img v-if="avatar && !failed" :src="avatarUrl(avatar)" alt="" referrerpolicy="no-referrer" @error="failed = true" />
    <template v-else>{{ [...name.trim()][0]?.toUpperCase() }}</template>
  </span>
</template>

<style scoped>
.avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  color: #fff;
  font-weight: 700;
  line-height: 1;
}

img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
