-- New lines in the activity feed. They are used from the next migration on, because Postgres
-- does not allow a new value in the same transaction that adds it.

alter type public.activity_action add value 'expense_restored';
alter type public.activity_action add value 'settlement_restored';
alter type public.activity_action add value 'expenses_imported';
alter type public.activity_action add value 'repeat_started';
alter type public.activity_action add value 'repeat_stopped';
alter type public.activity_action add value 'reminder_sent';
