UPDATE `tasks_v2`
SET `status` = CASE upper(COALESCE(`status`, 'INBOX'))
  WHEN 'TODO' THEN 'INBOX'
  WHEN 'PENDING' THEN 'INBOX'
  WHEN 'NEW' THEN 'INBOX'
  WHEN 'COMPLETED' THEN 'DONE'
  WHEN 'COMPLETE' THEN 'DONE'
  WHEN 'IN PROGRESS' THEN 'IN_PROGRESS'
  WHEN 'CANCELED' THEN 'CANCELLED'
  ELSE upper(COALESCE(`status`, 'INBOX'))
END;
--> statement-breakpoint
UPDATE `tasks_v2`
SET `priority` = CASE lower(COALESCE(`priority`, 'medium'))
  WHEN 'normal' THEN 'medium'
  WHEN 'critical' THEN 'urgent'
  ELSE lower(COALESCE(`priority`, 'medium'))
END;
