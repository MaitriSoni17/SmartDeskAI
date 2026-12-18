# SmartDesk AI Security Specification

## 1. Data Invariants
1. **Role Integrity**: Self-registered Sign Up creates an `Administrator` workspace owner account. Support and Employee roles (`End Employee`, `Support Team Member`, `Support Admin`, `Administrator`) are provisioned and managed by an authenticated `Administrator`.
2. **PII Isolation**: User email addresses and locations reside in `/users/{uid}`, while non-PII operational routing fields reside in `/agent_directory/{uid}`.
3. **Strict Ticket Scoping**:
   - `End Employee` accesses tickets where `requesterId == user.uid`.
   - `Support Team Member` accesses tickets assigned to them (`assignedToId == user.uid`), created by them (`requesterId == user.uid`), or routed within their department.
   - `Support Admin` accesses tickets in their department (`IT`, `HR`, or `Administration`) or tickets they requested, and can only assign tickets to active `Support Team Member` accounts in the same department without unassigning.
   - `Administrator` has full cross-department read, triage, user management, and audit access.
4. **Internal Note Isolation**: Comments with `isInternalNote == true` are never visible or creatable by `End Employee` users.
5. **Administrator-Only Ticket History**: `/ticket_history` is append-only (`update, delete: false`) and scoped for audit review by `Administrator` and support leadership.
6. **Temporal & Schema Integrity**: Document writes enforce `serverTimestamp()`, strict `keys().hasAll(...)` / `keys().hasOnly(...)` schema validation, bounded string/array lengths, and `affectedKeys().hasOnly(...)` on updates.

## 2. Adversarial Payloads Tested ("Dirty Dozen")
1. Self-registration attempting to forge non-`Administrator` unauthorized privilege escalation or inactive account bypass on `/users/{uid}`.
2. Non-Administrator mutating another user's `/users/{uid}` `role` or `isActive` flag.
3. Unauthenticated caller reading or mutating `/auth_credentials` or `/users` directly.
4. `End Employee` reading another employee's ticket via `get` or `list`.
5. `Support Team Member` reading or editing tickets outside their assignment/department scope.
6. `Support Admin` assigning a ticket to an `Administrator`, `Support Admin`, or agent from another department, or unassigning a ticket.
7. `End Employee` reading or creating an internal support note (`isInternalNote: true`).
8. Non-Administrator deleting user accounts or tampering with `/ticket_history`.
9. Injecting a shadow/ghost field (`isVerified: true`) into `/tickets/{id}` create or update.
10. Injecting an oversized (>1MB) string or invalid MIME type into `/attachments/{id}`.
11. `End Employee` creating or publishing a Knowledge Base article.
12. Modifying immutable `created`, `ticketNumber`, or `requesterId` during a ticket update.
