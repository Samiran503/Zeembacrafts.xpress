# ZEEMBA Firestore Security Specification

## 1. Data Invariants
1. Only verified admin (`samiranhajong617@gmail.com` with `email_verified == true` or an explicitly registered `/admins/{uid}` doc) can create, update, or delete `categories`, `products`, `settings`, or `admins`.
2. Shoppers can publicly read `categories`, `products`, and `settings/store`.
3. `orders` contain customer PII (`customerName`, `customerPhone`, `customerAddress`). Only verified admins can `get`, `list`, `update`, or `delete` orders. Shoppers can only `create` an order with `status == "Pending"`, bounded fields, and server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
4. `createdAt` and `orderCode` are immutable after order creation.
5. Every document ID on single-doc operations matches `^[a-zA-Z0-9_-]+$` and `size() <= 128`.
6. All string fields enforce explicit `.size()` bounds and arrays enforce `.size()` bounds.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated product write**: Non-admin attempts `create` on `/products/prod_1`.
2. **Email spoofing**: User with `email == 'samiranhajong617@gmail.com'` and `email_verified == false` attempts `create` on `/products/prod_1`.
3. **Self-assigned admin**: Non-admin user attempts `create` on `/admins/{ownUid}` with `{ role: 'admin' }`.
4. **Order PII scraping (list)**: Non-admin user runs `list` query on `/orders`.
5. **Order PII theft (get)**: Non-admin user runs `get` on `/orders/order_1`.
6. **Order shadow field**: Shopper creates order with extra ghost field `{ ..., isPaid: true }`.
7. **Order status shortcut**: Shopper creates order with `status: "Delivered"` instead of `"Pending"`.
8. **Forged order timestamp**: Shopper creates order with client-forged `createdAt` != `request.time`.
9. **ID poisoning**: Admin or shopper writes to `/orders/` + 300-char invalid document ID with `/../`.
10. **Product price negative**: Admin attempts to write product with `p: -50`.
11. **Unbounded array injection**: Shopper submits `items` array with 50 items (exceeding max 30).
12. **Immutable order field tampering**: Attempt to change `createdAt` or `orderCode` during order update.
