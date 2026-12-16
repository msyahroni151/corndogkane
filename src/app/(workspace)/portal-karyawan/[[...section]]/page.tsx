import { captureStatus } from "@/lib/lateness-review";
import { SortableTable } from "@/components/sortable-table";
import { canPreviewEmployeePortal } from "@/lib/portal-preview-access";
import "@/components/employee-portal.css";
import { PortalEstimateCard, PortalPayOverview } from "@/components/portal-pay-overview";
import { loadPortalPayEstimate } from "@/lib/portal-pay-estimate";
import { usesPhotoAttendance, choosesAttendanceOutlet } from "@/lib/photo-attendance";
import { outletHoursForDate } from "@/lib/outlet-settings";
import { AttendanceGps } from "@/components/attendance-gps";
import { PortalPhotoAttendance } from "@/components/portal-photo-attendance";
import { isWorkingSchedule } from "@/lib/schedules";
import SearchForm from "next/form";
import Link from "next/link";
import Image from "next/image";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getPrisma } from "@/lib/db";
import { todayWib, displayDate } from "@/lib/placements";
import { rupiah, moneyStatuses } from "@/lib/money";
import { bonusStartDate } from "@/lib/bonus-period";
import { portalTabs, portalStatuses, leaveKinds, clock, portalWindow } from "@/lib/employee-portal";
import { attendanceLabels, attendanceSummary } from "@/lib/attendance";
import { UiIcon, type IconName } from "@/components/ui-icon";
import {
  PortalLoanForm,
  PortalLeaveForm,
  PortalCancel,
  PortalReview,
} from "@/components/portal-forms";
import { PortalCamera } from "@/components/portal-camera";
function Stat({
  label,
  value,
  note,
  icon,
}: {
  label: string;
  value: string;
  note: string;
  icon: IconName;
}) {
  return (
    <div className="panel portal-stat p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs uppercase text-slate-500">{label}</p>
        <span className="rounded-xl bg-emerald-50 p-2 text-emerald-700">
          <UiIcon name={icon} />
        </span>
      </div>
      <p className="mt-4 break-words text-lg font-bold sm:text-xl">{value}</p>
      <p className="mt-2 text-xs text-slate-500">{note}</p>
    </div>
  );
}
function Table({
  heads,
  rows,
  empty,
  paginated = true,
  paginationKey,
}: {
  heads: string[];
  rows: React.ReactNode[][];
  empty: string;
  paginated?: boolean;
  paginationKey?: string;
}) {
  const TableView = paginated ? SortableTable : "table";
  return (
    <div className="panel portal-records overflow-hidden">
      <div className="portal-table-scroll">
        <TableView key={paginationKey} className="portal-table w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              {heads.map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={JSON.stringify([i, row.filter(cell => typeof cell === "string" || typeof cell === "number")])} className="border-t border-slate-100">
                {row.map((cell, j) => (
                  <td key={j} data-label={heads[j]} className="px-4 py-4 align-top"><div className="portal-cell">
                    {cell}
                  </div></td>
                ))}
              </tr>
            ))}
          </tbody>
        </TableView>
      </div>
      {!rows.length && <div className="portal-empty"><span><UiIcon name="receipt" size={24} /></span><p>{empty}</p></div>}
    </div>
  );
}
function Badge({ status }: { status: string }) {
  return (
    <span
      className={`portal-badge portal-badge--${status.toLowerCase()}`}
    >
      {portalStatuses[status] || status}
    </span>
  );
}
function PhotoLink({ type, id, label }: { type: string; id: string; label: string }) {
  return (
    <a
      href={`/api/portal/photo/${type}/${encodeURIComponent(id)}`}
      target="_blank"
      rel="noreferrer"
      className="portal-proof-link"
    >
      {label}
    </a>
  );
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<{ employee?: string; month?: string; payPeriod?: string; historyPage?: string }>;
}) {
  const user = await requireUser(),
    section = (await params).section || [],
    tab = section[0] || "",
    query = await searchParams;
  if (section.length > 1 || (!portalTabs.some((t) => t.key === tab) && tab !== "persetujuan"))
    notFound();
  const canReview = hasPermission(user, "portal-review"),
    canPreview = canPreviewEmployeePortal(user);
  const reviewingRequests = canReview && !(canPreview && query.employee);
  if (tab === "persetujuan" ? !canReview && !hasPermission(user, "portal-karyawan") : !hasPermission(user, "portal-karyawan"))
    return <div className="panel p-6">Anda tidak memiliki akses ke bagian ini.</div>;
  const db = getPrisma(),
    today = todayWib();
  const employeeId = canPreview && query.employee ? query.employee : user.employeeId;
  const [choices, employee] = await Promise.all([
    canPreview
      ? db.employee.findMany({
          where: { active: true },
          select: { id: true, fullName: true, employeeCode: true },
          orderBy: { fullName: "asc" },
        })
      : Promise.resolve([]),
    employeeId
      ? db.employee.findUnique({
          where: { id: employeeId },
          select: {
            id: true,
            fullName: true,
            employeeCode: true,
            department: true,
            position: true,
            baseSalary: true,
            salaryBasis: true,
            employeeType: true,
            isTrainee: true,
            active: true,
          },
        })
      : Promise.resolve(null),
  ]);
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(query.month || "") ? query.month! : today.slice(0, 7);
  const preview = !!employee && employee.id !== user.employeeId;
  const selectedQuery = preview ? `?employee=${encodeURIComponent(employee.id)}` : "";
  const link = (key: string) => "/portal-karyawan" + (key ? "/" + key : "") + selectedQuery;
  const pageDetails: Record<string, [string, string]> = {
    "": ["Ringkasan hari ini", "Jadwal, estimasi gaji, dan pengajuan Anda dalam satu tempat."],
    gaji: ["Gaji saya", "Pantau estimasi periode berjalan dan lihat slip gaji yang sudah dibayar."],
    bonus: ["Bonus saya", "Lihat saldo bonus, bonus yang diperoleh, dan riwayat pembayarannya."],
    kasbon: ["Kasbon saya", "Ajukan kebutuhan dana dan pantau sisa kasbon beserta pembayarannya."],
    jadwal: ["Jadwal saya", "Lihat lokasi bertugas, jam kerja, dan hari libur pada periode pilihan."],
    absensi: ["Absensi saya", "Catat masuk dan pulang, lalu periksa riwayat kehadiran Anda."],
    cuti: ["Cuti & izin", "Ajukan hari tidak masuk dan pantau keputusan pengajuan Anda."],
  };
  const intro = pageDetails[tab] && <div className="portal-page-intro"><h2>{pageDetails[tab][0]}</h2>{tab !== "jadwal" && <p>{pageDetails[tab][1]}</p>}</div>;
  const header = (
    <>
      <div className="panel portal-identity flex flex-wrap items-center justify-between gap-5">
        <div className="portal-person"><span className="portal-avatar" aria-hidden="true">{(employee?.employeeCode || employee?.fullName || "CK").slice(0, 2)}</span><div>
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            Corndog Kane - Portal Karyawan
          </p>
          <h2 className="mt-2 text-xl font-bold">
            {employee ? employee.fullName : "Layanan Mandiri Karyawan"}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {employee
              ? `${employee.employeeCode || employee.id} - ${employee.department} - ${employee.position}`
              : "Akses informasi pribadi dan pengajuan melalui akun karyawan Anda."}
          </p>
        </div></div>
        {employee?.active && !preview && tab !== "absensi" && (
          <Link href={link("absensi")} className="button-primary">
            Absen Sekarang
          </Link>
        )}
        {tab === "jadwal" && employee?.active && <SearchForm action="" prefetch={false} scroll={false} className="portal-identity-period flex flex-wrap items-end gap-2">
          {preview && <input type="hidden" name="employee" value={employee.id} />}
          <label className="field"><span className="text-xs">Periode jadwal / absensi</span><input type="month" name="month" defaultValue={month} required /></label>
          <button className="button-primary">Terapkan</button>
        </SearchForm>}
        {canPreview && (
          <SearchForm
            action=""
            prefetch={false}
            scroll={false}
            className="flex min-w-0 flex-wrap items-end gap-2"
          >
            <label className="field min-w-0">
              <span className="text-xs">Pratinjau data karyawan (admin)</span>
              <select
                name="employee"
                defaultValue={employee?.id || ""}
                className="max-w-full sm:max-w-80"
              >
                <option value="">Akun saya</option>
                {choices.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </label>
            <button className="button-secondary">Lihat</button>
          </SearchForm>
        )}
      </div>
      {employee?.active && !(tab === "persetujuan" && reviewingRequests) && <nav className="portal-nav" aria-label="Layanan karyawan">
        {[...portalTabs, { key: "persetujuan", label: "Persetujuan", icon: "shield" as const }].map(item => <Link key={item.key} href={link(item.key)} aria-current={tab === item.key ? "page" : undefined}><UiIcon name={item.icon} size={17} /><span>{item.label}</span></Link>)}
      </nav>}
      {preview && (
        <p className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
          Pratinjau {employee!.employeeCode || employee!.fullName} · Pengajuan dan absensi dilakukan melalui akun karyawan yang bersangkutan.
        </p>
      )}
    </>
  );
  if (tab === "persetujuan" && reviewingRequests) {
    const [faces, leaves, captures, photoCaptures] = await Promise.all([
      db.portalFace.findMany({
        where: { status: "PENDING" },
        select: {
          employeeId: true,
          employee: { select: { fullName: true } },
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 50,
      }),
      db.portalLeave.findMany({
        where: { status: "PENDING" },
        include: { employee: { select: { fullName: true } } },
        orderBy: { createdAt: "asc" },
        take: 50,
      }),
      db.portalCapture.findMany({
        where: { status: "PENDING" },
        select: {
          id: true,
          kind: true,
          capturedAt: true,
          distance: true,
          method: true,
          latitude: true,
          longitude: true,
          locationAccuracy: true,
          submissionNotes: true, reviewPurpose: true, lateEvidenceName: true,
          employee: { select: { fullName: true } },
          schedule: { select: { date: true, outletName: true, location: true } },
        },
        orderBy: { capturedAt: "asc" },
        take: 50,
      }),
      db.portalCapture.findMany({
        where: { method: "PHOTO" },
        select: { id: true, kind: true, status: true, reviewPurpose: true, lateEvidenceName: true, capturedAt: true, latitude: true, longitude: true, locationAccuracy: true,
          employee: { select: { fullName: true } }, schedule: { select: { outletName: true, location: true } } },
        orderBy: { capturedAt: "desc" }, take: 50,
      }),
    ]);
    return (
      <div className="employee-portal space-y-5">
        {header}
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            label="Pendaftaran wajah"
            value={String(faces.length)}
            note="Menunggu pemeriksaan identitas"
            icon="people"
          />
          <Stat
            label="Bukti absensi"
            value={String(captures.length)}
            note="Periksa wajah dan foto area kerja"
            icon="check"
          />
          <Stat
            label="Cuti & izin"
            value={String(leaves.length)}
            note="Menunggu keputusan admin"
            icon="calendar"
          />
        </div>
        <p className="text-sm text-slate-500">
          Menampilkan maksimal 50 pengajuan terlama per jenis. Pengajuan kasbon diproses oleh
          keuangan{" "}
          {hasPermission(user, "kasbon") ? (
            <Link href="/kasbon" className="portal-proof-link">
              melalui menu Kasbon
            </Link>
          ) : (
            "melalui menu Kasbon"
          )}
          .
        </p>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Pendaftaran Wajah</h2>
          {!faces.length && (
            <p className="panel p-5 text-sm text-slate-500">
              Tidak ada pendaftaran wajah yang menunggu.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {faces.map((f) => (
              <article key={f.employeeId} className="panel portal-activity space-y-4 p-5">
                <h3 className="font-bold">{f.employee.fullName}</h3>
                <p className="text-xs text-slate-500">
                  Pastikan wajah sesuai identitas karyawan sebelum menyetujui.
                </p>
                <Image
                  unoptimized
                  src={`/api/portal/photo/face/${f.employeeId}`}
                  width={320}
                  height={240}
                  alt={`Pendaftaran wajah ${f.employee.fullName}`}
                  className="max-h-60 rounded-xl object-contain"
                />
                <PortalReview type="FACE" id={f.employeeId} version={f.updatedAt.toISOString()} />
              </article>
            ))}
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Bukti Absensi</h2>
          {!captures.length && (
            <p className="panel p-5 text-sm text-slate-500">
              Tidak ada bukti absensi yang menunggu.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {captures.map((c) => (
              <article key={c.id} className="panel portal-activity space-y-4 p-5">
                <h3 className="font-bold">
                  {c.employee.fullName} - {c.kind === "IN" ? "Masuk" : "Pulang"}
                </h3>
                <p className="text-sm">
                  {c.schedule.outletName || c.schedule.location || "Lokasi belum diatur"} -{" "}
                  {displayDate(c.schedule.date)}
                </p>
                <p className="text-xs text-slate-500">
                  Waktu server: {c.capturedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}{" "}
                  WIB
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {(c.method === "PHOTO" ? ["cart"] : ["selfie", "cart"]).map((type) => (
                    <div key={type}>
                      <Image
                        unoptimized
                        src={`/api/portal/photo/${type}/${c.id}`}
                        width={320}
                        height={240}
                        alt={type === "selfie" ? "Bukti wajah" : "Bukti area kerja"}
                        className="w-full rounded-xl"
                      />
                      <PhotoLink type={type} id={c.id} label="Perbesar" />
                    </div>
                  ))}
                </div>
                {c.submissionNotes && <p className="whitespace-pre-wrap break-words text-sm">Catatan crew: {c.submissionNotes}</p>}
                <AttendanceGps latitude={c.latitude} longitude={c.longitude} accuracy={c.locationAccuracy} />
                {c.lateEvidenceName && <a href={`/api/portal/late-evidence/${c.id}`} className="text-sm text-emerald-700 underline">Lampiran bukti telat</a>}
                <PortalReview type="ATTENDANCE" id={c.id} lateness={c.reviewPurpose === "LATENESS"} />
              </article>
            ))}
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Riwayat Bukti Absensi Foto</h2>
          <Table heads={["Karyawan", "Lokasi kerja", "Waktu WIB", "Jenis", "Status", "Bukti", "Koordinat GPS"]} empty="Belum ada absensi foto."
            rows={photoCaptures.map(c => [c.employee.fullName, c.schedule.outletName || c.schedule.location || "Gudang",
              c.capturedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }), c.kind === "IN" ? "Masuk" : "Pulang",
              captureStatus(c),
              <PhotoLink key={c.id} type="cart" id={c.id} label="Lihat foto & GPS" />,
              <AttendanceGps key={c.id + "gps"} latitude={c.latitude} longitude={c.longitude} accuracy={c.locationAccuracy} />])} />
          <p className="text-xs text-slate-500">50 bukti terbaru. Keputusan HR dapat diperiksa melalui Detail pada menu Absensi.</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-bold">Pengajuan Cuti & Izin</h2>
          <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
            Persetujuan cuti/libur mengubah jadwal yang sudah ada menjadi LIBUR. Izin/sakit mencatat
            ketidakhadiran. Dampak terhadap gaji mengikuti aturan payroll yang berlaku; kuota cuti
            berbayar belum dikonfigurasi.
          </p>
          {!leaves.length && (
            <p className="panel p-5 text-sm text-slate-500">Tidak ada pengajuan yang menunggu.</p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {leaves.map((l) => (
              <article key={l.id} className="panel portal-activity space-y-4 p-5">
                <h3 className="font-bold">
                  {l.employee.fullName} - {leaveKinds[l.kind]}
                </h3>
                <p className="text-sm">
                  {displayDate(l.startDate)} - {displayDate(l.endDate)}
                </p>
                <p className="whitespace-pre-wrap text-sm text-slate-600">{l.reason}</p>
                <PortalReview type="LEAVE" id={l.id} />
              </article>
            ))}
          </div>
        </section>
      </div>
    );
  }
  if (!employee || !employee.active)
    return (
      <div className="employee-portal space-y-5">
        {header}
        <section className="panel space-y-3 p-6">
          <h2 className="font-bold">Akun belum terhubung ke karyawan aktif</h2>
          <p className="text-sm text-slate-500">
            Hubungkan akun melalui Role & Akun Login, lalu pilih role Portal Karyawan untuk akun
            layanan pribadi.{" "}
            {canPreview
              ? "Untuk meninjau tampilan, pilih karyawan pada pilihan di atas."
              : "Hubungi admin untuk mengaktifkan akses Anda."}
          </p>
          {canPreview && (
            <Link href="/role" className="button-secondary">
              Buka Role & Akun Login
            </Link>
          )}
        </section>
      </div>
    );
  if (tab === "bonus") {
    const asOf = new Date(today + "T00:00:00Z");
    const start = new Date(month + "-01T00:00:00Z"), end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const bonusWhere = { employeeId: employee.id, kind: { in: ["BONUS_EARNED", "BONUS_WITHDRAWAL"] as ("BONUS_EARNED" | "BONUS_WITHDRAWAL")[] }, date: { gte: bonusStartDate(), lte: asOf } };
    const periodWhere = { ...bonusWhere, date: { gte: start > bonusStartDate() ? start : bonusStartDate(), lt: end, lte: asOf } };
    const [totals, entries] = await Promise.all([
      db.moneyEntry.groupBy({ by: ["kind"], where: { ...bonusWhere, status: "APPROVED" }, _sum: { amount: true } }),
      db.moneyEntry.findMany({ where: periodWhere, orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }], select: { id: true, date: true, kind: true, amount: true, status: true, notes: true } }),
    ]);
    const earned = totals.find(row => row.kind === "BONUS_EARNED")?._sum.amount || 0;
    const paid = totals.find(row => row.kind === "BONUS_WITHDRAWAL")?._sum.amount || 0;
    const count = entries.length;
    return <div className="employee-portal space-y-5">
      {header}{intro}
      <section className="grid gap-3 sm:grid-cols-3" aria-label="Ringkasan bonus pribadi">
        <Stat label="Sisa bonus" value={rupiah(earned - paid)} note="Bonus tercatat yang belum dibayarkan" icon="gift" />
        <Stat label="Bonus diperoleh" value={rupiah(earned)} note="Total bonus disetujui sampai hari ini" icon="coins" />
        <Stat label="Bonus dibayarkan" value={rupiah(paid)} note="Pembayaran bonus langsung atau melalui payroll" icon="wallet" />
      </section>
      <p className="text-xs text-slate-500">Saldo bonus mengikuti catatan bonus sejak 1 November 2026. Pembayaran bonus melalui payroll sudah mengurangi saldo.</p>
      <section className="space-y-4" aria-label="Riwayat bonus pribadi">
        <SearchForm action="" prefetch={false} scroll={false} className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div><h2 className="font-bold">Riwayat bonus</h2><p className="mt-1 text-xs text-slate-500">{count} catatan pada bulan pilihan</p></div>
          <div className="flex max-w-full flex-wrap items-end gap-2">{preview && <input type="hidden" name="employee" value={employee.id} />}<label className="field"><span className="text-xs">Bulan bonus</span><input aria-label="Bulan bonus" type="month" name="month" defaultValue={month} required /></label><button className="button-secondary">Tampilkan</button></div>
        </SearchForm>
        <Table paginationKey={`${employee.id}:${month}:bonus`} heads={["Tanggal", "Jenis", "Nominal", "Status", "Keterangan"]} empty="Belum ada riwayat bonus pada bulan ini." rows={entries.map(entry => [displayDate(entry.date), entry.kind === "BONUS_EARNED" ? "Bonus omset" : "Pembayaran bonus", <strong key={entry.id} className={entry.kind === "BONUS_EARNED" ? "text-emerald-700" : "text-slate-700"}>{entry.kind === "BONUS_EARNED" ? "+ " : "− "}{rupiah(entry.amount)}</strong>, <Badge key={entry.id + "status"} status={entry.status} />, entry.notes || "—"])} />
      </section>
    </div>;
  }
  const start = new Date(month + "-01T00:00:00Z"),
    end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const [payrolls, money, schedules, leaves, face, captures, nearby] = await Promise.all([
    db.payroll.findMany({
      where: { employeeId: employee.id, status: "PAID" },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        paidAt: true,
        netPay: true,
      },
      orderBy: { endDate: "desc" },
    }),
    db.moneyEntry.findMany({
      where: { employeeId: employee.id, kind: { in: ["LOAN", "REPAYMENT"] } },
      select: {
        id: true,
        kind: true,
        date: true,
        amount: true,
        notes: true,
        status: true,
        sourceId: true,
        decisionNotes: true,
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    }),
    db.schedule.findMany({
      where: { employeeId: employee.id, date: { gte: start, lt: end } },
      include: { attendance: true },
      orderBy: { date: "asc" },
    }),
    db.portalLeave.findMany({
      where: { employeeId: employee.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.portalFace.findUnique({
      where: { employeeId: employee.id },
      select: { status: true, decisionNotes: true },
    }),
    db.portalCapture.findMany({
      where: { employeeId: employee.id, schedule: { date: { gte: start, lt: end } } },
      select: {
        id: true,
        scheduleId: true,
        kind: true,
        capturedAt: true,
        method: true,
        latitude: true,
        longitude: true,
        locationAccuracy: true,
        status: true,
        reviewPurpose: true, lateEvidenceName: true,
        schedule: { select: { attendance: { select: { lateFineWaiver: true } } } },
        decisionNotes: true,
      },
      orderBy: { capturedAt: "desc" },
    }),
    db.schedule.findMany({
      where: {
        employeeId: employee.id,
        date: {
          gte: new Date(new Date(today + "T00:00:00Z").getTime() - 86400000),
          lte: new Date(new Date(today + "T00:00:00Z").getTime() + 86400000),
        },
      },
      include: {
        attendance: true,
        portalCaptures: {
          where: { status: { in: ["PENDING", "APPROVED"] } },
          select: { kind: true, method: true, status: true, scheduleVersion: true },
        },
      },
      orderBy: { date: "asc" },
    }),
  ]);
  const estimate = tab === "" || tab === "gaji" ? await loadPortalPayEstimate(db, employee, today) : null;
  const approvedLoans = money.filter((m) => m.kind === "LOAN" && m.status === "APPROVED"),
    repayments = money.filter((m) => m.kind === "REPAYMENT" && m.status === "APPROVED"),
    outstanding =
      approvedLoans.reduce((sum, l) => sum + l.amount, 0) -
      repayments.reduce((sum, r) => sum + r.amount, 0),
    pending = money.filter((m) => m.kind === "LOAN" && m.status === "PENDING"),
    todaySchedule = nearby.find((s) => s.date.toISOString().slice(0, 10) === today),
    present = schedules.filter(
      (s) => s.attendance && ["HADIR", "SETENGAH_HARI"].includes(s.attendance.status),
    ).length;
  const monthFilter = (
    <SearchForm
      action=""
      prefetch={false}
      scroll={false}
      className="panel portal-filter flex flex-wrap items-end gap-3 p-4"
    >
      {preview && <input type="hidden" name="employee" value={employee.id} />}
      <label className="field">
        <span className="text-xs">Periode jadwal / absensi</span>
        <input type="month" name="month" defaultValue={month} required />
      </label>
      <button className="button-primary">Terapkan</button>
    </SearchForm>
  );
  const chooseAttendanceOutlet = choosesAttendanceOutlet(employee.position);
  const attendanceOutlets = tab === "absensi" && chooseAttendanceOutlet
    ? await db.outlet.findMany({
        where: { active: true, closed: false, area: { active: true }, dailyStatuses: { none: { date: new Date(today + "T00:00:00Z"), closed: true } } },
        select: { id: true, name: true, operatingHours: true, area: { select: { name: true } } },
        orderBy: { name: "asc" },
      })
    : [];
  const cameraOptions = nearby
    .map((s) => {
      let canIn = false,
        canOut = false;
      try {
        if (chooseAttendanceOutlet && tab === "absensi") {
          if (!attendanceOutlets.some(outlet => {
            try { const hours = outletHoursForDate(outlet.operatingHours, s.date); if (hours.closed) return false; portalWindow({ ...s, ...hours }, "IN"); return true; } catch { return false; }
          })) throw Error("Tidak ada outlet dalam waktu absen.");
        } else portalWindow(s, "IN");
        canIn = !s.attendance && !s.portalCaptures.some((c) => c.kind === "IN");
      } catch {}
      try {
        portalWindow(s, "OUT");
        canOut =
          ((s.attendance?.checkInMinutes != null && s.attendance.checkOutMinutes === null) ||
            (!s.attendance && s.portalCaptures.some(c => c.kind === "IN" && c.method === "PHOTO" && c.status === "PENDING" && c.scheduleVersion === s.updatedAt.toISOString()))) &&
          !s.portalCaptures.some((c) => c.kind === "OUT");
      } catch {}
      return {
        id: s.id,
        outletName: s.outletName,
        label:
          displayDate(s.date) +
          (chooseAttendanceOutlet && canIn ? " - Pilih outlet bertugas" : " - " +
          (s.outletName || s.location || "Lokasi kerja") +
          " - " +
          clock(s.startMinutes) +
          " - " +
          clock(s.endMinutes)),
        canIn,
        canOut,
      };
    })
    .filter((s) => s.canIn || s.canOut);
  const scheduleTable = (
    <Table
      paginated paginationKey={`${employee.id}:${month}:schedule`}
      heads={["Tanggal", "Lokasi / Outlet", "Shift", "Jam Bertugas", "Status", "Catatan"]}
      empty="Belum ada jadwal pada periode ini."
      rows={schedules.map((s) => [
        displayDate(s.date),
        s.outletName || s.location || "-",
        s.shift || s.role,
        clock(s.startMinutes) +
          " - " +
          clock(
            s.endMinutes,
            s.endMinutes !== null && s.startMinutes !== null && s.endMinutes <= s.startMinutes,
          ),
        s.status,
        s.notes || "-",
      ])}
    />
  );
  if (tab === "persetujuan") {
    const loans = money.filter(m => m.kind === "LOAN");
    const requests = [...loans, ...leaves, ...captures];
    return <div className="employee-portal space-y-5">
      {header}
      <div><h2 className="text-lg font-bold">Status pengajuan saya</h2><p className="mt-1 text-sm text-slate-500">Pantau keputusan pengajuan pribadi Anda. Persetujuan diproses oleh petugas yang berwenang.</p></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Menunggu persetujuan" value={String(requests.filter(r => r.status === "PENDING").length)} note="Pengajuan yang ditampilkan" icon="calendar" />
        <Stat label="Disetujui / tercatat" value={String(requests.filter(r => r.status === "APPROVED").length)} note="Pengajuan yang ditampilkan" icon="check" />
        <Stat label="Ditolak" value={String(requests.filter(r => r.status === "REJECTED").length)} note="Periksa catatan petugas" icon="shield" />
      </div>
      <h2 className="font-bold">Pengajuan kasbon</h2>
      <Table heads={["Tanggal", "Nominal", "Keperluan", "Status", "Catatan petugas"]} empty="Belum ada pengajuan kasbon."
        rows={loans.map(m => [displayDate(m.date), rupiah(m.amount), m.notes, <Badge key={m.id} status={m.status} />, m.decisionNotes || "-"])} />
      <h2 className="font-bold">Pengajuan cuti &amp; izin</h2>
      <Table heads={["Jenis", "Periode", "Alasan", "Status", "Catatan petugas"]} empty="Belum ada pengajuan cuti atau izin."
        rows={leaves.map(l => [leaveKinds[l.kind], displayDate(l.startDate) + " – " + displayDate(l.endDate), l.reason, <Badge key={l.id} status={l.status} />, l.decisionNotes || "-"])} />
      <h2 className="font-bold">Status bukti absensi</h2>
      {monthFilter}
      <Table heads={["Waktu WIB", "Jenis", "Status", "Bukti", "Koordinat GPS", "Catatan petugas"]} empty="Belum ada bukti absensi pada periode ini."
        rows={captures.map(c => [c.capturedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }), c.kind === "IN" ? "Masuk" : "Pulang",
          captureStatus(c),
          <PhotoLink key={c.id} type="cart" id={c.id} label="Lihat bukti" />, <AttendanceGps key={c.id + "gps"} latitude={c.latitude} longitude={c.longitude} accuracy={c.locationAccuracy} />, <div key={c.id + "decision"} className="whitespace-pre-wrap break-words">{c.decisionNotes || "-"}{c.schedule.attendance?.lateFineWaiver && <p className="mt-2 text-emerald-800">Pembebasan denda HR: {c.schedule.attendance.lateFineWaiver}</p>}{c.lateEvidenceName && <a className="mt-2 block text-emerald-700 underline" href={`/api/portal/late-evidence/${c.id}`}>Lampiran bukti telat</a>}</div>])} />
    </div>;
  }
  return (
    <div className="employee-portal space-y-5">
      {header}
      {intro}
      {tab === "" && (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat
              label="Tugas hari ini"
              value={
                todaySchedule
                  ? todaySchedule.status === "LIBUR"
                    ? "Libur"
                    : todaySchedule.status === "STANBY"
                      ? "Standby"
                      : todaySchedule.outletName || todaySchedule.location || "Lokasi kerja"
                  : "Belum ada jadwal"
              }
              note={
                todaySchedule
                  ? isWorkingSchedule(todaySchedule.status)
                    ? clock(todaySchedule.startMinutes) + " - " + clock(todaySchedule.endMinutes)
                    : "Status sesuai jadwal hari ini"
                  : "Periksa Jadwal Saya atau hubungi admin"
              }
              icon="location"
            />
            {estimate && <PortalEstimateCard estimate={estimate} href={link("gaji")} />}
            <Stat
              label="Sisa kasbon"
              value={rupiah(outstanding)}
              note={pending.length + " pengajuan menunggu persetujuan"}
              icon="wallet"
            />
            <Stat
              label="Kehadiran periode ini"
              value={present + " hari"}
              note="Berdasarkan absensi yang tercatat"
              icon="check"
            />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="panel portal-activity space-y-4 p-5">
              <h2 className="font-bold">Aktivitas Hari Ini</h2>
              <p className="text-sm text-slate-500">
                {displayDate(new Date(today + "T00:00:00Z"))} - WIB
              </p>
              {todaySchedule ? (
                <>
                  <p className="font-semibold">
                    {isWorkingSchedule(todaySchedule.status)
                      ? todaySchedule.outletName || todaySchedule.location
                      : todaySchedule.status === "LIBUR"
                        ? "Libur"
                        : "Standby"}
                  </p>
                  <p className="text-sm">
                    {isWorkingSchedule(todaySchedule.status) ? (
                      <>
                        {clock(todaySchedule.startMinutes)} - {clock(todaySchedule.endMinutes)} |{" "}
                        {todaySchedule.attendance
                          ? attendanceLabels[todaySchedule.attendance.status]
                          : "Belum absen masuk"}
                      </>
                    ) : todaySchedule.status === "LIBUR" ? (
                      "Hari libur sesuai jadwal Anda."
                    ) : (
                      "Menunggu penugasan dari admin."
                    )}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  Belum ada penugasan kerja hari ini. Hari tanpa jadwal belum otomatis menjadi
                  catatan libur karyawan.
                </p>
              )}
              <Link className="button-primary" href={link("absensi")}>
                Buka Absensi Saya
              </Link>
            </section>
            <section className="panel portal-activity space-y-4 p-5">
              <h2 className="font-bold">Pengajuan Saya</h2>
              <p className="text-sm">
                Kasbon menunggu: <strong>{pending.length}</strong>
              </p>
              <p className="text-sm">
                Cuti / izin menunggu:{" "}
                <strong>{leaves.filter((l) => l.status === "PENDING").length}</strong>
              </p>
              <p className="text-sm">
                {usesPhotoAttendance(employee.position) ? <>Absensi: <strong>Foto &amp; lokasi GPS</strong></> : <>Wajah: <strong>{face ? portalStatuses[face.status] : "Belum didaftarkan"}</strong></>}
              </p>
              <div className="flex flex-wrap gap-3">
                <Link className="button-secondary" href={link("kasbon")}>
                  Ajukan Kasbon
                </Link>
                <Link className="button-secondary" href={link("cuti")}>
                  Ajukan Cuti / Izin
                </Link>
              </div>
            </section>
          </div>
          <h2 className="text-lg font-bold">Jadwal Periode Terpilih</h2>
          {monthFilter}
          {scheduleTable}
        </>
      )}
      {tab === "gaji" && estimate && <PortalPayOverview estimate={estimate} payrolls={payrolls} selectedPeriod={query.payPeriod} historyPage={query.historyPage} previewEmployee={preview ? employee.id : undefined} />}
      {tab === "kasbon" && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat
              label="Sisa kasbon"
              value={rupiah(outstanding)}
              note="Kasbon disetujui dikurangi pembayaran disetujui"
              icon="wallet"
            />
            <Stat
              label="Total pembayaran"
              value={rupiah(repayments.reduce((s, r) => s + r.amount, 0))}
              note="Termasuk potongan payroll yang sudah dibayar"
              icon="coins"
            />
            <Stat
              label="Dalam pengajuan"
              value={rupiah(pending.reduce((s, l) => s + l.amount, 0))}
              note={pending.length + " pengajuan menunggu admin"}
              icon="clock"
            />
          </div>
          {!preview && (
            <section className="panel portal-activity space-y-4 p-5">
              <div className="portal-form-heading"><span><UiIcon name="wallet" /></span><div><h2 className="font-bold">Pengajuan Kasbon</h2><p>Isi nominal dan keperluan dana Anda.</p></div></div>
              <PortalLoanForm requestKey={randomUUID()} />
            </section>
          )}
          <h2 className="text-lg font-bold">Rekap Kasbon</h2>
          <Table
            heads={[
              "ID Kasbon",
              "Tanggal",
              "Nominal",
              "Terbayar",
              "Sisa",
              "Status",
              "Catatan Admin",
            ]}
            empty="Belum ada kasbon."
            rows={money
              .filter((m) => m.kind === "LOAN")
              .map((l) => {
                const paid = repayments
                  .filter((r) => r.sourceId === l.id)
                  .reduce((sum, r) => sum + r.amount, 0);
                return [
                  l.id,
                  displayDate(l.date),
                  rupiah(l.amount),
                  rupiah(paid),
                  l.status === "APPROVED" ? rupiah(l.amount - paid) : "-",
                  <Badge key="status" status={l.status} />,
                  l.decisionNotes || l.notes,
                ];
              })}
          />
          <h2 className="text-lg font-bold">Riwayat Pembayaran / Potongan</h2>
          <Table
            heads={["Tanggal", "Referensi Kasbon", "Nominal", "Status", "Keterangan"]}
            empty="Belum ada pembayaran kasbon."
            rows={money
              .filter((m) => m.kind === "REPAYMENT")
              .map((r) => [
                displayDate(r.date),
                r.sourceId || "-",
                rupiah(r.amount),
                moneyStatuses[r.status],
                r.notes,
              ])}
          />
        </>
      )}
      {tab === "jadwal" && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat
              label="Jadwal kerja"
              value={schedules.filter((s) => isWorkingSchedule(s.status)).length + " hari"}
              note="Pada periode terpilih"
              icon="calendar"
            />
            <Stat
              label="Libur"
              value={schedules.filter((s) => s.status === "LIBUR").length + " hari"}
              note="Libur yang tercatat di jadwal"
              icon="clock"
            />
            <Stat
              label="Standby"
              value={schedules.filter((s) => s.status === "STANBY").length + " hari"}
              note="Menunggu penugasan"
              icon="location"
            />
          </div>
          {scheduleTable}
        </>
      )}
      {tab === "absensi" && (
        <>
          {!preview && (usesPhotoAttendance(employee.position) ? <PortalPhotoAttendance schedules={cameraOptions} chooseOutlet={chooseAttendanceOutlet} outlets={attendanceOutlets.map(outlet => ({ id: outlet.id, name: outlet.name, areaName: outlet.area.name }))} /> : <PortalCamera faceStatus={face?.status || null} schedules={cameraOptions} />)}
          {!usesPhotoAttendance(employee.position) && face?.decisionNotes && (
            <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
              Catatan pendaftaran wajah: {face.decisionNotes}
            </p>
          )}
          {monthFilter}
          <h2 className="text-lg font-bold">Rekap Absensi</h2>
          <Table
            paginated paginationKey={`${employee.id}:${month}:attendance`}
            heads={[
              "Tanggal",
              "Outlet / Lokasi",
              "Jadwal",
              "Masuk",
              "Pulang",
              "Terlambat",
              "Status",
            ]}
            empty="Belum ada jadwal atau absensi pada periode ini."
            rows={schedules.map((s) => {
              const summary = attendanceSummary(s, s.attendance);
              return [
                displayDate(s.date),
                s.outletName || s.location || "-",
                clock(s.startMinutes) + " - " + clock(s.endMinutes),
                clock(s.attendance?.checkInMinutes, s.attendance?.checkInNextDay),
                clock(s.attendance?.checkOutMinutes, s.attendance?.checkOutNextDay),
                s.attendance?.checkInMinutes != null ? summary.lateMinutes + " menit" : "-",
                !isWorkingSchedule(s.status)
                  ? s.status
                  : s.attendance
                    ? attendanceLabels[s.attendance.status]
                    : "Belum diisi",
              ];
            })}
          />
          <h2 className="text-lg font-bold">Bukti Absensi Kamera</h2>
          <Table
            paginated paginationKey={`${employee.id}:${month}:proof`}
            heads={["Waktu Server (WIB)", "Jenis", "Status", "Bukti", "Koordinat GPS", "Catatan Admin"]}
            empty="Belum ada bukti absensi kamera pada periode ini."
            rows={captures.map((c) => [
              c.capturedAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
              c.kind === "IN" ? "Masuk" : "Pulang",
              captureStatus(c),
              <div key="photos" className="flex gap-3">
                {c.method !== "PHOTO" && <PhotoLink type="selfie" id={c.id} label="Wajah" />}
                <PhotoLink type="cart" id={c.id} label={c.method === "PHOTO" ? "Foto & GPS" : "Area kerja"} />
              </div>,
              <AttendanceGps key="gps" latitude={c.latitude} longitude={c.longitude} accuracy={c.locationAccuracy} />,
              <div key={c.id + "decision"} className="whitespace-pre-wrap break-words">{c.decisionNotes || "-"}{c.schedule.attendance?.lateFineWaiver && <p className="mt-2 text-emerald-800">Pembebasan denda HR: {c.schedule.attendance.lateFineWaiver}</p>}{c.lateEvidenceName && <a className="mt-2 block text-emerald-700 underline" href={`/api/portal/late-evidence/${c.id}`}>Lampiran bukti telat</a>}</div>,
            ])}
          />
        </>
      )}
      {tab === "cuti" && (
        <>
          {!preview && (
            <section className="panel portal-activity space-y-4 p-5">
              <div className="portal-form-heading"><span><UiIcon name="calendar" /></span><div><h2 className="font-bold">Ajukan Cuti / Izin / Libur</h2><p>Tentukan tanggal dan alasan pengajuan.</p></div></div>
              <PortalLeaveForm requestKey={randomUUID()} today={today} />
            </section>
          )}
          <Table
            heads={["Jenis", "Tanggal", "Alasan", "Status", "Catatan Admin", "Aksi"]}
            empty="Belum ada pengajuan cuti atau izin."
            rows={leaves.map((l) => [
              leaveKinds[l.kind],
              displayDate(l.startDate) + " - " + displayDate(l.endDate),
              l.reason,
              <Badge key="status" status={l.status} />,
              l.decisionNotes || "-",
              !preview && l.status === "PENDING" ? <PortalCancel key="cancel" id={l.id} /> : "-",
            ])}
          />
        </>
      )}
    </div>
  );
}
