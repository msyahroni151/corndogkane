import { hasAction } from "@/lib/permission-actions";
import { boundedJsonText, RequestBodyError } from "@/lib/request-body";
import { sameOrigin } from "@/lib/request-origin";
import { hasPermission } from "@/lib/permissions";
import { currentUser } from "@/lib/auth";
import { getPrisma } from "@/lib/db";
import { parseCivilDate } from "@/lib/placements";
import { leaderHomeAreaName } from "@/lib/leader-home-area";
import { isWorkingSchedule } from "@/lib/schedules";
import {
  isShareArea,
  resolveShareHomeAreas,
  shareWeekStart,
  type ShareScheduleData,
} from "@/lib/share-schedule";
class ScheduleInputError extends Error {}
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user)
    return Response.json({ error: "Sesi berakhir. Silakan masuk kembali." }, { status: 401 });
  if (!hasPermission(user, "jadwal"))
    return Response.json({ error: "Anda tidak memiliki akses jadwal." }, { status: 403 });
  if (!hasAction(user, "jadwal", "export"))
    return Response.json({ error: "Izin aksi ditolak." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  let from: Date, to: Date;
  try {
    from = parseCivilDate(params.get("from") || "");
    to = parseCivilDate(params.get("to") || "");
    if (to < from || to.getTime() - from.getTime() > 30 * 86400000) throw Error();
  } catch {
    return Response.json(
      { error: "Pilih tanggal mulai dan akhir yang valid, maksimal 31 hari." },
      { status: 400 },
    );
  }
  const db = getPrisma();
  const [areas, outlets, rows, areaNotes] = await Promise.all([
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, active: true } }),
    db.outlet.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, areaId: true, active: true },
    }),
    db.schedule.findMany({
      where: {
        date: {
          gte: shareWeekStart(from),
          lte: new Date(shareWeekStart(to).getTime() + 6 * 86400000),
        },
        role: { in: ["REGULER", "BACKUP"] },
      },
      orderBy: [{ date: "asc" }, { employeeName: "asc" }],
      select: {
        id: true,
        employeeId: true,
        trainingMode: true,
        trainingLeader: {select:{employeeCode:true,fullName:true}},
        employeeName: true,
        date: true,
        role: true,
        status: true,
        outletId: true,
        outletName: true,
        areaName: true,
        employee: { select: { employeeCode: true } },
        startMinutes: true,
        endMinutes: true,
        placement: { select: { areaId: true } },
      },
    }),
    db.scheduleAreaNote.findMany({
      where: { startDate: from, endDate: to },
      select: { areaId: true, note: true, updatedAt: true },
    }),
  ]);
  const referencedOutlets = new Set(
    rows.filter((row) => row.date >= from && row.date <= to).map((row) => row.outletId),
  );
  const shareAreas = areas.filter(isShareArea);
  const activeAreas = new Set(shareAreas.map((a) => a.id));
  const areasByName = new Map(areas.map((area) => [area.name.trim().toUpperCase(), area]));
  const visibleOutlets = outlets.filter(
    (o) => activeAreas.has(o.areaId) && (o.active || referencedOutlets.has(o.id)),
  );
  const data: ShareScheduleData = {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    areas: shareAreas,
    outlets: visibleOutlets.map((o) => ({ id: o.id, name: o.name, areaId: o.areaId })),
    areaNotes: areaNotes
      .filter((n) => activeAreas.has(n.areaId))
      .map((n) => ({
        areaId: n.areaId,
        note: n.note,
        version: n.updatedAt.toISOString(),
      })),
    rows: rows.map((r) => {
      const leaderArea = areasByName.get(leaderHomeAreaName(r.employee.employeeCode) ?? "");
      return {
        id: r.id,
        employeeId: r.employeeId,
        name: r.employeeName,
        date: r.date.toISOString().slice(0, 10),
        role: r.role,
        trainingMode:r.trainingMode,
        trainingLeaderName:r.trainingLeader?.employeeCode || r.trainingLeader?.fullName,
        status: r.status,
        outletId: r.outletId,
        outletName: r.outletName,
        homeAreaId: leaderArea?.id ?? r.placement.areaId,
        homeAreaName: leaderArea?.name ?? r.areaName,
        startMinutes: r.startMinutes,
        endMinutes: r.endMinutes,
      };
    }),
  };
  const visibleOutletIds = new Set(visibleOutlets.map((outlet) => outlet.id));
  data.rows = resolveShareHomeAreas({ ...data, outlets }).filter(
    (row) =>
      row.date >= data.from &&
      row.date <= data.to &&
      (row.outletId && isWorkingSchedule(row.status)
        ? visibleOutletIds.has(row.outletId)
        : !!row.homeAreaId && activeAreas.has(row.homeAreaId)),
  );
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Silakan login kembali." }, { status: 401 });
  if (!hasPermission(user, "jadwal") || !sameOrigin(request))
    return Response.json({ error: "Permintaan tidak diizinkan." }, { status: 403 });
  if (!hasAction(user, "jadwal", "edit"))
    return Response.json({ error: "Izin aksi ditolak." }, { status: 403 });
  try {
    const raw = await boundedJsonText(request, 100000);
    if (raw.length > 100000) throw new ScheduleInputError("Data terlalu besar.");
    const body = JSON.parse(raw),
      from = parseCivilDate(body.from),
      to = parseCivilDate(body.to);
    if (to < from || to.getTime() - from.getTime() > 30 * 86400000)
      throw new ScheduleInputError("Periode maksimal 31 hari.");
    if (!Array.isArray(body.notes) || !body.notes.length || body.notes.length > 100)
      throw new ScheduleInputError("Pilih catatan area yang akan disimpan.");
    const notes = body.notes.map((n: { areaId: string; note: string; version: string | null }) => {
      if (
        typeof n.areaId !== "string" ||
        typeof n.note !== "string" ||
        n.note.length > 500 ||
        (n.version !== null && typeof n.version !== "string")
      )
        throw new ScheduleInputError("Catatan area tidak valid.");
      return { areaId: n.areaId, note: n.note.trim(), version: n.version };
    });
    if (new Set(notes.map((n: { areaId: string }) => n.areaId)).size !== notes.length)
      throw new ScheduleInputError("Area tidak boleh berulang.");
    const saved = await getPrisma().$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"schedule-area-notes"}))`;
        const result = [];
        for (const n of notes) {
          if (!(await tx.area.findUnique({ where: { id: n.areaId }, select: { id: true } })))
            throw new ScheduleInputError("Area tidak ditemukan.");
          const key = { areaId: n.areaId, startDate: from, endDate: to },
            old = await tx.scheduleAreaNote.findUnique({
              where: { areaId_startDate_endDate: key },
            });
          if ((old?.updatedAt.toISOString() || null) !== n.version)
            throw new ScheduleInputError(
              "Catatan berubah oleh pengguna lain. Tampilkan jadwal kembali sebelum menyimpan.",
            );
          const row = old
            ? await tx.scheduleAreaNote.update({
                where: { id: old.id },
                data: { note: n.note, updatedById: user.id },
              })
            : await tx.scheduleAreaNote.create({
                data: { ...key, note: n.note, updatedById: user.id },
              });
          result.push({ areaId: row.areaId, note: row.note, version: row.updatedAt.toISOString() });
        }
        return result;
      },
      { timeout: 20000 },
    );
    return Response.json({ notes: saved });
  } catch (e) {
    if (e instanceof RequestBodyError)
      return Response.json({ error: e.message }, { status: e.status });
    return Response.json(
      {
        error:
          e instanceof ScheduleInputError ? e.message : "Catatan belum tersimpan. Coba kembali.",
      },
      { status: 400 },
    );
  }
}
