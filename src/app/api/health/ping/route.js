export const dynamic = "force-dynamic";

export async function GET(request) {
  return Response.json(
    {
      status: "healthy",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
