<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from '../lib/store'
import { useAuth } from '../lib/auth'
import { usePaymentGatewayStatus } from '../lib/paymentsStatus'
import { calculateNights, hasDateOverlap, toIsoDateKey } from '../lib/hospitalityEngine'
import { printStayReceipt } from '../lib/receiptPrinter'
import { formatCurrency } from '../utils/formatters'
import ReceiptVoucherModal from '../components/ReceiptVoucherModal.vue'
import { BentoSkeleton } from '../components'

const route = useRoute()
const { state, checkInGuest, recordStayPayment, checkOutGuest } = useStore()
const { currentRole, staffRole } = useAuth()
const gatewayStatus = usePaymentGatewayStatus()

const today = new Date()
const tomorrow = new Date(today.getTime() + 86400000)
const queryCheckIn = toIsoDateKey(route.query?.checkIn)
const queryCheckOut = toIsoDateKey(route.query?.checkOut)
const initialCheckIn = queryCheckIn || toIsoDateKey(today)
const initialCheckOut =
  queryCheckOut && queryCheckOut > initialCheckIn
    ? queryCheckOut
    : toIsoDateKey(new Date(Date.parse(`${initialCheckIn}T00:00:00Z`) + 86400000))

const form = ref({
  check_in_date: initialCheckIn,
  check_out_date: initialCheckOut,
  room_id: String(route.query?.room || ''),
  guest_name: '',
  guest_phone: '',
  guest_id_number: '',
  source: 'walk_in',
  stay_status: initialCheckIn > toIsoDateKey(today) ? 'reserved' : 'checked_in',
  nightly_rate: '',
  payment_method: 'cash',
  payment_amount: '',
  gateway_reference: '',
  notes: ''
})

const isSubmitting = ref(false)
const formError = ref('')
const posToast = ref('')
const activeReceipt = ref(null)
const isReceiptModalOpen = ref(false)
const lastCreatedStay = ref(null)

// Balance settlement modal state for in-house guests
const settleStay = ref(null)
const settleAmount = ref('')
const settleMethod = ref('cash')
const settleRef = ref('')
const isSettling = ref(false)

const isReceptionist = computed(() => currentRole.value === 'staff' && staffRole.value === 'receptionist')

const nights = computed(() => calculateNights(form.value.check_in_date, form.value.check_out_date))

const roomsWithAvailability = computed(() => {
  return state.rooms.map((room) => {
    const overlaps = hasDateOverlap(
      state.stays,
      room.id,
      form.value.check_in_date,
      form.value.check_out_date
    )
    const isMaintenance = room.housekeeping_status === 'maintenance'
    const isDirty = room.housekeeping_status === 'dirty'
    return {
      ...room,
      overlaps,
      isMaintenance,
      isDirty,
      isAvailable: !overlaps && !isMaintenance
    }
  })
})

const selectedRoom = computed(() =>
  roomsWithAvailability.value.find((r) => r.id === form.value.room_id) || null
)

watch(
  selectedRoom,
  (room) => {
    if (room) {
      form.value.nightly_rate = String(room.nightly_rate || 0)
    }
  },
  { immediate: true }
)

const effectiveNightlyRate = computed(() => {
  const n = Number(String(form.value.nightly_rate || '').replace(/,/g, ''))
  return Number.isFinite(n) && n >= 0 ? n : Number(selectedRoom.value?.nightly_rate || 0)
})

const estimatedTotal = computed(() => Number((nights.value * effectiveNightlyRate.value).toFixed(2)))

watch([estimatedTotal, () => form.value.room_id], ([total]) => {
  if (total > 0 && (!form.value.payment_amount || form.value.payment_amount === '0')) {
    form.value.payment_amount = String(total)
  }
})

const activeInHouseStays = computed(() => {
  const paidByStay = new Map()
  for (const p of state.payments) {
    if (p.stay_id && p.status === 'success') {
      paidByStay.set(p.stay_id, (paidByStay.get(p.stay_id) || 0) + Number(p.amount || 0))
    }
  }
  return state.stays
    .filter((s) => s.status === 'checked_in' || s.status === 'reserved')
    .map((s) => {
      const paid = Number((paidByStay.get(s.id) || 0).toFixed(2))
      const balance = Math.max(0, Number((Number(s.total_amount || 0) - paid).toFixed(2)))
      return { ...s, paid_amount: paid, balance_due: balance }
    })
})

