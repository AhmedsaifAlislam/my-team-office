-- Preserve movement history while clearing duplicate active destination claims.
-- Keep the oldest active request for each destination; mark later duplicates failed.
WITH ranked_active_destinations AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY target_zone, destination_x, destination_y
      ORDER BY created_at ASC, id ASC
    ) AS slot_rank
  FROM office_movements_v2
  WHERE status IN ('queued', 'moving')
)
UPDATE office_movements_v2
SET
  status = 'failed',
  failure_code = 'slot_reservation_conflict',
  failure_message = 'Movement was stopped because this destination was already reserved by another active agent.',
  arrived_at = NULL,
  cancelled_at = NULL
WHERE id IN (
  SELECT id FROM ranked_active_destinations WHERE slot_rank > 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_office_movements_active_destination`
ON `office_movements_v2` (`target_zone`, `destination_x`, `destination_y`)
WHERE `status` IN ('queued', 'moving');
