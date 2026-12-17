-- The authenticated CRM staff selector reads through the server's service-role
-- client. The foundation migration revoked that role's table privileges.
-- Keep authenticated users limited to their own active profile by the existing
-- RLS policy; expose the staff directory only through the authorized API.
grant select on table public.staff_profiles to service_role;
