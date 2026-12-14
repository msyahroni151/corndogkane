import type { Prisma } from "@/generated/prisma/client";

type Area = { id: string; name: string; color: string | null };

// An outlet's current master area takes priority over the crew's home area.
// Home areas remain the fallback for leave, standby and warehouse schedules.
export function scheduleArea<T extends Area>(
  outletId: string | null,
  outletAreas: ReadonlyMap<string, T>,
  homeArea?: T,
) {
  return outletAreas.get(outletId ?? "") ?? homeArea;
}

export function scheduleAreaFilter(
  areaId: string | undefined,
  outletAreas: ReadonlyMap<string, Area>,
  homeFilter: Prisma.ScheduleWhereInput,
): Prisma.ScheduleWhereInput {
  return {
    OR: [
      { outletId: { in: [...outletAreas].filter(([, area]) => area.id === areaId).map(([id]) => id) } },
      {
        AND: [
          { OR: [{ outletId: null }, { outletId: { notIn: [...outletAreas.keys()] } }] },
          homeFilter,
        ],
      },
    ],
  };
}
