<script setup>
defineProps({
  variant: {
    type: String,
    default: 'table', // 'dashboard' | 'grid' | 'table' | 'list' | 'tenant-portal' | 'card'
    validator: (v) => ['dashboard', 'grid', 'table', 'list', 'tenant-portal', 'card'].includes(v)
  },
  rows: {
    type: Number,
    default: 5
  }
})
</script>

<template>
  <div class="space-y-6" role="status" aria-busy="true" aria-label="Loading content">
    <!-- Page Header Skeleton -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
      <div class="space-y-2">
        <div class="h-3.5 w-44 rounded-full skeleton-shimmer"></div>
        <div class="h-7 w-64 rounded-xl skeleton-shimmer"></div>
        <div class="h-3.5 w-80 max-w-full rounded-full skeleton-shimmer"></div>
      </div>
      <div class="h-9 w-36 rounded-full skeleton-shimmer shrink-0"></div>
    </div>

    <!-- DASHBOARD VARIANT -->
    <template v-if="variant === 'dashboard'">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <!-- Inverted Hero KPI Card Skeleton -->
        <div class="card-bento-hero p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div class="h-3 w-24 rounded-full skeleton-shimmer-dark"></div>
            <div class="h-8 w-8 rounded-full skeleton-shimmer-dark"></div>
          </div>
          <div class="h-8 w-36 rounded-xl skeleton-shimmer-dark"></div>
          <div class="h-3 w-40 rounded-full skeleton-shimmer-dark"></div>
        </div>

        <div v-for="i in 3" :key="i" class="card-bento p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div class="h-3 w-24 rounded-full skeleton-shimmer"></div>
            <div class="h-6 w-16 rounded-full skeleton-shimmer"></div>
          </div>
          <div class="h-8 w-28 rounded-xl skeleton-shimmer"></div>
          <div class="h-3 w-36 rounded-full skeleton-shimmer"></div>
        </div>
      </div>

      <!-- 2:1:1 Bento Grid Skeleton -->
      <div class="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div class="card-bento p-5 lg:col-span-2 space-y-4">
          <div class="flex items-center justify-between">
            <div class="h-4 w-48 rounded-lg skeleton-shimmer"></div>
            <div class="h-6 w-24 rounded-full skeleton-shimmer"></div>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div v-for="n in 6" :key="n" class="h-24 rounded-2xl skeleton-shimmer"></div>
          </div>
        </div>

        <div v-for="c in 2" :key="c" class="card-bento p-5 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-border-card">
            <div class="h-3.5 w-28 rounded-full skeleton-shimmer"></div>
            <div class="h-5 w-16 rounded-full skeleton-shimmer"></div>
          </div>
          <div class="space-y-3">
            <div v-for="l in 4" :key="l" class="h-10 rounded-xl skeleton-shimmer"></div>
          </div>
        </div>
      </div>
    </template>

    <!-- ROOMS & BED-GRID VARIANT -->
    <template v-else-if="variant === 'grid'">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div class="card-bento-hero p-4.5 space-y-3">
          <div class="h-3 w-24 rounded-full skeleton-shimmer-dark"></div>
          <div class="h-7 w-16 rounded-lg skeleton-shimmer-dark"></div>
          <div class="h-3 w-28 rounded-full skeleton-shimmer-dark"></div>
        </div>
        <div v-for="i in 3" :key="i" class="card-bento p-4.5 space-y-3">
          <div class="h-3 w-24 rounded-full skeleton-shimmer"></div>
          <div class="h-7 w-16 rounded-lg skeleton-shimmer"></div>
          <div class="h-3 w-28 rounded-full skeleton-shimmer"></div>
        </div>
      </div>

      <div class="card-bento p-5 space-y-4">
        <div class="h-5 w-56 rounded-lg skeleton-shimmer"></div>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <div v-for="b in 8" :key="b" class="h-28 rounded-2xl skeleton-shimmer"></div>
        </div>
      </div>
    </template>

    <!-- TABLE / LEDGER / DIRECTORY VARIANT -->
    <template v-else-if="variant === 'table'">
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="card-bento-hero p-5 space-y-3">
          <div class="h-3 w-28 rounded-full skeleton-shimmer-dark"></div>
          <div class="h-8 w-36 rounded-xl skeleton-shimmer-dark"></div>
          <div class="h-3 w-40 rounded-full skeleton-shimmer-dark"></div>
        </div>
        <div v-for="i in 2" :key="i" class="card-bento p-5 space-y-3">
          <div class="h-3 w-28 rounded-full skeleton-shimmer"></div>
          <div class="h-8 w-32 rounded-xl skeleton-shimmer"></div>
          <div class="h-3 w-36 rounded-full skeleton-shimmer"></div>
        </div>
      </div>

      <div class="card-bento p-5 space-y-4">
        <div class="flex items-center justify-between pb-3 border-b border-border-card">
          <div class="h-4 w-52 rounded-lg skeleton-shimmer"></div>
          <div class="h-6 w-24 rounded-full skeleton-shimmer"></div>
        </div>
        <div class="space-y-3">
          <div v-for="r in rows" :key="r" class="grid grid-cols-12 gap-3 items-center py-2">
            <div class="col-span-3 h-4 rounded-lg skeleton-shimmer"></div>
            <div class="col-span-3 h-4 rounded-lg skeleton-shimmer"></div>
            <div class="col-span-2 h-4 rounded-lg skeleton-shimmer"></div>
            <div class="col-span-2 h-6 rounded-full skeleton-shimmer"></div>
            <div class="col-span-2 h-7 rounded-full skeleton-shimmer"></div>
          </div>
        </div>
      </div>
    </template>

    <!-- LIST / MAINTENANCE QUEUE VARIANT -->
    <template v-else-if="variant === 'list'">
      <div class="space-y-3">
        <div v-for="r in rows" :key="r" class="card-bento p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="flex items-start gap-3.5 flex-1">
            <div class="w-10 h-10 rounded-xl skeleton-shimmer shrink-0"></div>
            <div class="space-y-2 flex-1">
              <div class="h-4 w-48 rounded-lg skeleton-shimmer"></div>
              <div class="h-3.5 w-full max-w-md rounded-full skeleton-shimmer"></div>
              <div class="h-3 w-32 rounded-full skeleton-shimmer"></div>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div class="h-7 w-20 rounded-full skeleton-shimmer"></div>
            <div class="h-8 w-24 rounded-full skeleton-shimmer"></div>
          </div>
        </div>
      </div>
    </template>

    <!-- TENANT PORTAL VARIANT -->
    <template v-else-if="variant === 'tenant-portal'">
      <div class="card-bento p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div class="flex items-center gap-4">
          <div class="w-16 h-16 rounded-2xl skeleton-shimmer shrink-0"></div>
          <div class="space-y-2">
            <div class="h-4 w-36 rounded-full skeleton-shimmer"></div>
            <div class="h-6 w-48 rounded-xl skeleton-shimmer"></div>
            <div class="h-3.5 w-60 rounded-full skeleton-shimmer"></div>
          </div>
        </div>
        <div class="space-y-2 md:items-end flex flex-col">
          <div class="h-3.5 w-28 rounded-full skeleton-shimmer"></div>
          <div class="h-8 w-32 rounded-xl skeleton-shimmer"></div>
          <div class="h-9 w-36 rounded-full skeleton-shimmer"></div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div v-for="i in 3" :key="i" class="card-bento p-5 space-y-3">
          <div class="h-3.5 w-28 rounded-full skeleton-shimmer"></div>
          <div class="h-7 w-24 rounded-xl skeleton-shimmer"></div>
          <div class="h-3 w-36 rounded-full skeleton-shimmer"></div>
        </div>
      </div>
    </template>

    <!-- SINGLE CARD VARIANT (Lease / Profile / Checkout) -->
    <template v-else>
      <div class="card-bento p-6 space-y-5">
        <div class="flex items-center justify-between pb-4 border-b border-border-card">
          <div class="space-y-2">
            <div class="h-4 w-32 rounded-full skeleton-shimmer"></div>
            <div class="h-6 w-56 rounded-xl skeleton-shimmer"></div>
          </div>
          <div class="h-7 w-24 rounded-full skeleton-shimmer"></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div v-for="c in 4" :key="c" class="h-20 rounded-xl skeleton-shimmer"></div>
        </div>
        <div class="h-11 w-full rounded-xl skeleton-shimmer"></div>
      </div>
    </template>
  </div>
</template>
