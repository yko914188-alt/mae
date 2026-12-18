# Security Specification — 월 목표 매출 달성 판정기(C형)

## Architecture Context
- Authentication: **Explicitly disabled** per user requirement ("firebase를 활용하되 로그인은 하지마").
- PII Policy: **Zero PII** is collected or stored anywhere in Firestore.
- Collection: `/revenue_evaluations/{evaluationId}` (append-only immutable evaluation snapshots).
- Default Safety Net: Global catch-all `match /{document=**} { allow read, write: if false; }`.

## Data Invariants
1. **Strict Schema Enforcement**: Documents in `/revenue_evaluations/{evaluationId}` must contain strictly the 7 required keys (`targetRevenue`, `currentRevenue`, `additionalRevenue`, `projectedRevenue`, `shortfall`, `status`, `createdAt`) and zero extra shadow keys.
2. **Non-Negative Numeric Bounds**: `targetRevenue`, `currentRevenue`, and `additionalRevenue` must be numbers in `[0, 1000000000]`. `projectedRevenue` must be in `[0, 2000000000]`. `shortfall` must be in `[0, 1000000000]`.
3. **Mathematical Integrity**:
   - `abs(projectedRevenue - (currentRevenue + additionalRevenue)) < 0.001`
   - If `projectedRevenue >= targetRevenue`: `status == '목표 달성'` and `shortfall == 0`.
   - Else if `projectedRevenue * 10 >= targetRevenue * 9`: `status == '목표 근접'` and `abs(shortfall - (targetRevenue - projectedRevenue)) < 0.001`.
   - Else: `status == '목표 미달'` and `abs(shortfall - (targetRevenue - projectedRevenue)) < 0.001`.
4. **String & Path Hardening**: `evaluationId` must match `^[a-zA-Z0-9_-]+$` and `size() <= 128`. `status` must be a string with `size() >= 5 && size() <= 10` and belong to `['목표 달성', '목표 근접', '목표 미달']`.
5. **Temporal Integrity**: `createdAt` must strictly equal `request.time`.
6. **Immutability**: `update` and `delete` are strictly denied (`if false`) so historical evaluation snapshots cannot be tampered with or wiped by unauthenticated clients.
7. **Bounded List Queries**: `list` requires `request.query.limit != null && request.query.limit <= 50` and validates `resource.data.status in ['목표 달성', '목표 근접', '목표 미달']`.

## The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection**: Valid payload plus extra field `isAdmin: true`.
2. **Negative Target Revenue**: `targetRevenue: -100`.
3. **Negative Current Revenue**: `currentRevenue: -50`.
4. **Negative Additional Revenue**: `additionalRevenue: -10`.
5. **Broken Projection Math**: `currentRevenue: 500, additionalRevenue: 300, projectedRevenue: 999`.
6. **Falsified Achievement Verdict**: `targetRevenue: 1000, projectedRevenue: 800, status: '목표 달성', shortfall: 0`.
7. **Falsified Near-Target Verdict**: `targetRevenue: 1000, projectedRevenue: 890, status: '목표 근접', shortfall: 110`.
8. **Incorrect Shortfall Value**: `targetRevenue: 1000, projectedRevenue: 800, status: '목표 미달', shortfall: 50`.
9. **Client-Forged Timestamp**: `createdAt` set to a past client timestamp instead of `request.time`.
10. **Path ID Poisoning**: Document ID containing invalid characters or length > 128 (`"../admin"` or 200-char string).
11. **Oversized Numeric Overflow / Wrong Type**: `targetRevenue: "1000"` or `targetRevenue: 999999999999999`.
12. **Unauthorized Mutation / Unbounded Collection Access**: Attempt to `update` or `delete` an existing evaluation, or `list` without `limit <= 50`, or access an undefined collection `/admin/config`.
