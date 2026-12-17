# Security Specification — Control de Asistencia (Firestore)

## 1. Data Invariants
1. **Strict Panel Isolation**: `/attendance_records/{recordId}` ONLY accepts `nombre` in `['ENRIQUE GRANT', 'LUIS E. GRANT']`. `/corzo_records/{recordId}` ONLY accepts `nombre == 'CORZO'`. Cross-collection contamination is impossible.
2. **Write-Only Security Booths**: Unauthenticated security booths can ONLY `create` a strictly validated direct `ENTRADA` or `SALIDA` record (`horas == 0`, `observaciones == tipoMovimiento`, `createdAt == request.time`, valid `predio` and date format). Booths can NEVER `get`, `list`, `update`, or `delete` any document.
3. **Admin-Only Reads, Edits & Deletes**: Only a verified administrator (`request.auth.token.email_verified == true` matching the bootstrapped admin email or listed in `/admins/{uid}`) may `get`, `list`, `update`, or `delete` records.
4. **Immutable Creation Timestamp & Strict Keys**: `createdAt` must equal `request.time` on create and remain unchanged on update. Updates must set `updatedAt == request.time` and only affect allowlisted fields. Shadow/ghost fields are always rejected via `hasOnly()`.
5. **Path Hardening**: All document IDs are validated against `^[a-zA-Z0-9_-]+$` and bounded to `<= 128` chars.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Panel Injection (CORZO into Management)**: Unauthenticated or admin create on `/attendance_records/rec-1` with `nombre: "CORZO"`.
2. **Cross-Panel Injection (Management into CORZO)**: Create on `/corzo_records/rec-1` with `nombre: "ENRIQUE GRANT"`.
3. **Unauthenticated Read / Scraping**: Unauthenticated `get` or `list` on `/attendance_records` or `/corzo_records`.
4. **Unverified Admin Email Spoof**: Authenticated user with admin email but `email_verified: false` attempting `list` on `/attendance_records`.
5. **Non-Admin Authenticated Read**: Regular authenticated Google user attempting `list` or `get` on `/attendance_records` or `/corzo_records`.
6. **Shadow / Ghost Field Injection**: Booth or admin create including an extra unknown field `isVerified: true` or `role: "admin"`.
7. **Booth Hour Tampering**: Unauthenticated booth create with `horas: 8.5` instead of `0`.
8. **Booth Spam Observation Injection**: Unauthenticated booth create with `tipoMovimiento: "ENTRADA"` and `observaciones: "spam text"`.
9. **Client-Forged Timestamp**: Create with client-chosen `createdAt` instead of `request.time` (`serverTimestamp()`).
10. **Immutable Field Modification**: Admin update attempting to alter `createdAt`.
11. **ID Poisoning**: Create or get using a 200-char or invalid-character document ID (`../../admins/hack`).
12. **Unauthenticated Self-Promotion**: Non-admin authenticated user attempting to create `/admins/{uid}` with `role: "admin"`.
