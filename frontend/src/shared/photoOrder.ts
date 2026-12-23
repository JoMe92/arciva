import type { PhotoOrder } from './api/assets'

const ORDER_KEY = 'arciva-photo-order'
const ORDERS: readonly string[] = ['newest', 'oldest', 'added', 'name'] satisfies PhotoOrder[]

export function storedPhotoOrder(): PhotoOrder {
  const stored = window.localStorage.getItem(ORDER_KEY)
  return stored !== null && ORDERS.includes(stored) ? (stored as PhotoOrder) : 'newest'
}

export function storePhotoOrder(order: PhotoOrder) {
  window.localStorage.setItem(ORDER_KEY, order)
}
