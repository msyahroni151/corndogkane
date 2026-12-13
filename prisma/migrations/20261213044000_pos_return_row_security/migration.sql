ALTER TABLE sale_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_return_lines ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='corndog_runtime') THEN
  REVOKE UPDATE(quantity,total,"originalQuantity") ON sale_lines FROM corndog_runtime;
  REVOKE UPDATE ON sale_return_lines FROM corndog_runtime;
  CREATE POLICY sale_returns_runtime ON sale_returns FOR ALL TO corndog_runtime
    USING(EXISTS(SELECT 1 FROM users u WHERE u.id="requestedById"))
    WITH CHECK(EXISTS(SELECT 1 FROM users u WHERE u.id="requestedById"));
  CREATE POLICY sale_return_lines_runtime ON sale_return_lines FOR SELECT TO corndog_runtime
    USING(EXISTS(SELECT 1 FROM sale_returns r WHERE r.id="returnId"));
  CREATE POLICY sale_return_lines_insert ON sale_return_lines FOR INSERT TO corndog_runtime
    WITH CHECK(EXISTS(SELECT 1 FROM sale_returns r WHERE r.id="returnId" AND r.status='PENDING'));
 END IF;
END $$;

-- The runtime cannot UPDATE sale_lines. This procedure only applies the lines of
-- one pending, existing POS return, after checking the real active reviewer's role.
CREATE FUNCTION apply_pos_return_lines(return_id TEXT, actor_id TEXT, decision_notes TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE request_row public.sale_returns%ROWTYPE; current_line RECORD;
BEGIN
 IF NOT EXISTS(
  SELECT 1 FROM public.users u JOIN public.access_roles r ON r.id=u."roleId"
  WHERE u.id=actor_id AND u.active AND r.active AND (
   r."systemKey" IN ('OWNER','SUPERADMIN') OR regexp_replace(upper(trim(r.name)),'\s+','','g')='SUPERADMIN'
   OR upper(trim(r.name))='ADMIN OPERASIONAL MALAM'
  )
 ) THEN RAISE EXCEPTION 'Reviewer is not an authorized active administrator'; END IF;
 SELECT * INTO request_row FROM public.sale_returns WHERE id=return_id FOR UPDATE;
 IF NOT FOUND OR request_row.status<>'PENDING' THEN RAISE EXCEPTION 'Return is no longer pending'; END IF;
 IF length(trim(decision_notes))<5 OR length(decision_notes)>2000 THEN RAISE EXCEPTION 'Decision notes are required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sale_transactions s WHERE s.id=request_row."saleId" AND s.source='POS')
  OR EXISTS(SELECT 1 FROM public.sale_lines l WHERE l."saleId"=request_row."saleId" AND l."stockApplied")
 THEN RAISE EXCEPTION 'Only untracked POS transactions may be returned'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.sale_return_lines WHERE "returnId"=return_id)
  OR request_row.amount<>(SELECT SUM(amount) FROM public.sale_return_lines WHERE "returnId"=return_id)
  OR EXISTS(SELECT 1 FROM public.sale_return_lines rl JOIN public.sale_lines l ON l.id=rl."saleLineId" WHERE rl."returnId"=return_id AND l."saleId"<>request_row."saleId")
 THEN RAISE EXCEPTION 'Return amount does not match its lines'; END IF;
 FOR current_line IN
  SELECT l.id,l.quantity,l.total,l."originalQuantity",l."unitPrice",rl.quantity requested,rl.amount
  FROM public.sale_return_lines rl JOIN public.sale_lines l ON l.id=rl."saleLineId"
  WHERE rl."returnId"=return_id AND l."saleId"=request_row."saleId" FOR UPDATE OF l
 LOOP
  IF current_line.requested<1 OR current_line.requested>current_line.quantity
   OR current_line.amount<>current_line.requested*current_line."unitPrice"
  THEN RAISE EXCEPTION 'Requested quantity exceeds remaining quantity'; END IF;
  UPDATE public.sale_lines SET "originalQuantity"=COALESCE(current_line."originalQuantity",current_line.quantity),
   quantity=current_line.quantity-current_line.requested,total=current_line.total-current_line.amount
  WHERE id=current_line.id;
 END LOOP;
 UPDATE public.sale_returns SET status='APPROVED',"reviewedById"=actor_id,"reviewedAt"=CURRENT_TIMESTAMP,"decisionNotes"=trim(decision_notes) WHERE id=return_id;
END $$;
REVOKE ALL ON FUNCTION apply_pos_return_lines(TEXT,TEXT,TEXT) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='corndog_runtime') THEN
  GRANT EXECUTE ON FUNCTION apply_pos_return_lines(TEXT,TEXT,TEXT) TO corndog_runtime;
 END IF;
END $$;
