/**
 * Universal Property Mode Terminology & Formatting Helpers
 * Supports:
 *  - Basic Suite:
 *    - 'boarding_house': Multi-bed student rooms, bed-level inventory, semester/monthly leases
 *    - 'residential': Whole units (flats, apartments, standalone houses, cottages, shops)
 *  - Executive Suite:
 *    - 'hospitality': Lodges, Guest Houses & Serviced Apartments (Nightly POS, Housekeeping, Staff Cash-Up)
 */

export const PROPERTY_TYPES = [
  {
    id: 'boarding_house',
    suite: 'Basic Suite',
    label: 'Boarding House',
    shortBadge: 'Boarding',
    icon: 'bed',
    description: 'Shared rooms with individual bed spaces, student intakes & semester or monthly leases.'
  },
  {
    id: 'residential',
    suite: 'Basic Suite',
    label: 'Residential / Units',
    shortBadge: 'Residential',
    icon: 'apartment',
    description: 'Whole flats, apartments, standalone houses, cottages, or commercial rental units.'
  },
  {
    id: 'hospitality',
    suite: 'Executive Suite',
    label: 'Lodge / Guest House',
    shortBadge: 'Executive • Lodge POS',
    icon: 'hotel',
    description: 'Nightly rooms, walk-in Front Office POS, housekeeping board, receptionist cash-up & QR receipts.'
  }
]

export const normalizePropertyType = (propertyOrType) => {
  const raw =
    typeof propertyOrType === 'string'
      ? propertyOrType
      : propertyOrType?.property_type || propertyOrType?.propertyType || ''
  const clean = String(raw).toLowerCase().trim()
  if (clean === 'residential') return 'residential'
  if (clean === 'hospitality') return 'hospitality'
  return 'boarding_house'
}

export const isResidentialProperty = (propertyOrType) =>
  normalizePropertyType(propertyOrType) === 'residential'

export const isHospitalityProperty = (propertyOrType) =>
  normalizePropertyType(propertyOrType) === 'hospitality'

/**
 * Formats the display label of a newly generated rentable space (bed or whole unit).
 */
export const formatNewSpaceLabel = (roomNumber, index = 0, propertyOrType = 'boarding_house') => {
  const cleanName = String(roomNumber ?? '').trim()
  if (isResidentialProperty(propertyOrType) || isHospitalityProperty(propertyOrType)) {
    return cleanName || `Unit ${index + 1}`
  }
  const letter = String.fromCharCode(65 + index)
  return `Bed ${cleanName}-${letter}${index === 0 ? ' (Window)' : ''}`
}

export const formatNewSpaceShortLabel = (roomNumber, index = 0, propertyOrType = 'boarding_house') => {
  const cleanName = String(roomNumber ?? '').trim()
  if (isResidentialProperty(propertyOrType) || isHospitalityProperty(propertyOrType)) {
    return cleanName || `U${index + 1}`
  }
  const letter = String.fromCharCode(65 + index)
  return `${cleanName}${letter}`
}

/**
 * Returns adaptive UI labels for the active property's operating mode.
 */
