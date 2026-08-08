export function applyReplyPatch(existing, patch, updatedAt = new Date().toISOString()) {
  const reply = {
    ...existing,
    draftContent: patch?.draftContent ?? existing.draftContent,
    note: patch?.note ?? existing.note,
    target: patch?.target ?? existing.target,
    updatedAt,
  };
  const approvalInvalidated = existing.status === 'approved' && (
    reply.draftContent !== existing.draftContent || reply.note !== existing.note || reply.target !== existing.target
  );
  if (approvalInvalidated) {
    reply.status = 'draft';
    delete reply.approvedAt;
  }
  return { reply, approvalInvalidated };
}
