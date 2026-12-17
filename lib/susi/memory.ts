import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * SUSI's markdown memory lives at the repo root:
 *   - SUSI.md              product playbook (owned by MerQato)
 *   - memory/<org-slug>.md business memory (owned by the customer)
 *
 * The playbook defines voice, outcome definitions and guardrails. The
 * business memory carries the owner's name, context and preferences. Both are
 * loaded server-side; the cards only cite which files were read.
 */
export interface MemoryMeta {
  greetingName?: string;
}

export interface SusiMemory {
  slug: string;
  orgName: string;
  playbookFile: string;
  memoryFile: string | null;
  meta: MemoryMeta;
  /** Names shown in the card footer ("Read from …"). */
  sources: string[];
}

function parseMeta(markdown: string): MemoryMeta {
  const meta: MemoryMeta = {};
  for (const line of markdown.split(/\r?\n/)) {
    const m = /^([a-z_]+):\s*(.+?)\s*$/.exec(line);
    if (!m) continue;
    if (m[1] === "greeting_name") meta.greetingName = m[2];
  }
  return meta;
}

function safeSlug(slug: string): string | null {
  return /^[a-z0-9][a-z0-9-]{0,80}$/.test(slug) ? slug : null;
}

async function readIfExists(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch {
    return null;
  }
}

export async function loadSusiMemory(org: { slug: string; name: string }): Promise<SusiMemory> {
  const cwd = process.cwd();
  const playbookFile = "SUSI.md";
  const slug = safeSlug(org.slug);

  const playbook = await readIfExists(path.join(cwd, playbookFile));
  // Touch the playbook content so a missing file is visible in server logs
  // without ever breaking an outcome.
  if (!playbook) console.warn("[susi] SUSI.md playbook not found at", path.join(cwd, playbookFile));

  let memoryFile: string | null = null;
  let meta: MemoryMeta = {};
  if (slug) {
    const rel = `memory/${slug}.md`;
    const raw = await readIfExists(path.join(cwd, "memory", `${slug}.md`));
    if (raw) {
      memoryFile = rel;
      meta = parseMeta(raw);
    }
  }

  return {
    slug: org.slug,
    orgName: org.name,
    playbookFile,
    memoryFile,
    meta,
    sources: memoryFile ? [playbookFile, memoryFile] : [playbookFile],
  };
}

/** Read the playbook text (exposed for future model-backed routing). */
export async function loadPlaybook(): Promise<string> {
  return (await readIfExists(path.join(process.cwd(), "SUSI.md"))) ?? "";
}
