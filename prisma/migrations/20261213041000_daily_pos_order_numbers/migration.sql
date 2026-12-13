WITH codes AS (
 SELECT id,upper(trim("nameCode")) code,COUNT(*) OVER(PARTITION BY upper(trim("nameCode"))) copies FROM outlets
), numbered AS (
 SELECT s.id,s."outletId",s.date,
  CASE WHEN c.code ~ '^[A-Z0-9]{2,8}$' AND c.copies=1 THEN c.code ELSE upper(c.id) END token,
  ROW_NUMBER() OVER(PARTITION BY s."outletId",s.date ORDER BY s."createdAt",s.id) n
 FROM sale_transactions s JOIN codes c ON c.id=s."outletId"
 WHERE s."orderNumber" ~ '^PSN-[0-9]+$'
)
UPDATE sale_transactions s SET "orderNumber"='PSN-'||n.token||'-'||to_char(n.date,'DDMMYY')||'-'||lpad(n.n::text,GREATEST(3,length(n.n::text)),'0')
FROM numbered n WHERE n.id=s.id;
