DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'weekly_expense_entries_chop_owed_nonnegative'
  ) THEN
    ALTER TABLE weekly_expense_entries
      ADD CONSTRAINT weekly_expense_entries_chop_owed_nonnegative
      CHECK (chop_owed >= 0);
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION weekly_expense_daily_totals(
  p_workspace_id uuid,
  p_week_start date
)
RETURNS TABLE (
  day_index integer,
  weight_g numeric(14, 4),
  amount_paid numeric(14, 2),
  chop_owed numeric(14, 2),
  tips numeric(14, 2),
  others numeric(14, 2)
)
LANGUAGE sql
STABLE
AS $$
  WITH record_totals AS (
    SELECT
      r.record_id,
      r.category_code,
      r.happened_at,
      COALESCE(rw.weight_lbs, 0)::numeric AS weight_lbs,
      COALESCE(rp.price_per_pound, 0)::numeric AS price_per_pound,
      COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code = 'chops_given'), 0) AS chops_given,
      COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code = 'chops_repaid'), 0) AS chops_repaid,
      COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code = 'chop_paid_back'), 0) AS chop_paid_back,
      COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code = 'amount_allowed'), 0) AS amount_allowed,
      COALESCE(SUM(ra.amount) FILTER (WHERE ra.amount_type_code = 'other_amount'), 0) AS other_amount
    FROM records r
    LEFT JOIN record_weights rw ON rw.record_id = r.record_id
    LEFT JOIN record_prices rp ON rp.record_id = r.record_id
    LEFT JOIN record_amounts ra ON ra.record_id = r.record_id
    WHERE r.workspace_id = p_workspace_id
      AND r.happened_at >= (p_week_start::timestamp AT TIME ZONE 'UTC')
      AND r.happened_at < ((p_week_start + 7)::timestamp AT TIME ZONE 'UTC')
    GROUP BY r.record_id, r.category_code, r.happened_at, rw.weight_lbs, rp.price_per_pound
  ),
  daily AS (
    SELECT
      FLOOR(
        EXTRACT(EPOCH FROM ((happened_at AT TIME ZONE 'UTC') - p_week_start::timestamp)) / 86400
      )::int AS day_index,
      category_code,
      weight_lbs,
      price_per_pound,
      chops_given,
      chops_repaid,
      chop_paid_back,
      amount_allowed,
      other_amount
    FROM record_totals
  )
  SELECT
    day_index,
    ROUND(
      COALESCE(SUM(CASE WHEN category_code = 'payout' THEN weight_lbs * 453.592 ELSE 0 END), 0),
      4
    )::numeric(14, 4) AS weight_g,
    FLOOR(
      COALESCE(SUM(CASE WHEN category_code = 'payout' THEN weight_lbs * price_per_pound / 8 ELSE 0 END), 0)
    )::numeric(14, 2) AS amount_paid,
    GREATEST(
      ROUND(
        COALESCE(SUM(chops_given - chops_repaid - chop_paid_back), 0),
        2
      ),
      0
    )::numeric(14, 2) AS chop_owed,
    ROUND(COALESCE(SUM(amount_allowed), 0), 2)::numeric(14, 2) AS tips,
    ROUND(COALESCE(SUM(other_amount), 0), 2)::numeric(14, 2) AS others
  FROM daily
  GROUP BY day_index
  ORDER BY day_index
$$;
