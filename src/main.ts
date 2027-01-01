import { VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import './styles.css'
import './platform/install'
import App from './App.vue'
import { isNative } from './platform/native'
import { queryClient } from './queryClient'
import { router } from './router'
import { vuetify } from './theme'

createApp(App).use(createPinia()).use(VueQueryPlugin, { queryClient }).use(vuetify).use(router).mount('#app')
if (isNative) void import('./platform/android').then(({ connectToPhone }) => connectToPhone(router))
