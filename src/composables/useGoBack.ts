import { useRouter } from 'vue-router'

/** Goes back to the screen before, or to the parent when this one was opened from a link. */
export function useGoBack(parent: () => string) {
  const router = useRouter()
  return async () => {
    if (window.history.state?.back) router.back()
    else await router.replace(parent())
  }
}
