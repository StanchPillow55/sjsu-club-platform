-- 008: server-only functions and member records
--
-- Supabase grants EXECUTE on new functions and UPDATE on new tables to anon and
-- authenticated by default. These functions and this table are for trusted server
-- code only: Edge Functions (service role), triggers and the SECURITY DEFINER
-- functions in 003, which run as their owner and keep working.
begin;

revoke execute on function
  public.log_audit(public.audit_action, text, uuid, jsonb, jsonb),
  public.recalculate_membership(uuid),
  public.merge_guest_attendance_into_user(uuid)
from public, anon, authenticated;

grant execute on function
  public.log_audit(public.audit_action, text, uuid, jsonb, jsonb),
  public.recalculate_membership(uuid),
  public.merge_guest_attendance_into_user(uuid)
to service_role;

-- Members and approvals change through register-member, approve-member and
-- reject-member. The grant and the policy each block direct updates on their own.
revoke update on public.users from public, anon, authenticated;
drop policy if exists users_update on public.users;
create policy users_update on public.users for update using (false) with check (false);

commit;
