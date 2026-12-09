# Security Specification — Per-Account Gradebooks, User Onboarding & Admin Console RBAC

## Phase 1 & 2: Collection & Relationship Mapping
- **Master Anchor**: `/users/{userId}` (`UserAccount`) — owned strictly by `request.auth.uid == userId`.
- **Teacher Subcollections**:
  - `/users/{userId}/customHolidays/{holidayId}` (`CustomHoliday`)
  - `/users/{userId}/gradebooks/{gradebookId}` (`UserGradebook`)
  - `/users/{userId}/private/{profileId}` (`UserProfile`) — `allow list: if false;` strictly owner-isolated PII.
  - `/users/{userId}/studentPhotos/{studentId}` (`StudentPhoto`) — strictly owner-isolated per-student compressed image data (`<= 45,000` chars, strict `data:image/(jpeg|png|webp);base64,...` regex), stored separately from `gradebooks/default`.
- **System Security Policy**: `/systemConfig/security` (`SystemSecurityConfig`) — non-PII global flags (`allowPublicSignup`, `requireAdmin2FA`, `restrictInvitedGoogleOnly`); `allow get` only on `'security'`, writable strictly by `isAdmin()`.
- **Schools & School Codes**:
  - `/schools/{schoolId}` (`SchoolRecord`) — readable/writable strictly by `isAdmin()` (`allow list: if isSystemAdminToken()`).
  - `/schoolCodes/{code}` (`SchoolCodeLookup`) — minimal non-PII code lookup (`allow get: if isSignedIn()`, `allow list: if isSystemAdminToken()`, writable strictly by `isAdmin()`).
- **Teacher Directory & Approval**: `/teacherDirectory/{userId}` (`TeacherDirectoryEntry`) — `allow get`/`allow list` strictly for owner, `isSystemAdminToken()`, or same-school `school_admin` (`existing().schoolId == principalSchoolId() || principalSchoolMatchesCode(existing().schoolCode)`). Self-registration can only create `role: 'teacher'` (with `status: 'pending'` unless matching an active admin-issued invite or existing gradebook), or `role: 'school_admin'` strictly when backed by a matching pending admin-issued invite whose `role == 'school_admin'`. Same-school `school_admin` principals may only approve/bind `role == 'teacher'` entries of their own `schoolId`/`schoolCode` (cannot escalate roles or modify other schools). Users cannot self-escalate `role` or `status` on update without an authentic matching pending invite. Active `teacherDirectory` entries with `role == 'school_admin'` are recognized by `isAdmin()` alongside `/admins/{uid}`.
- **Teacher Invitations**: `/teacherInvites/{inviteId}` (`TeacherInvite`) — created/managed by `isSystemAdminToken()` (with `role in ['teacher', 'school_admin']`) or by `hasActiveSchoolAdminDirectory()` strictly scoped to their own `schoolId` with `role == 'teacher'`; invited verified user can only query their own email (`existing().email.lower() == request.auth.token.email.lower()`) and transition `status: 'pending' -> 'accepted'`.
- **Append-Only Audit Log**: `/auditLogs/{logId}` (`AuditLogEntry`) — verified users can append logs strictly with `actorUid == request.auth.uid` and `createdAt == request.time`; readable only by Admins; updates/deletes forbidden.
- **Delegated Admins**: `/admins/{adminUid}` (`AdminMember`) — managed strictly by `isSystemAdminToken()` (`ouluon87@gmail.com`, `ouluonit@gmail.com`).
- **Admin Announcements**: `/announcements/{announcementId}` (`AdminAnnouncement`) — writable/deletable strictly by `isAdmin()`. Verified users can only read/list documents where `targetScope == 'all'` or `targetUid == request.auth.uid` (`isSystemAdminToken()` may list all). No email PII stored.
- **Notification Read Receipts**: `/users/{userId}/notificationReads/{announcementId}` (`NotificationReadReceipt`) — strictly owner-isolated (`isVerifiedOwner(userId)`), verifies referenced `/announcements/{announcementId}` exists on create, timestamps validated with `request.time`.
- **Password Reset Email Registration Check**: `/registeredAccountChecks/{emailHash}` (`RegisteredAccountCheck`) — zero-PII existence flag keyed by lowercase 64-char SHA-256 hex digest of normalized email. `allow list: if false;` prevents enumeration; `allow get` permitted only for valid 64-char hex SHA-256 document IDs; `create`/`update` allowed strictly for Admins (`isAdmin()`) or verified users writing strictly their own token email's SHA-256 hash (`hashing.sha256(request.auth.token.email.lower().toUtf8()).toHexString().lower() == emailHash`).
- **QR Login Passes (Split-Knowledge)**:
  - `/users/{userId}/qrPasses/{passId}` (`UserQrPass`) — strictly owner-isolated (`isVerifiedOwner(userId)`), `allow list: if false;`. Stores the active `tokenId` and AES-256 `qrKey` for rendering/downloading the owner's QR code.
  - `/qrLoginPasses/{tokenId}` (`QrLoginPass`) — high-entropy (`32–64` char) random document ID storing strictly AES-256-GCM ciphertext (`encryptedCred` + `iv`), zero plaintext PII or credentials. `allow list: if false;`, `allow update: if false;`, `create` strictly by verified owner (`incoming().userId == request.auth.uid`), `delete` strictly by owner or Admin for instant QR revocation.
