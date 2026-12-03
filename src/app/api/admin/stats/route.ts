import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthUser } from "@/lib/auth";

/** GET /api/admin/stats — global platform statistics */
export async function GET(req: NextRequest) {
  const admin = await getAuthUser(req);
  if (!admin || admin.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [users, files, storage, downloads, adminCount, pendingPayments, paidPayments, unverifiedUsers] = await Promise.all([
    db.user.count(),
    db.file.count(),
    db.file.aggregate({ _sum: { size: true } }),
    db.file.aggregate({ _sum: { downloads: true } }),
    db.user.count({ where: { role: "ADMIN" } }),
    db.paymentOrder.count({ where: { status: "PENDING" } }),
    db.paymentOrder.count({ where: { status: "PAID" } }),
    db.user.count({ where: { emailVerified: false } }),
  ]);

  // uploads per day for last 7 days
  const days: Array<{ day: string; uploads: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - i);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const count = await db.file.count({
      where: { createdAt: { gte: start, lt: end } },
    });
    days.push({
      day: start.toLocaleDateString("en-IN", { weekday: "short" }),
      uploads: count,
    });
  }

  const recentUsers = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, name: true, email: true, role: true, createdAt: true },
  });

  const recentFiles = await db.file.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
    include: { user: { select: { name: true } } },
  });

  return NextResponse.json({
    stats: {
      users,
      admins: adminCount,
      files,
      storage: storage._sum.size ?? 0,
      downloads: downloads._sum.downloads ?? 0,
      pendingPayments,
      paidPayments,
      unverifiedUsers,
    },
    chart: days,
    recentUsers,
    recentFiles: recentFiles.map((f) => ({
      id: f.id,
      name: f.name,
      size: f.size,
      downloads: f.downloads,
      createdAt: f.createdAt,
      owner: f.user?.name ?? "—",
    })),
  });
}
