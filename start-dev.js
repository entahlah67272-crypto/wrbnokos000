const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT_DIR = __dirname;

function readPortFromEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");
  try {
    const envContent = fs.readFileSync(envPath, "utf-8");
    const portMatch = envContent.match(/^PORT=(\d+)$/m);
    if (portMatch) {
      return Number.parseInt(portMatch[1], 10);
    }
  } catch (error) {
    // .env optional; fallback handled below.
  }
  return 3000;
}

const port = Number.parseInt(process.env.PORT || "", 10) || readPortFromEnvFile();
const nextBin = require.resolve("next/dist/bin/next");

async function bootstrapBackgroundServices() {
  const targetUrl = `http://127.0.0.1:${port}/`;

  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const response = await fetch(targetUrl, {
        headers: {
          accept: "text/html"
        }
      });
      console.log(`[BOOTSTRAP] Startup request completed with status ${response.status} on attempt ${attempt}.`);
      return;
    } catch (error) {
      console.warn(`[BOOTSTRAP] Attempt ${attempt} failed: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }

  console.warn("[BOOTSTRAP] Failed to warm application startup hooks.");
}

console.log(`Starting Next.js dev server with Turbopack on port ${port}...`);
const nextProcess = spawn(process.execPath, ["--max-old-space-size=8192", nextBin, "dev", "-p", String(port)], {
  cwd: ROOT_DIR,
  stdio: "inherit",
  env: {
    ...process.env,
    APP_ROOT_DIR: ROOT_DIR
  }
});

nextProcess.on("close", (code) => {
  console.log(`Next.js process exited with code ${code}`);
  process.exit(code === null ? 1 : code);
});

setTimeout(() => {
  bootstrapBackgroundServices().catch((error) => {
    console.warn(`[BOOTSTRAP] Unexpected startup warmup error: ${error.message}`);
  });
}, 5000);

process.on("SIGINT", () => {
  nextProcess.kill("SIGINT");
  process.exit(0);
});

process.on("SIGTERM", () => {
  nextProcess.kill("SIGTERM");
  process.exit(0);
});
