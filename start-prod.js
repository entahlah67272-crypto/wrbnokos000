const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT_DIR = __dirname;

function plain(value) {
  return String(value);
}

async function createLogger() {
  let chalk = null;
  try {
    chalk = (await import("chalk")).default;
  } catch {
    // Chalk is optional at runtime until dependencies are installed.
  }

  const paint = {
    error: chalk?.red?.bold || plain,
    info: chalk?.cyan?.bold || plain,
    muted: chalk?.gray || plain,
    success: chalk?.green?.bold || plain,
    value: chalk?.greenBright?.bold || plain,
    warn: chalk?.yellow?.bold || plain
  };

  const time = () => paint.muted(new Date().toLocaleTimeString("id-ID", { hour12: false }));
  const scope = (label, style) => style(`[${label}]`);

  return {
    error(label, message, ...rest) {
      console.error(time(), scope(label, paint.error), message, ...rest);
    },
    info(label, message, ...rest) {
      console.log(time(), scope(label, paint.info), message, ...rest);
    },
    success(label, message, ...rest) {
      console.log(time(), scope(label, paint.success), message, ...rest);
    },
    value: paint.value,
    warn(label, message, ...rest) {
      console.warn(time(), scope(label, paint.warn), message, ...rest);
    }
  };
}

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

async function bootstrapBackgroundServices(logger) {
  const targetUrl = `http://127.0.0.1:${port}/`;

  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      const response = await fetch(targetUrl, {
        headers: {
          accept: "text/html"
        }
      });
      logger.success(
        "BOOTSTRAP",
        `Startup request completed with status ${logger.value(response.status)} on attempt ${logger.value(attempt)}.`
      );
      return;
    } catch (error) {
      logger.warn("BOOTSTRAP", `Attempt ${logger.value(attempt)} failed: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  logger.warn("BOOTSTRAP", "Failed to warm application startup hooks.");
}

async function main() {
  const logger = await createLogger();

  logger.info("START", `Starting Next.js production server on port ${logger.value(port)}...`);
  const nextProcess = spawn(process.execPath, ["--no-deprecation", "--max-old-space-size=8192", nextBin, "start", "-p", String(port)], {
    cwd: ROOT_DIR,
    stdio: "inherit",
    env: {
      ...process.env,
      APP_ROOT_DIR: ROOT_DIR
    }
  });

  nextProcess.on("close", (code) => {
    const exitCode = code === null ? 1 : code;
    if (exitCode === 0) {
      logger.success("EXIT", `Next.js process exited with code ${logger.value(exitCode)}`);
    } else {
      logger.error("EXIT", `Next.js process exited with code ${logger.value(exitCode)}`);
    }
    process.exit(exitCode);
  });

  setTimeout(() => {
    bootstrapBackgroundServices(logger).catch((error) => {
      logger.warn("BOOTSTRAP", `Unexpected startup warmup error: ${error.message}`);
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
}

main().catch((error) => {
  console.error("[START] Failed to start production server:", error);
  process.exit(1);
});