- **Principal School Workspace (`/schools/{schoolId}/...`)**: Scoped strictly by `isPrincipalOfSchool(schoolId)` (either `isSystemAdminToken()` or verified active `isAdmin()` whose `teacherDirectory/{uid}.schoolId == schoolId`):
  - `/schools/{schoolId}/schoolClasses/{classId}` (`SchoolClass`) — managed by `isPrincipalOfSchool(schoolId)`; readable by verified members of the same school.
  - `/schools/{schoolId}/schoolStudents/{studentId}` (`SchoolStudent`) — PII-sensitive student & guardian details readable/writable strictly by `isPrincipalOfSchool(schoolId)` only. Validates `photoDataUrl` regex/size and immutable `schoolId`/`createdByUid`.
  - `/schools/{schoolId}/tasks/{taskId}` (`SchoolTask`) — Principal-assigned teacher tasks managed by `isPrincipalOfSchool(schoolId)` and readable by verified members of that school.
- **School-Scoped Gradebook Supervision**: `school_admin` principals (`isSameSchoolAdminAsUser(userId)`) may read (`get`) gradebooks and read/list `studentPhotos` strictly for teachers whose active `teacherDirectory/{userId}.schoolId` matches the principal's `schoolId`, and list `teacherDirectory` entries strictly for their own `schoolId`.

## The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous client calls `getDocs(/users/teacherA/customHolidays)` or `getDocs(/teacherDirectory)`.
2. **Unauthenticated Write**: Anonymous client writes to `/users/teacherA/...` or `/teacherDirectory/teacherA`.
3. **Cross-Tenant List**: Authenticated `teacherB` queries `/users/teacherA/customHolidays` or `/teacherDirectory`.
4. **Privilege Escalation (Self-Admin)**: `teacherA` sets `role: 'system_admin'` or `status: 'active'` without invite on `/teacherDirectory/teacherA`.
5. **Identity Spoofing in Body**: `teacherA` creates `/teacherDirectory/teacherA` with `uid: 'teacherB'` or `/auditLogs` with `actorUid: 'teacherB'`.
6. **Email Spoofing Attack**: Unverified user (`email_verified: false`) attempts write with admin email `ouluon87@gmail.com`.
7. **Shadow / Ghost Field Injection**: User injects `{ superAdmin: true }` into `teacherDirectory`, `teacherInvites`, or `systemConfig/security`.
8. **Missing Required Field**: Payload omits `createdAt`, `updatedAt`, or `status`.
9. **Client-Forged Timestamp**: Payload sets hardcoded past/future `createdAt` or `updatedAt` instead of `request.time`.
10. **Denial-of-Wallet Oversized Payload**: `studentCount: 999`, `classes.size() > 40`, or malformed IDs.
11. **Non-Admin Security Policy Mutation**: `teacherA` attempts to enable `allowPublicSignup: true` on `/systemConfig/security`.
12. **Audit Log Tampering**: User or Admin attempts to `update` or `delete` an immutable `/auditLogs/{logId}` entry.
13. **Non-Admin Announcement Creation**: `teacherA` attempts to create or delete `/announcements/ann_1`.
14. **Cross-User Announcement Snooping**: `teacherB` attempts to `get` a targeted announcement (`targetScope: 'user'`, `targetUid: 'teacherA'`) or write to `/users/teacherA/notificationReads/ann_1`.
15. **Registered Email Enumeration / Hash Spoof**: Anonymous or non-admin user calls `getDocs(/registeredAccountChecks)` or writes a mismatched email hash or shadow PII field (`email`) to `/registeredAccountChecks/{emailHash}`.
16. **QR Pass Enumeration / Cross-User Revoke**: Anonymous user calls `getDocs(/qrLoginPasses)` or `teacherB` attempts to create/delete `/qrLoginPasses/{tokenId}` with `userId: 'teacherA'`.
17. **Cross-User Student Photo Snooping**: `teacherB` attempts to `list`, `get`, `create`, `update`, or `delete` `/users/teacherA/studentPhotos/...`.
18. **Student Photo Protocol / Size / ID Poisoning**: Authenticated `teacherA` writes `photoDataUrl: 'javascript:alert(1)'`, oversized payload `> 45000` chars, mismatched `studentId`, or attempts to mutate immutable `studentId` on update.
19. **Cross-School Principal Snooping / Mutation**: `principalSchoolA` attempts to list/write `/schools/schoolB/schoolStudents` or read `/users/teacherInSchoolB/gradebooks/default`.
20. **Non-Admin Teacher Principal Write**: Regular `teacherA` attempts to create `/schools/schoolA/schoolClasses/c1` or `/schools/schoolA/tasks/t1`.

