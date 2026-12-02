<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const isNavigating = ref(false)
let finishTimer = null
let removeBefore = null
let removeAfter = null
let removeError = null

onMounted(() => {
  removeBefore = router.beforeEach((to, from, next) => {
    if (finishTimer) clearTimeout(finishTimer)
    isNavigating.value = true
    next()
  })

  removeAfter = router.afterEach(() => {
    finishTimer = setTimeout(() => {
      isNavigating.value = false
    }, 180)
  })

  removeError = router.onError(() => {
    isNavigating.value = false
  })
})

onUnmounted(() => {
  if (finishTimer) clearTimeout(finishTimer)
  if (removeBefore) removeBefore()
  if (removeAfter) removeAfter()
  if (removeError) removeError()
})
</script>

<template>
  <div>
    <!-- Global Route Transition Progress Bar -->
    <transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-200"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div v-if="isNavigating" class="route-progress-bar" role="progressbar" aria-label="Loading page"></div>
    </transition>

    <router-view />
  </div>
</template>