const showToast = (msg) => {
  posToast.value = msg
  setTimeout(() => {
    if (posToast.value === msg) posToast.value = ''
  }, 4500)
}

const selectRoom = (room) => {
  if (!room.isAvailable) return
  form.value.room_id = room.id
  form.value.nightly_rate = String(room.nightly_rate || 0)
  form.value.payment_amount = String(Number(((nights.value || 1) * Number(room.nightly_rate || 0)).toFixed(2)))
}

const handleCheckInSubmit = async () => {
  formError.value = ''
  if (!form.value.room_id) {
    formError.value = 'Please select an available room.'
    return
  }
  if (!form.value.guest_name.trim()) {
    formError.value = 'Please enter the guest full name.'
    return
  }
  if (nights.value < 1) {
    formError.value = 'Check-out date must be at least 1 night after check-in.'
    return
  }

  const paidNow = Number(String(form.value.payment_amount || '0').replace(/,/g, '')) || 0

  isSubmitting.value = true
  try {
    const res = await checkInGuest({
      room_id: form.value.room_id,
      guest_name: form.value.guest_name.trim(),
      guest_phone: form.value.guest_phone.trim(),
      guest_id_number: form.value.guest_id_number.trim(),
      check_in_date: form.value.check_in_date,
      check_out_date: form.value.check_out_date,
      nightly_rate: effectiveNightlyRate.value,
      source: form.value.source,
      stay_status: form.value.stay_status,
      notes: form.value.notes.trim(),
      payment_amount: paidNow,
      payment_method: form.value.payment_method,
      gateway_reference: form.value.gateway_reference.trim()
    })

    const roomObj = state.rooms.find((r) => r.id === form.value.room_id)
    lastCreatedStay.value = {
      ...res.stay,
      room_number: roomObj?.room_number || '',
      room_category: roomObj?.room_category || 'Standard'
    }

    if (res.payment) {
      activeReceipt.value = {
        ...res.payment,
        tenant_name: res.stay.guest_name,
        bed_label: `Room ${roomObj?.room_number || ''} (${roomObj?.room_category || 'Standard'})`,
        check_in_date: res.stay.check_in_date,
        check_out_date: res.stay.check_out_date,
        nights: res.stay.nights,
        method_label:
          res.payment.method === 'cash'
            ? 'Cash'
            : res.payment.method === 'momo_mtn'
              ? 'MTN MoMo'
              : res.payment.method === 'momo_airtel'
                ? 'Airtel Money'
                : res.payment.method === 'momo_zamtel'
                  ? 'Zamtel Kwacha'
                  : res.payment.method === 'bank_transfer'
                    ? 'Bank Transfer'
                    : 'Card'
      }
      isReceiptModalOpen.value = true
    }

    showToast(
      `Checked in ${res.stay.guest_name} to Room ${roomObj?.room_number || ''}${res.receipt_number ? ` • Receipt #${res.receipt_number}` : ''}`
    )

    // Reset guest fields for next walk-in
    form.value.room_id = ''
    form.value.guest_name = ''
    form.value.guest_phone = ''
    form.value.guest_id_number = ''
    form.value.payment_amount = ''
    form.value.gateway_reference = ''
    form.value.notes = ''
  } catch (err) {
    formError.value = err?.message || 'Could not complete check-in. Please verify room availability.'
  } finally {
    isSubmitting.value = false
  }
}

const openSettleModal = (stay) => {
  settleStay.value = stay
  settleAmount.value = String(stay.balance_due > 0 ? stay.balance_due : stay.nightly_rate || '')
  settleMethod.value = 'cash'
  settleRef.value = ''
}

const submitSettlePayment = async () => {
  if (!settleStay.value) return
  const amt = Number(String(settleAmount.value || '0').replace(/,/g, ''))
  if (!(amt > 0)) return
  isSettling.value = true
  try {
    const res = await recordStayPayment(settleStay.value.id, {
      amount: amt,
      method: settleMethod.value,
      gateway_reference: settleRef.value.trim()
    })
    lastCreatedStay.value = settleStay.value
    if (res.payment) {
      activeReceipt.value = {
        ...res.payment,
        tenant_name: settleStay.value.guest_name,
        bed_label: `Room ${settleStay.value.room_number || ''} (${settleStay.value.room_category || 'Standard'})`,
        check_in_date: settleStay.value.check_in_date,
        check_out_date: settleStay.value.check_out_date,
        nights: settleStay.value.nights,
        method_label: settleMethod.value === 'cash' ? 'Cash' : settleMethod.value.replace('_', ' ').toUpperCase()
      }
      isReceiptModalOpen.value = true
    }
    showToast(`Recorded ${formatCurrency(amt)} settlement for ${settleStay.value.guest_name}.`)
    settleStay.value = null
  } catch (err) {
    showToast(err?.message || 'Could not record stay payment.')
  } finally {
    isSettling.value = false
  }
}

