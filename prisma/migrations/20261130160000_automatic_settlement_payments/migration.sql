ALTER TABLE "settlement_reviews" ADD COLUMN "automatic" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "manual_settlement_payments" (
 "id" TEXT PRIMARY KEY, "postingKey" VARCHAR(36) NOT NULL UNIQUE,
 "reviewId" TEXT NOT NULL REFERENCES "settlement_reviews"("id") ON DELETE RESTRICT,
 "amount" INTEGER NOT NULL CHECK ("amount" > 0), "date" DATE NOT NULL,
 "notes" VARCHAR(500) NOT NULL,
 "createdById" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "manual_settlement_payments_reviewId_idx" ON "manual_settlement_payments"("reviewId");
ALTER TABLE "manual_settlement_payments" ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('corndog_runtime','corndog_demo_app') LOOP
  EXECUTE format('GRANT SELECT, INSERT ON public.manual_settlement_payments TO %I',r);
  EXECUTE format('CREATE POLICY %I ON public.manual_settlement_payments FOR ALL TO %I USING (true) WITH CHECK (true)', 'server_'||r,r);
 END LOOP;
END $$;

-- One stable automatic review per operational recap; corrections cannot erase repayments.
CREATE FUNCTION public.sync_automatic_settlement(op public.outlet_operations) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE prev public.settlement_reviews%ROWTYPE; expected BIGINT; shortage BIGINT; paid BIGINT; version TEXT;
BEGIN
 PERFORM id FROM public.employees WHERE id IN (op."crewId", (SELECT "employeeId" FROM public.settlement_reviews WHERE "operationId"=op.id AND status='APPROVED' ORDER BY "createdAt" DESC,id DESC LIMIT 1)) ORDER BY id FOR UPDATE;
 SELECT * INTO prev FROM public.settlement_reviews WHERE "operationId"=op.id AND status='APPROVED' ORDER BY "createdAt" DESC,id DESC LIMIT 1;
 IF prev.id IS NOT NULL AND NOT prev.automatic THEN RETURN; END IF;
 expected := op."totalGross"::bigint-op.qris-op.gofood-op.grabfood-op.shopeefood-coalesce(op."expenseAmount",0);
 IF prev.id IS NOT NULL THEN
  SELECT coalesce((SELECT sum(amount) FROM public.settlement_deductions WHERE "reviewId"=prev.id),0)+coalesce((SELECT sum(amount) FROM public.manual_settlement_payments WHERE "reviewId"=prev.id),0) INTO paid;
  IF paid>0 AND (prev."employeeId"<>op."crewId" OR prev.date<>op.date OR prev."expectedCash"<>expected OR op."cashReceived" IS NULL OR prev."receivedCash"<>op."cashReceived") THEN
   RAISE EXCEPTION 'Selisih sudah memiliki pembayaran. CASH, REAL, crew dan tanggal tidak dapat diubah.';
  END IF;
 END IF;
 IF op.date < DATE '2026-11-16' OR op."salesPending" THEN RETURN; END IF;
 shortage := greatest(0,expected-coalesce(op."cashReceived",expected));
 IF expected NOT BETWEEN -2147483648 AND 2147483647 OR shortage>2147483647 THEN RAISE EXCEPTION 'Nominal selisih di luar batas.'; END IF;
 version := to_char(op."updatedAt",'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 IF shortage=0 AND prev.id IS NULL THEN RETURN; END IF;
 INSERT INTO public.settlement_reviews(id,"operationId","employeeId","employeeName","outletName",date,"expectedCash","receivedCash",amount,"sourceVersion",status,notes,"createdById",automatic)
 VALUES ('AUTOSET-'||op.id,op.id,op."crewId",op."crewName",op."outletName",op.date,expected,coalesce(op."cashReceived",0),shortage,version,'APPROVED','Selisih minus otomatis disetujui mulai 16 November 2026.',op."updatedById",true)
 ON CONFLICT(id) DO UPDATE SET "employeeId"=EXCLUDED."employeeId","employeeName"=EXCLUDED."employeeName","outletName"=EXCLUDED."outletName",date=EXCLUDED.date,"expectedCash"=EXCLUDED."expectedCash","receivedCash"=EXCLUDED."receivedCash",amount=EXCLUDED.amount,"sourceVersion"=EXCLUDED."sourceVersion",status=EXCLUDED.status;
END $$;
CREATE FUNCTION public.auto_settlement_after_recap() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $$
BEGIN PERFORM public.sync_automatic_settlement(NEW); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.sync_automatic_settlement(public.outlet_operations) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auto_settlement_after_recap() FROM PUBLIC;
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('corndog_runtime','corndog_demo_app') LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION public.sync_automatic_settlement(public.outlet_operations), public.auto_settlement_after_recap() TO %I',r);
 END LOOP;
END $$;
CREATE TRIGGER auto_settlement_after_recap AFTER INSERT OR UPDATE ON public.outlet_operations FOR EACH ROW EXECUTE FUNCTION public.auto_settlement_after_recap();
SELECT public.sync_automatic_settlement(o) FROM public.outlet_operations o WHERE o.date>=DATE '2026-11-16' AND o."cashReceived" IS NOT NULL AND NOT o."salesPending";