export const getPropertyTerms = (propertyOrType) => {
  const type = normalizePropertyType(propertyOrType)

  if (type === 'hospitality') {
    return {
      isResidential: false,
      isHospitality: true,
      propertyType: 'hospitality',
      propertyTypeLabel: 'Lodge / Guest House',
      shortBadge: 'Executive • Lodge POS',
      portalSubtitle: 'Executive • Lodge POS',
      inventoryNavLabel: 'Room Status Board',
      leasesNavLabel: 'Stays & Check-ins',
      unitSingular: 'Room',
      unitPlural: 'Rooms',
      containerSingular: 'Room',
      containerPlural: 'Rooms',
      residentSingular: 'Guest',
      residentPlural: 'Guests',
      occupantSingular: 'Guest',
      occupantPlural: 'Guests',
      navUnitsLabel: 'Room Status Board',
      tenantPortalBadge: 'Guest',
      tenantNavHome: 'My Stay',
      tenantActiveTag: 'Active Stay',
      tenantTermSubline: 'Nightly Hospitality Stay',
      tenantAllocatedBadge: 'Your Assigned Room',
      leaseAgreementTitle: 'Guest Registration Folio',
      addUnitTitle: 'Add Lodge Room',
      addUnitSubtitle: 'Register a nightly room or chalet with category and rack rate.',
      unitNameLabel: 'Room Number / Name',
      unitNamePlaceholder: 'e.g. 101, Chalet 4, or Executive Suite A',
      rentInputLabel: 'Nightly Rate (ZMW)',
      createUnitCta: 'Create Room',
      floorplanHeading: 'Live Room Status & Housekeeping Board',
      floorplanSubheading: 'Real-time check-in availability, checkout status & housekeeping toggles'
    }
  }

  if (type === 'residential') {
    return {
      isResidential: true,
      isHospitality: false,
      propertyType: 'residential',
      propertyTypeLabel: 'Residential Property',
      shortBadge: 'Residential',
      portalSubtitle: 'Property Portal',
      inventoryNavLabel: 'Units & Flats',
      leasesNavLabel: 'Leases & Renewals',
      unitSingular: 'Unit',
      unitPlural: 'Units',
      containerSingular: 'Unit / Flat',
      containerPlural: 'Units & Flats',
      residentSingular: 'Tenant',
      residentPlural: 'Tenants',
      occupantSingular: 'Tenant',
      occupantPlural: 'Tenants',
      navUnitsLabel: 'Units & Flats',
      tenantPortalBadge: 'Tenant',
      tenantNavHome: 'My Unit & Home',
      tenantActiveTag: 'Active Tenancy',
      tenantTermSubline: 'Monthly Residential Lease',
      tenantAllocatedBadge: 'Your Allocated Unit',
      leaseAgreementTitle: 'Residential Tenancy Agreement',
      addUnitTitle: 'Add New Unit / Flat',
      addUnitSubtitle: 'Register a whole flat, house, cottage, or rental unit.',
      unitNameLabel: 'Unit / Flat / House Name',
      unitNamePlaceholder: 'e.g. Flat 1, House A, or 2-Bed Cottage',
      rentInputLabel: 'Monthly Rent (ZMW)',
      createUnitCta: 'Create Unit',
      floorplanHeading: 'Property Unit Occupancy Grid',
      floorplanSubheading: 'Live unit availability & rent status across your property'
    }
  }

  return {
    isResidential: false,
    isHospitality: false,
    propertyType: 'boarding_house',
    propertyTypeLabel: 'Boarding House',
    shortBadge: 'Boarding',
    portalSubtitle: 'Boarding Portal',
    inventoryNavLabel: 'Rooms & Beds',
    leasesNavLabel: 'Semester & Leases',
    unitSingular: 'Bed Space',
    unitPlural: 'Bed Spaces',
    containerSingular: 'Room',
    containerPlural: 'Rooms',
    residentSingular: 'Resident',
    residentPlural: 'Residents',
    occupantSingular: 'Resident',
    occupantPlural: 'Residents',
    navUnitsLabel: 'Rooms & Beds',
    tenantPortalBadge: 'Resident',
    tenantNavHome: 'My Bed & Room',
    tenantActiveTag: 'Active Residency',
    tenantTermSubline: 'Academic Year 2026',
    tenantAllocatedBadge: 'Your Allocated Bed',
    leaseAgreementTitle: 'Boarding Agreement',
    addUnitTitle: 'Add New Room',
    addUnitSubtitle: 'Initialize room and its bed-space slots.',
    unitNameLabel: 'Room Number / Name',
    unitNamePlaceholder: 'e.g. 105 or Annex 1',
    rentInputLabel: 'Rent / Bed (ZMW)',
    createUnitCta: 'Create Room',
    floorplanHeading: 'Architectural Bed-Space Floorplan',
    floorplanSubheading: 'Live architectural bed-space occupancy • Fundamental rentable unit'
  }
}
