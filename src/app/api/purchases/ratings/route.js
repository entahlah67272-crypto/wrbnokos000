import { NextResponse } from "next/server";
import { readDb } from "@/lib/db";

export async function GET() {
  const db = await readDb();
  const purchases = db.purchases || [];
  
  // Calculate avg rating per country
  const countryStats = {};
  
  purchases.forEach(p => {
    if (p.rating && p.country) {
      if (!countryStats[p.country]) {
        countryStats[p.country] = { total: 0, count: 0 };
      }
      countryStats[p.country].total += p.rating;
      countryStats[p.country].count += 1;
    }
  });
  
  const ratings = {};
  Object.keys(countryStats).forEach(country => {
    ratings[country] = {
      avg: Number((countryStats[country].total / countryStats[country].count).toFixed(1)),
      count: countryStats[country].count
    };
  });

  return NextResponse.json({
    ratings
  });
}
