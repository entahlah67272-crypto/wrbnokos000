import chalk from "chalk";

const INSTALL_KEY = Symbol.for("aryanokos.coloredConsoleInstalled");
const ORIGINAL_CONSOLE_KEY = Symbol.for("aryanokos.originalConsoleMethods");

const LEVEL_STYLES = {
  debug: chalk.magenta,
  error: chalk.red.bold,
  info: chalk.blue,
  log: chalk.cyan,
  warn: chalk.yellow.bold
};

function timestamp() {
  return chalk.gray(new Date().toLocaleTimeString("id-ID", { hour12: false }));
}

function styleFirstArgument(level, value) {
  const style = LEVEL_STYLES[level] || LEVEL_STYLES.log;
  if (typeof value !== "string") {
    return value;
  }

  return value.replace(/^(\[[^\]]+\])/, (match) => style(match));
}

function buildPrefix(level) {
  const style = LEVEL_STYLES[level] || LEVEL_STYLES.log;
  return `${timestamp()} ${style(`[${level.toUpperCase()}]`)}`;
}

function formatArgs(level, args) {
  if (!args.length) {
    return [buildPrefix(level)];
  }

  const [first, ...rest] = args;
  return [buildPrefix(level), styleFirstArgument(level, first), ...rest];
}

export function installColoredConsole() {
  if (globalThis[INSTALL_KEY]) {
    return;
  }

  const originals =
    globalThis[ORIGINAL_CONSOLE_KEY] || {
      debug: console.debug.bind(console),
      error: console.error.bind(console),
      info: console.info.bind(console),
      log: console.log.bind(console),
      warn: console.warn.bind(console)
    };

  globalThis[ORIGINAL_CONSOLE_KEY] = originals;
  globalThis[INSTALL_KEY] = true;

  console.debug = (...args) => originals.debug(...formatArgs("debug", args));
  console.error = (...args) => originals.error(...formatArgs("error", args));
  console.info = (...args) => originals.info(...formatArgs("info", args));
  console.log = (...args) => originals.log(...formatArgs("log", args));
  console.warn = (...args) => originals.warn(...formatArgs("warn", args));
}
