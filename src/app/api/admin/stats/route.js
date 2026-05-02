import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readDb } from "@/lib/db";

export async function GET() {
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return NextResponse.json({ message: "Belum login." }, { status: 401 });
  }

  if (currentUser.role !== "admin") {
    return NextResponse.json({ message: "Akses admin dibutuhkan." }, { status: 403 });
  }

  const db = await readDb();
  const purchases = db.purchases || [];
  const users = db.users || [];

  // Calculate stats
  const totalRevenue = purchases.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  // Profit: If cost is not known, assume 20% margin as a placeholder for UI
  const totalProfit = totalRevenue * 0.2; 
  
  const totalUsers = users.length;
  const activeBalance = users.reduce((sum, u) => sum + (Number(u.balance) || 0), 0);

  // Group data for graph (last 7 days)
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d.toISOString().split("T")[0];
  }).reverse();

  const dailyStats = last7Days.map(date => {
    const dayPurchases = purchases.filter(p => p.createdAt?.startsWith(date));
    const dayUsers = users.filter(u => u.createdAt?.startsWith(date));
    
    return {
      date,
      revenue: dayPurchases.reduce((sum, p) => sum + (Number(p.price) || 0), 0),
      count: dayPurchases.length,
      newUsers: dayUsers.length
    };
  });

  return NextResponse.json({
    totalRevenue,
    totalProfit,
    totalUsers,
    activeBalance,
    dailyStats
  });
}
