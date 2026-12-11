-- A center user may operate one assigned active lane. Keeping the assignment
-- separate from users preserves center-level roles and makes reassignment auditable.
CREATE TABLE center_user_lane_assignments (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    lane_id UUID NOT NULL REFERENCES lanes(id),
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_center_user_lane_assignments_lane ON center_user_lane_assignments(lane_id);
