import assert from 'node:assert/strict';
import test from 'node:test';
import { applyReplyPatch } from '../backend/reply-service.js';

const approved = {
  id: 'reply-1', status: 'approved', approvedAt: '2026-01-01T00:00:00.000Z',
  target: 'recipient', draftContent: 'Original', note: 'Context',
};

test('editing approved reply content invalidates approval', () => {
  const { reply, approvalInvalidated } = applyReplyPatch(approved, { draftContent: 'Edited' });
  assert.equal(approvalInvalidated, true);
  assert.equal(reply.status, 'draft');
  assert.equal(reply.approvedAt, undefined);
});

test('a no-op approved reply update preserves approval', () => {
  const { reply, approvalInvalidated } = applyReplyPatch(approved, { draftContent: 'Original' });
  assert.equal(approvalInvalidated, false);
  assert.equal(reply.status, 'approved');
  assert.equal(reply.approvedAt, approved.approvedAt);
});
