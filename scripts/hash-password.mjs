// Usage: npm run hash-password
// Prompts for a password (hidden) and prints the ADMIN_PASSWORD_HASH value plus a fresh AUTH_SECRET.
import { randomBytes, scrypt as scryptCb } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb);

function ask(prompt) {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    let pw = "";
    if (!stdin.isTTY) {
      stdin.setEncoding("utf8");
      stdin.on("data", (d) => (pw += d)).on("end", () => resolve(pw.replace(/\r?\n$/, "")));
      return;
    }
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch) => {
      if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        stdin.setRawMode(false); stdin.pause(); stdin.off("data", onData);
        process.stdout.write("\n"); resolve(pw);
      } else if (ch === "\u0003") process.exit(1);
      else if (ch === "\u007f" || ch === "\b") pw = pw.slice(0, -1);
      else pw += ch;
    };
    stdin.on("data", onData);
  });
}

const pw = await ask("New admin password: ");
if (pw.length < 12) { console.error("Use at least 12 characters."); process.exit(1); }
if (process.stdin.isTTY) {
  const again = await ask("Repeat password: ");
  if (again !== pw) { console.error("Passwords do not match."); process.exit(1); }
}
const N = 2 ** 17, r = 8, p = 1;
const salt = randomBytes(16);
const key = await scrypt(pw, salt, 64, { N, r, p, maxmem: 256 * 1024 * 1024 });
console.log(`\nADMIN_PASSWORD_HASH=scrypt:${N}:${r}:${p}:${salt.toString("base64")}:${key.toString("base64")}`);
console.log(`AUTH_SECRET=${randomBytes(48).toString("base64url")}`);
