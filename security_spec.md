# SmartDesk AI Security Specification

## 1. Data Invariants
1. **Role Integrity**: Self-registered Sign Up users may only create a `/users/{uid}` profile with `role == 'End Employee'`. Support and Admin roles (`IT Team Member`, `IT Admin`, `Administrator`) can only be provisioned by an authenticated `Administrator` (or via the 4 locked demo persona emails or verified bootstrapped admin).
2. **PII Isolation**: User email addresses and locations reside in `/users/{uid}` (readable only by owner or Administrator), while non-PII operational routing fields reside in `/agent_directory/{uid}`.
3. **Strict Ticket Scoping**:
   - `End Employee` can read/list only tickets where `requesterId == auth.uid`.
   - `IT Team Member` can read/list only tickets where `assignedToId == auth.uid || requesterId == auth.uid`.
   - `IT Admin` can read/list only `IT` department tickets or tickets they requested.
   - `Administrator` has full cross-department read and triage access.
4. **Internal Note Isolation**: Comments with `isInternalNote == true` can never be read or created by `End Employee` users, nor by `IT Team Member` users on personal tickets not assigned to them.
5. **Administrator-Only Ticket History**: `/ticket_history` is append-only (`update, delete: false`) and strictly readable (`get, list`) only by `Administrator`.
6. **Temporal & Schema Integrity**: Every document write requires `serverTimestamp()` (`request.time`), strict `keys().hasAll(...)` / `keys().hasOnly(...)` schema validation, bounded string/array lengths, and `affectedKeys().hasOnly(...)` on updates.

## 2. Adversarial Payloads Tested ("Dirty Dozen")
1. Self-registration escalating `role` to `'Administrator'` on `/users/{uid}`.
2. Self-updating own `/users/{uid}` to change `role` from `'End Employee'` to `'IT Admin'`.
3. Email spoofing the bootstrapped admin email with `email_verified == false`.
4. `End Employee` reading another employee's ticket via `get` or `list`.
5. `IT Team Member` reading unassigned or another agent's assigned ticket.
6. `IT Admin` reading an `HR` or `Administration` ticket they did not request.
7. `End Employee` reading or creating an internal IT note (`isInternalNote: true`).
8. Non-Administrator reading or listing `/ticket_history`.
9. Injecting a shadow/ghost field (`isVerified: true`) into `/tickets/{id}` create or update.
10. Injecting an oversized (>1MB) string or invalid MIME type into `/attachments/{id}`.
11. `End Employee` creating or publishing a Knowledge Base article.
12. Modifying immutable `created`, `ticketNumber`, or `requesterId` during a ticket update.
