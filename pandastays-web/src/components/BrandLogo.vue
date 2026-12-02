<script setup>
defineProps({
  size: {
    type: [Number, String],
    default: 20
  }
})
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    :width="size"
    :height="size"
    fill="currentColor"
    aria-hidden="true"
    class="shrink-0"
  >
    <path d="M12 3L2 12h3v8h6v-5h2v5h6v-8h3L12 3z" />
  </svg>
</template>
