# Security Spec: Buyer Catalog Access Control

## 1. Data Invariants
1. Setiap `BuyerCatalog` memiliki `ownerUid` yang selalu sama dengan `request.auth.uid` pembuatnya dan bersifat immutable setelah dibuat.
2. ID dokumen (`catalogId`) harus valid URL-safe (`^[a-zA-Z0-9_-]+$`, panjang 3–64 karakter) untuk mencegah ID poisoning.
3. Pembeli tanpa login hanya boleh melakukan `get` terhadap dokumen tunggal dengan `active == true`. Operasi `list` dilarang untuk publik dan hanya diizinkan untuk pemilik terverifikasi dengan filter `ownerUid == request.auth.uid`.
4. Seluruh array memiliki batas ukuran tegas: `allowedProductIds <= 5000`, `allowedCategories <= 200`, `allowedBrands <= 200`.
5. Timestamp `createdAt` dan `updatedAt` harus menggunakan server timestamp (`request.time`), dan `createdAt` bersifat immutable.
6. Field `keys()` dibatasi secara ketat (`hasAll` + `hasOnly` saat create, `affectedKeys().hasOnly(...)` saat update) untuk mencegah shadow/ghost fields.
7. Tidak ada PII (email/telepon/alamat) yang disimpan pada koleksi `buyerCatalogs`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated create**: Membuat katalog tanpa login.
2. **Unverified email create**: Membuat katalog dengan `email_verified: false`.
3. **Spoofed ownerUid**: Login sebagai user A, menulis `ownerUid: "userB"`.
4. **Ghost field injection (create)**: Menyisipkan `isAdmin: true` pada payload create.
5. **Ghost field injection (update)**: Menyisipkan `role: "owner"` pada payload update.
6. **Unauthorized list**: User B mencoba `list` katalog milik user A atau tanpa filter `ownerUid`.
7. **Read inactive catalog**: Pembeli anonim mencoba `get` katalog dengan `active: false`.
8. **Mutate immutable ownerUid**: User A mencoba mengubah `ownerUid` pada katalog miliknya.
9. **Mutate immutable createdAt**: User A mencoba mengubah `createdAt` pada update.
10. **Fake client timestamp**: Mengirim string/timestamp masa depan untuk `updatedAt` bukan `serverTimestamp()`.
11. **Oversized ID / Poisoned ID**: ID dokumen mengandung spasi, karakter spesial, atau panjang > 64 karakter.
12. **Invalid enum / oversized list**: `priceMode: "hpp"` atau `title` kosong atau > 100 karakter atau `allowedProductIds` berisi 5001 elemen.
