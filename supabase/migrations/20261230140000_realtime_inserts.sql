-- The app only listens for new lines in the activity feed. When a line is deleted, the server
-- can no longer check who may hear about it, and would tell every listener that it happened.
alter publication supabase_realtime set (publish = 'insert');
