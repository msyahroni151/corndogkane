CREATE OR REPLACE FUNCTION public.sync_automatic_settlement(op public.outlet_operations) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE prev public.settlement_reviews%ROWTYPE; expected BIGINT; shortage BIGINT; paid BIGINT; version TEXT;
BEGIN
 PERFORM id FROM public.employees WHERE id IN (op."crewId", (SELECT "employeeId" FROM public.settlement_reviews WHERE "operationId"=op.id AND status='APPROVED' ORDER BY "createdAt" DESC,id DESC LIMIT 1)) ORDER BY id FOR UPDATE;
 SELECT * INTO prev FROM public.settlement_reviews WHERE "operationId"=op.id AND status='APPROVED' ORDER BY "createdAt" DESC,id DESC LIMIT 1;
 IF prev.id IS NOT NULL AND NOT prev.automatic THEN RETURN; END IF;
 expected := op."totalGross"::bigint-op.qris-op.gofood-op.grabfood-op.shopeefood-coalesce(op."expenseAmount",0);
 IF prev.id IS NOT NULL THEN
  SELECT coalesce((SELECT sum(amount) FROM public.settlement_deductions WHERE "reviewId"=prev.id),0)+coalesce((SELECT sum(amount) FROM public.manual_settlement_payments WHERE "reviewId"=prev.id),0) INTO paid;
  IF paid>0 AND (prev."employeeId"<>op."crewId" OR prev.date<>op.date OR prev."expectedCash"<>expected OR op."cashReceived" IS NULL OR prev."receivedCash"<>op."cashReceived" OR op."salesPending") THEN
   RAISE EXCEPTION 'Selisih sudah memiliki pembayaran. CASH, REAL, crew dan tanggal tidak dapat diubah.';
  END IF;
 END IF;
 version := to_char(op."updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 IF op.date < DATE '2026-11-16' OR op."salesPending" OR op."cashReceived" IS NULL THEN
  IF prev.id IS NOT NULL THEN
   UPDATE public.settlement_reviews SET status='REJECTED',amount=0,"sourceVersion"=version WHERE id=prev.id;
  END IF;
  RETURN;
 END IF;
 shortage := greatest(0,expected-coalesce(op."cashReceived",expected));
 IF expected NOT BETWEEN -2147483648 AND 2147483647 OR shortage>2147483647 THEN RAISE EXCEPTION 'Nominal selisih di luar batas.'; END IF;
 version := to_char(op."updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 IF shortage=0 AND prev.id IS NULL THEN RETURN; END IF;
 INSERT INTO public.settlement_reviews(id,"operationId","employeeId","employeeName","outletName",date,"expectedCash","receivedCash",amount,"sourceVersion",status,notes,"createdById",automatic)
 VALUES ('AUTOSET-'||op.id,op.id,op."crewId",op."crewName",op."outletName",op.date,expected,coalesce(op."cashReceived",0),shortage,version,'APPROVED','Selisih minus otomatis disetujui mulai 16 November 2026.',op."updatedById",true)
 ON CONFLICT(id) DO UPDATE SET "employeeId"=EXCLUDED."employeeId","employeeName"=EXCLUDED."employeeName","outletName"=EXCLUDED."outletName",date=EXCLUDED.date,"expectedCash"=EXCLUDED."expectedCash","receivedCash"=EXCLUDED."receivedCash",amount=EXCLUDED.amount,"sourceVersion"=EXCLUDED."sourceVersion",status=EXCLUDED.status;
END $$;

-- Automatic reviews may be suspended while the recap is incomplete, then reinstated.
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('corndog_runtime','corndog_demo_app') LOOP
  EXECUTE format('ALTER POLICY %I ON public.settlement_reviews USING (automatic) WITH CHECK (automatic)', 'automatic_review_update_'||r);
 END LOOP;
END $$;
