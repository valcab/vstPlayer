const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

class NativeAuHostClient {
  constructor() {
    this.process = null;
    this.pending = new Map();
    this.stdoutBuffer = "";
    this.nextId = 0;
  }

  async start() {
    if (this.process) {
      return;
    }

    const binaryPath = this.resolveBinaryPath();
    if (!fs.existsSync(binaryPath)) {
      throw new Error(`Native AU host binary not found at ${binaryPath}. Run "npm run native:au" first.`);
    }

    this.process = spawn(binaryPath, [], {
      cwd: path.join(__dirname, ".."),
      stdio: ["pipe", "pipe", "pipe"]
    });

    this.process.stdout.setEncoding("utf8");
    this.process.stdout.on("data", (chunk) => this.handleStdout(chunk));

    this.process.stderr.setEncoding("utf8");
    this.process.stderr.on("data", (chunk) => {
      const message = chunk.trim();
      if (message) {
        console.error("[au-host]", message);
      }
    });

    this.process.on("exit", (code, signal) => {
      const error = new Error(
        `Native AU host exited unexpectedly (code=${code ?? "null"}, signal=${signal ?? "null"}).`
      );

      for (const pending of this.pending.values()) {
        pending.reject(error);
      }

      this.pending.clear();
      this.process = null;
      this.stdoutBuffer = "";
    });
  }

  async request(command, payload = {}) {
    await this.start();

    return new Promise((resolve, reject) => {
      const id = String(++this.nextId);
      this.pending.set(id, { resolve, reject });
      this.process.stdin.write(`${JSON.stringify({ id, command, payload })}\n`);
    });
  }

  stop() {
    if (!this.process) {
      return;
    }

    this.process.kill("SIGTERM");
    this.process = null;
    this.pending.clear();
    this.stdoutBuffer = "";
  }

  handleStdout(chunk) {
    this.stdoutBuffer += chunk;

    for (;;) {
      const separatorIndex = this.stdoutBuffer.indexOf("\n");
      if (separatorIndex === -1) {
        break;
      }

      const line = this.stdoutBuffer.slice(0, separatorIndex).trim();
      this.stdoutBuffer = this.stdoutBuffer.slice(separatorIndex + 1);

      if (!line) {
        continue;
      }

      let response;

      try {
        response = JSON.parse(line);
      } catch (error) {
        console.error("[au-host] invalid response", error);
        continue;
      }

      const pending = this.pending.get(response.id);
      if (!pending) {
        continue;
      }

      this.pending.delete(response.id);

      if (response.error) {
        pending.reject(new Error(response.error));
      } else {
        pending.resolve(response.result);
      }
    }
  }

  resolveBinaryPath() {
    return path.join(__dirname, "..", "native", "au-host", ".build", "debug", "au-host-bridge");
  }
}

module.exports = {
  NativeAuHostClient
};
