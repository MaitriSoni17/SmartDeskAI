/**
 * SmartDesk AI — Firestore Rules Verification Specification
 * Covers the Dirty Dozen adversarial payloads against firestore.rules.
 */

export interface AdversarialTestCase {
  id: string;
  actorRole: 'End Employee' | 'Support Team Member' | 'Support Admin' | 'Unverified';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    actorRole: 'End Employee',
    operation: 'create',
    path: '/users/emp_01',
    expected: 'PERMISSION_DENIED',
    rationale: 'Blocks non-Administrator privilege escalation during profile creation.',
  },
  {
    id: 'DD-02',
    actorRole: 'End Employee',
    operation: 'update',
    path: '/users/emp_01',
    expected: 'PERMISSION_DENIED',
    rationale: 'Blocks user from mutating own role or isActive flag.',
  },
  {
    id: 'DD-03',
    actorRole: 'Unverified',
    operation: 'list',
    path: '/ticket_history',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires valid active session verification for audit endpoints.',
  },
  {
    id: 'DD-04',
    actorRole: 'End Employee',
    operation: 'get',
    path: '/tickets/tkt_other_user',
    expected: 'PERMISSION_DENIED',
    rationale: 'End Employee can only read tickets where requesterId == user.uid.',
  },
  {
    id: 'DD-05',
    actorRole: 'Support Team Member',
    operation: 'get',
    path: '/tickets/tkt_unassigned',
    expected: 'PERMISSION_DENIED',
    rationale: 'Support Team Member cannot read tickets outside their department or assignments.',
  },
  {
    id: 'DD-06',
    actorRole: 'Support Admin',
    operation: 'get',
    path: '/tickets/tkt_hr_101',
    expected: 'PERMISSION_DENIED',
    rationale: 'Support Admin is restricted to their own department tickets and own submitted tickets.',
  },
  {
    id: 'DD-07',
    actorRole: 'End Employee',
    operation: 'create',
    path: '/tickets/tkt_own/comments/c_internal',
    expected: 'PERMISSION_DENIED',
    rationale: 'End Employee cannot create or read comments with isInternalNote == true.',
  },
  {
    id: 'DD-08',
    actorRole: 'Support Admin',
    operation: 'list',
    path: '/ticket_history',
    expected: 'PERMISSION_DENIED',
    rationale: 'Ticket History mutation or administrative actions are strictly restricted.',
  },
  {
    id: 'DD-09',
    actorRole: 'Support Team Member',
    operation: 'update',
    path: '/tickets/tkt_assigned',
    expected: 'PERMISSION_DENIED',
    rationale: 'Shadow field injection blocked by isValidTicket keys().hasOnly() and affectedKeys().',
  },
  {
    id: 'DD-10',
    actorRole: 'End Employee',
    operation: 'create',
    path: '/attachments/att_malicious',
    expected: 'PERMISSION_DENIED',
    rationale: 'Rejects disallowed MIME types (e.g. text/html) and oversized payloads.',
  },
  {
    id: 'DD-11',
    actorRole: 'End Employee',
    operation: 'create',
    path: '/kb_articles/kb_fake',
    expected: 'PERMISSION_DENIED',
    rationale: 'End Employee cannot create or modify Knowledge Base articles.',
  },
  {
    id: 'DD-12',
    actorRole: 'Support Team Member',
    operation: 'update',
    path: '/tickets/tkt_assigned',
    expected: 'PERMISSION_DENIED',
    rationale: 'Blocks mutating immutable ticketNumber, created, or requesterId fields.',
  },
];
