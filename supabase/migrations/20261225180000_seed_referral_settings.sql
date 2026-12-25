-- Ensure referral settings always have a safe, disabled default row.
-- The administrator must explicitly enable the program before claims are accepted.
insert into public.reward_referral_settings (id, inviter_points, invitee_points, active)
values (true, 100, 100, false)
on conflict (id) do nothing;
