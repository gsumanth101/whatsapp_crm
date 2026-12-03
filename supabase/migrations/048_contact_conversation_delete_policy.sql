-- ============================================================
-- 048_contact_conversation_delete_policy.sql
-- Ensure authenticated users can delete contacts, conversations, and messages.
-- ============================================================

DROP POLICY IF EXISTS contacts_delete ON contacts;
CREATE POLICY contacts_delete ON contacts FOR DELETE
  USING (
    account_id IN (
      SELECT account_id FROM profiles WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS conversations_delete ON conversations;
CREATE POLICY conversations_delete ON conversations FOR DELETE
  USING (
    account_id IN (
      SELECT account_id FROM profiles WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS messages_delete ON messages;
CREATE POLICY messages_delete ON messages FOR DELETE
  USING (
    conversation_id IN (
      SELECT id FROM conversations WHERE account_id IN (
        SELECT account_id FROM profiles WHERE user_id = auth.uid()
      )
    )
  );

GRANT DELETE ON contacts TO authenticated;
GRANT DELETE ON conversations TO authenticated;
GRANT DELETE ON messages TO authenticated;
