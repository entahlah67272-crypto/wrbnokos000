/**
 * Helper to log API traffic
 * Usage: 
 * export const GET = withTrafficLogging(async (request) => {
 *   // your handler code
 * });
 */

export async function logApiTraffic(method, path, statusCode, responseTime) {
  try {
    // Get the base URL from environment or use a relative path
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://aryanokos.com";
    
    await fetch(`${baseUrl}/api/health/traffic`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "api-request",
        method,
        path,
        statusCode,
        responseTime,
      }),
    }).catch(() => {});
  } catch (error) {
    // Silently fail
  }
}

export function withTrafficLogging(handler) {
  return async (request) => {
    const startTime = Date.now();
    const method = request.method;
    const pathname = new URL(request.url).pathname;

    try {
      const response = await handler(request);
      const responseTime = Date.now() - startTime;
      
      // Log the traffic
      await logApiTraffic(method, pathname, response.status, responseTime);
      
      return response;
    } catch (error) {
      const responseTime = Date.now() - startTime;
      await logApiTraffic(method, pathname, 500, responseTime);
      throw error;
    }
  };
}