const handleCheckOut = async (stay) => {
  try {
    await checkOutGuest(stay.id)
    showToast(`Checked out ${stay.guest_name}. Room ${stay.room_number} flagged Dirty for housekeeping.`)
  } catch (err) {
    showToast(err?.message || 'Failed to check out guest.')
  }
}

const handlePrintLastStayReceipt = async () => {
  if (!lastCreatedStay.value || !activeReceipt.value) return
  await printStayReceipt(lastCreatedStay.value, activeReceipt.value, state.currentProperty)
}
</script>

<template>
  <BentoSkeleton v-if="state.isLoading" variant="dashboard" />
  <div v-else class="space-y-5">
    <!-- Scannable QR Receipt Modal -->
    <ReceiptVoucherModal
      :is-open="isReceiptModalOpen"
      :receipt="activeReceipt"
      :property-name="state.currentProperty?.name || 'Lodge'"
      @close="isReceiptModalOpen = false"
    />

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2">
          <span class="badge-pill bg-primary-container text-primary text-[11px] font-bold uppercase tracking-wider">
            Front Office POS Desk
          </span>
          <span
            v-if="!gatewayStatus.paymentsEnabled"
            class="badge-pill bg-tertiary-container text-tertiary text-[11px] font-semibold"
          >
            Manual Cash / MoMo + QR Mode Active
          </span>
        </div>
        <h1 class="text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
          Walk-In Check-In & Instant QR Receipt
        </h1>
      </div>

      <button
        v-if="activeReceipt && lastCreatedStay"
        type="button"
        @click="handlePrintLastStayReceipt"
        class="btn-pill-primary text-xs px-4 py-2 cursor-pointer self-start sm:self-auto"
      >
        <span class="material-symbols-outlined text-[16px]">print</span>
        <span>Reprint Last QR Receipt</span>
      </button>
    </div>

    <div
      v-if="posToast"
      class="px-4 py-3 rounded-2xl bg-primary-container border border-primary/30 text-primary text-xs sm:text-sm font-semibold flex items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2">
        <span class="material-symbols-outlined text-[18px]">verified</span>
        <span>{{ posToast }}</span>
      </div>
      <button type="button" @click="posToast = ''" class="cursor-pointer">
        <span class="material-symbols-outlined text-[16px]">close</span>
      </button>
    </div>

    <!-- Main POS Grid -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <!-- Left 7 Cols: Dates + Live Available Rooms Picker -->
      <div class="lg:col-span-7 space-y-5">
        <div class="card-bento p-5 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[19px]">calendar_month</span>
              Step 1: Select Stay Dates & Available Room
            </h2>
            <span class="badge-pill bg-primary-container text-primary font-data-mono text-xs font-bold">
              {{ nights }} Night{{ nights === 1 ? '' : 's' }}
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Check-In Date
              </label>
              <input
                v-model="form.check_in_date"
                type="date"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Check-Out Date
              </label>
              <input
                v-model="form.check_out_date"
                type="date"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <!-- Room Picker Grid -->
          <div v-if="roomsWithAvailability.length === 0" class="py-8 text-center text-xs text-on-surface-variant bg-surface-dim rounded-2xl border border-dashed border-border-card">
            No lodge rooms created yet. Go to
            <router-link to="/app/rooms" class="text-primary font-bold underline">Room Status Board</router-link>
            to add your rooms first.
          </div>

          <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              v-for="room in roomsWithAvailability"
              :key="room.id"
              type="button"
              :disabled="!room.isAvailable"
              @click="selectRoom(room)"
              class="p-3.5 rounded-2xl border text-left transition-all"
              :class="[
                form.room_id === room.id
                  ? 'border-primary bg-primary-container/50 ring-2 ring-primary/25 cursor-pointer'
                  : room.isAvailable
                    ? 'border-border-card bg-surface hover:border-primary/40 cursor-pointer'
                    : 'border-border-card bg-surface-dim/60 opacity-55 cursor-not-allowed'
              ]"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-sm font-extrabold text-on-surface">Room {{ room.room_number }}</span>
                <span
                  class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full"
                  :class="
                    room.overlaps
                      ? 'bg-error-container text-error'
                      : room.isMaintenance
                        ? 'bg-error-container text-error'
                        : room.isDirty
                          ? 'bg-tertiary-container text-tertiary'
                          : 'bg-primary-container text-primary'
                  "
                >
                  {{ room.overlaps ? 'Booked' : room.isMaintenance ? 'Maintenance' : room.isDirty ? 'Dirty (Clean)' : 'Available' }}
                </span>
              </div>
              <div class="flex items-center justify-between mt-1.5 text-xs">
                <span class="text-on-surface-variant">{{ room.room_category }}</span>
                <span class="font-data-mono font-bold text-primary">{{ formatCurrency(room.nightly_rate) }}/night</span>
              </div>
            </button>
          </div>
        </div>

        <!-- In-House Guests & Quick Settlement / Check-Out -->
        <div class="card-bento p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[19px]">luggage</span>
              Active In-House Guests & Reservations ({{ activeInHouseStays.length }})
            </h2>
          </div>

          <div v-if="activeInHouseStays.length === 0" class="py-6 text-center text-xs text-on-surface-variant bg-surface-dim/50 rounded-2xl">
            No guests currently checked in.
          </div>

          <div v-else class="space-y-2.5">
            <div
              v-for="stay in activeInHouseStays"
              :key="stay.id"
              class="p-3.5 rounded-2xl bg-surface-dim border border-border-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <p class="text-sm font-bold text-on-surface truncate">{{ stay.guest_name }}</p>
                  <span class="badge-pill bg-primary-container text-primary text-[10px] font-bold">
                    Room {{ stay.room_number }}
                  </span>
                </div>
                <p class="text-xs text-on-surface-variant font-data-mono mt-0.5">
                  {{ stay.check_in_date }} &rarr; {{ stay.check_out_date }} ({{ stay.nights }}n) • Paid {{ formatCurrency(stay.paid_amount) }} / {{ formatCurrency(stay.total_amount) }}
                </p>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button
                  v-if="stay.balance_due > 0"
                  type="button"
                  @click="openSettleModal(stay)"
                  class="px-3 py-1.5 rounded-full bg-primary text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  Pay {{ formatCurrency(stay.balance_due) }}
                </button>
                <button
                  type="button"
                  @click="handleCheckOut(stay)"
                  class="px-3 py-1.5 rounded-full bg-hero-dark text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                >
                  Check Out
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right 5 Cols: Guest Details + Payment & Instant QR Check-In Form -->
      <div class="lg:col-span-5">
        <form @submit.prevent="handleCheckInSubmit" class="card-bento p-5 space-y-4 sticky top-20">
          <div class="flex items-center justify-between pb-3 border-b border-border-card">
            <h2 class="text-sm font-bold text-on-surface flex items-center gap-2">
              <span class="material-symbols-outlined text-primary text-[19px]">person_add</span>
              Step 2: Guest & Payment
            </h2>
            <span v-if="selectedRoom" class="badge-pill bg-hero-dark text-white text-xs font-bold">
              Room {{ selectedRoom.room_number }}
            </span>
          </div>

          <div
            v-if="formError"
            class="p-3 rounded-xl bg-error-container/50 border border-error/30 text-error text-xs font-semibold flex items-center gap-2"
          >
            <span class="material-symbols-outlined text-[16px] shrink-0">error</span>
            <span>{{ formError }}</span>
          </div>

          <div class="space-y-3">
            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Guest Full Name <span class="text-error">*</span>
              </label>
              <input
                v-model="form.guest_name"
                type="text"
                required
                placeholder="e.g. Chanda Mulenga"
                class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Phone Number
                </label>
                <input
                  v-model="form.guest_phone"
                  type="tel"
                  placeholder="097 / 096 ..."
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  NRC / Passport No.
                </label>
                <input
                  v-model="form.guest_id_number"
                  type="text"
                  placeholder="e.g. 123456/10/1"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Nightly Rate (ZMW)
                </label>
                <input
                  v-model="form.nightly_rate"
                  type="number"
                  min="0"
                  step="any"
                  :readonly="isReceptionist"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
                  :class="{ 'opacity-75 cursor-not-allowed': isReceptionist }"
                />
              </div>
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Source
                </label>
                <select
                  v-model="form.source"
                  class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="walk_in">Walk-In</option>
                  <option value="phone">Phone Booking</option>
                  <option value="online">Online / WhatsApp</option>
                </select>
              </div>
            </div>

            <!-- Total Summary Box -->
            <div class="p-3.5 rounded-2xl bg-hero-dark text-white flex items-center justify-between">
              <div>
                <p class="text-[10px] font-bold uppercase tracking-wider text-white/65">Stay Total</p>
                <p class="text-xs text-primary-accent font-data-mono">
                  {{ nights }} night{{ nights === 1 ? '' : 's' }} &times; {{ formatCurrency(effectiveNightlyRate) }}
                </p>
              </div>
              <p class="text-xl font-extrabold font-data-mono">{{ formatCurrency(estimatedTotal) }}</p>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Payment Channel
                </label>
                <select
                  v-model="form.payment_method"
                  class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="cash">Cash (Drawer)</option>
                  <option value="momo_mtn">MTN MoMo</option>
                  <option value="momo_airtel">Airtel Money</option>
                  <option value="momo_zamtel">Zamtel Kwacha</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card / POS</option>
                </select>
              </div>
              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                  Amount Paid Now (ZMW)
                </label>
                <input
                  v-model="form.payment_amount"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <div>
              <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Reference / Receipt Note (Optional)
              </label>
              <input
                v-model="form.gateway_reference"
                type="text"
                placeholder="e.g. MoMo TXN ID or Cash slip #"
                class="w-full px-3.5 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <button
            type="submit"
            :disabled="isSubmitting || !form.room_id"
            class="btn-pill-primary w-full justify-center py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
          >
            <span class="material-symbols-outlined text-[19px]">
              {{ isSubmitting ? 'progress_activity' : 'qr_code_2' }}
            </span>
            <span>{{ isSubmitting ? 'Processing Check-In...' : 'Check In & Issue QR Receipt' }}</span>
          </button>
        </form>
      </div>
    </div>

    <!-- Balance Settlement Modal -->
    <div
      v-if="settleStay"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-hero-dark/60 backdrop-blur-xs"
      @click.self="settleStay = null"
    >
      <div class="w-full max-w-md bg-surface rounded-3xl border border-border-card shadow-2xl p-6 space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-bold text-on-surface">Record Stay Balance Payment</h3>
          <button type="button" @click="settleStay = null" class="text-on-surface-muted hover:text-on-surface cursor-pointer">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
        <p class="text-xs text-on-surface-variant">
          Guest: <strong class="text-on-surface">{{ settleStay.guest_name }}</strong> • Room {{ settleStay.room_number }} • Balance: <strong class="font-data-mono text-primary">{{ formatCurrency(settleStay.balance_due) }}</strong>
        </p>
        <div class="space-y-3">
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Amount (ZMW)</label>
            <input v-model="settleAmount" type="number" min="1" step="any" class="w-full px-3.5 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm font-data-mono" />
          </div>
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Payment Method</label>
            <select v-model="settleMethod" class="w-full px-3 py-2.5 rounded-xl bg-surface-dim border border-border-card text-sm">
              <option value="cash">Cash</option>
              <option value="momo_mtn">MTN MoMo</option>
              <option value="momo_airtel">Airtel Money</option>
              <option value="momo_zamtel">Zamtel Kwacha</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card / POS</option>
            </select>
          </div>
          <div>
            <label class="block text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Reference (Optional)</label>
            <input v-model="settleRef" type="text" placeholder="TXN ID or slip #" class="w-full px-3.5 py-2 rounded-xl bg-surface-dim border border-border-card text-xs font-data-mono" />
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" @click="settleStay = null" class="px-4 py-2 rounded-full border border-border-card text-xs font-semibold cursor-pointer">Cancel</button>
          <button
            type="button"
            :disabled="isSettling"
            @click="submitSettlePayment"
            class="btn-pill-primary px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {{ isSettling ? 'Saving...' : 'Confirm & Print QR' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
