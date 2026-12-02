-- Rename the employee title only. Operational BACKUP roles and payroll amounts are retained.
UPDATE public.employees SET position='LEADER CREW',"updatedAt"=CURRENT_TIMESTAMP
WHERE regexp_replace(upper(trim(position)),'\s+',' ','g')='CREW BACKUP';
