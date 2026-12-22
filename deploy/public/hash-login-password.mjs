import crypto from "node:crypto";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const password = Buffer.concat(chunks).toString("utf8");

if (password.length < 16 || password.length > 256
    || !/[a-z]/.test(password)
    || !/[A-Z]/.test(password)
    || !/[0-9]/.test(password)
    || !/[^A-Za-z0-9]/.test(password)) {
  throw new Error("Password must contain 16-256 characters, upper/lower case, a number and a symbol");
}

process.stdout.write(crypto.scryptSync(password, "auto-r-local-login-v1", 32).toString("hex"));
