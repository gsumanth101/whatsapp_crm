-- ============================================================
-- 047_notifications_delete_policy.sql
-- Allow users to delete their own notifications.
-- ============================================================

DROP POLICY IF EXISTS notifications_delete ON notifications;

CREATE POLICY notifications_delete ON notifications FOR DELETE
  USING (auth.uid() = user_id);

GRANT DELETE ON notifications TO authenticated;
