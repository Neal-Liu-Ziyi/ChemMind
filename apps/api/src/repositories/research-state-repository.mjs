import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const seedPath = path.join(projectRoot, "data", "fixtures", "seed.json");
const runtimePath = path.join(projectRoot, "runtime", "state", "research-state.json");

export async function ensureRuntimeState() {
  await mkdir(path.dirname(runtimePath), { recursive: true });
  try {
    await access(runtimePath);
  } catch {
    const seed = await readFile(seedPath, "utf8");
    await writeFile(runtimePath, seed, "utf8");
  }
}

export async function loadState() {
  await ensureRuntimeState();
  return JSON.parse(await readFile(runtimePath, "utf8"));
}

export async function saveState(state) {
  await mkdir(path.dirname(runtimePath), { recursive: true });
  await writeFile(runtimePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export async function resetState() {
  const seed = JSON.parse(await readFile(seedPath, "utf8"));
  await saveState(seed);
  return seed;
}
