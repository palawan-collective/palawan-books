import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { manilaToday } from "./dates";

/**
 * SUSI's markdown memory lives at the repo root:
 *   - SUSI.md              product playbook (owned by MerQato)
 *   - agents/accountant.md the accountant agent's role, tools and guardrails
 *   - memory/<org-slug>.md business memory (owned by the customer)
 *
 * The playbook defines voice, outcome definitions and guardrails. The agent
 * file defines how the model-backed SUSI behaves. The business memory carries
 * the owner's name, context and preferences. All three are loaded server-side;
 * cards cite which files were read.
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

export interface AgentContext {
  agentFile: string | null;
  agentText: string;
  playbookText: string;
  businessMemoryText: string;
  memoryFile: string | null;
  /** Files that contributed to the system prompt, in order. */
  sources: string[];
}

const PLAYBOOK_FILE = "SUSI.md";
const AGENT_FILE = "agents/accountant.md";
const MAX_MEMORY_BYTES = 16_000;
const MAX_NOTE_CHARS = 400;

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
  const playbookFile = PLAYBOOK_FILE;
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

/** Read the playbook text (used by the model-backed agent). */
export async function loadPlaybook(): Promise<string> {
  return (await readIfExists(path.join(process.cwd(), PLAYBOOK_FILE))) ?? "";
}

/**
 * Load everything the model-backed accountant needs in its system prompt:
 * the agent definition, the product playbook and the org's business memory.
 */
export async function loadAgentContext(org: {
  slug: string;
  name: string;
}): Promise<AgentContext> {
  const cwd = process.cwd();
  const slug = safeSlug(org.slug);
  const sources: string[] = [];

  const agentText = await readIfExists(path.join(cwd, AGENT_FILE));
  if (agentText) sources.push(AGENT_FILE);
  else console.warn("[susi] agent definition not found at", path.join(cwd, AGENT_FILE));

  const playbookText = (await readIfExists(path.join(cwd, PLAYBOOK_FILE))) ?? "";
  if (playbookText) sources.push(PLAYBOOK_FILE);

  let businessMemoryText = "";
  let memoryFile: string | null = null;
  if (slug) {
    const raw = await readIfExists(path.join(cwd, "memory", `${slug}.md`));
    if (raw) {
      memoryFile = `memory/${slug}.md`;
      businessMemoryText = raw;
      sources.push(memoryFile);
    }
  }

  return {
    agentFile: agentText ? AGENT_FILE : null,
    agentText: agentText ?? "",
    playbookText,
    businessMemoryText,
    memoryFile,
    sources,
  };
}

/**
 * Append one durable fact or preference to the org's business memory file.
 * Creates the file (with a heading) if the org does not have one yet.
 */
export async function appendBusinessMemory(
  org: { slug: string; name: string },
  note: string
): Promise<{ file: string; line: string }> {
  const slug = safeSlug(org.slug);
  if (!slug) throw new Error("This organization cannot store a memory file");
  const clean = note.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE_CHARS);
  if (!clean) throw new Error("Memory note is empty");

  const dir = path.join(process.cwd(), "memory");
  const filePath = path.join(dir, `${slug}.md`);
  await mkdir(dir, { recursive: true });

  let existing = await readIfExists(filePath);
  if (existing === null) {
    existing = `# Business memory — ${org.name}\n\ngreeting_name: \n\n`;
  }
  if (Buffer.byteLength(existing, "utf8") + Buffer.byteLength(clean, "utf8") > MAX_MEMORY_BYTES) {
    throw new Error(`The business memory file is full. Edit memory/${slug}.md directly.`);
  }

  const line = `- (${manilaToday()}) ${clean}\n`;
  await appendFile(filePath, line, "utf8");
  return { file: `memory/${slug}.md`, line };
}
