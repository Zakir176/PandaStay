/**
 * Complete 10 Provinces of Zambia -> Cities / Towns Cascading Selector
 * Used during landlord property creation so the city picker stays uncluttered
 * while supporting every district and custom "Other" town entry nationwide.
 */

export const ZAMBIA_PROVINCES = [
  {
    name: 'Lusaka',
    cities: ['Lusaka', 'Chilanga', 'Chongwe', 'Kafue', 'Luangwa', 'Rufunsa']
  },
  {
    name: 'Copperbelt',
    cities: ['Kitwe', 'Ndola', 'Chingola', 'Mufulira', 'Luanshya', 'Kalulushi', 'Chililabombwe', 'Chambishi', 'Lufwanyama', 'Mpongwe']
  },
  {
    name: 'Southern',
    cities: ['Livingstone', 'Choma', 'Mazabuka', 'Monze', 'Kalomo', 'Siavonga', 'Namwala', 'Sinazongwe', 'Zimba']
  },
  {
    name: 'Central',
    cities: ['Kabwe', 'Kapiri Mposhi', 'Mkushi', 'Mumbwa', 'Chibombo', 'Chisamba', 'Serenje', 'Itezhi-Tezhi']
  },
  {
    name: 'Eastern',
    cities: ['Chipata', 'Petauke', 'Katete', 'Lundazi', 'Mambwe', 'Nyimba', 'Sinda', 'Chadiza']
  },
  {
    name: 'North-Western',
    cities: ['Solwezi', 'Kasempa', 'Mwinilunga', 'Zambezi', 'Kabompo', 'Kalumbila', 'Mufumbwe', 'Manyinga']
  },
  {
    name: 'Northern',
    cities: ['Kasama', 'Mbala', 'Mpulungu', 'Luwingu', 'Mungwi', 'Mporokoso', 'Kaputa', 'Nsama']
  },
  {
    name: 'Luapula',
    cities: ['Mansa', 'Samfya', 'Nchelenge', 'Kawambwa', 'Mwense', 'Chiengi', 'Milenge']
  },
  {
    name: 'Muchinga',
    cities: ['Chinsali', 'Mpika', 'Nakonde', 'Isoka', 'Chama', 'Mafinga', 'Shiwang\'andu']
  },
  {
    name: 'Western',
    cities: ['Mongu', 'Senanga', 'Kaoma', 'Sesheke', 'Kalabo', 'Lukulu', 'Sioma', 'Shangombo']
  }
]

export const OTHER_CITY_VALUE = 'Other'

export function getCitiesForProvince(provinceName) {
  const match = ZAMBIA_PROVINCES.find(
    (p) => p.name.toLowerCase() === String(provinceName || '').trim().toLowerCase()
  )
  const list = match ? [...match.cities] : [...ZAMBIA_PROVINCES[0].cities]
  list.push(OTHER_CITY_VALUE)
  return list
}

export function formatZambianPropertyAddress({ streetAddress = '', province = '', city = '', customCity = '' } = {}) {
  const street = String(streetAddress || '').trim()
  const resolvedCity =
    city === OTHER_CITY_VALUE ? String(customCity || '').trim() : String(city || '').trim()
  const cleanProvince = String(province || '').trim()

  const parts = []
  if (street) parts.push(street)

  const lowerStreet = street.toLowerCase()
  if (resolvedCity && !lowerStreet.includes(resolvedCity.toLowerCase())) {
    parts.push(resolvedCity)
  }
  if (
    cleanProvince &&
    cleanProvince.toLowerCase() !== resolvedCity.toLowerCase() &&
    !lowerStreet.includes(cleanProvince.toLowerCase())
  ) {
    parts.push(`${cleanProvince} Province`)
  }
  if (!lowerStreet.includes('zambia')) {
    parts.push('Zambia')
  }

  return parts.join(', ')
}
