import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildSystemPrompt } from "@/lib/assistant/knowledge";

// Help assistant: answers questions about how UpMizik works, from the
// knowledge text only. It cannot see or change any account.
// Needs ANTHROPIC_API_KEY in the server environment (Coolify).

export const runtime = "nodejs";

const MODEL = "claude-haiku-5-5";
const LIMIT_USER = 20; // messages per Haiti day, logged in
const LIMIT_VISITOR = 5; // messages per Haiti day, visitor (by IP)
const LIMIT_GLOBAL = 1000; // hard stop per day for the whole site
const MAX_TURNS = 10; // history sent to the model
const MAX_USER_CHARS = 600;
const MAX_ASSISTANT_CHARS = 2500;

// Counters live in memory: one server container, reset on redeploy.
const counts = new Map<string, number>();
let countsDay = "";

function haitiDay() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Port-au-Prince" }).format(new Date());
}

function take(key: string, limit: number): boolean {
  const day = haitiDay();
  if (day !== countsDay) {
    counts.clear();
    countsDay = day;
  }
  const global = counts.get("*") ?? 0;
  const used = counts.get(key) ?? 0;
  if (used >= limit || global >= LIMIT_GLOBAL) return false;
  counts.set(key, used + 1);
  counts.set("*", global + 1);
  return true;
}

function clientIp(req: NextRequest) {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown";
  return createHash("sha256").update(`upmizik-ed:${ip.trim()}`).digest("hex").slice(0, 32);
}

// Only accept calls made from the UpMizik site itself
function sameSite(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const name = new URL(origin).hostname.toLowerCase();
    return name === "upmizik.com" || name.endsWith(".upmizik.com") || name === "localhost" || name === "127.0.0.1";
  } catch {
    return false;
  }
}

type Turn = { role: "user" | "assistant"; content: string };

function cleanHistory(raw: unknown): Turn[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const turns = raw.slice(-MAX_TURNS);
  const out: Turn[] = [];
  for (const t of turns) {
    if (!t || typeof t !== "object") return null;
    const role = (t as Turn).role;
    const content = (t as Turn).content;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const text = content.trim().slice(0, role === "user" ? MAX_USER_CHARS : MAX_ASSISTANT_CHARS);
    if (!text) return null;
    out.push({ role, content: text });
  }
  while (out.length && out[0].role !== "user") out.shift();
  if (!out.length || out[out.length - 1].role !== "user") return null;
  return out;
}

export async function POST(req: NextRequest) {
  if (!sameSite(req)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  let body: { messages?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const messages = cleanHistory(body.messages);
  if (!messages) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const lang = body.lang === "fr" ? "fr" : "ht";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const allowed = user ? take(`u:${user.id}`, LIMIT_USER) : take(`v:${clientIp(req)}`, LIMIT_VISITOR);
  if (!allowed) {
    return NextResponse.json({ error: "limit", loggedIn: !!user }, { status: 429 });
  }

  try {
    const system = await buildSystemPrompt(supabase, lang);
    const client = new Anthropic();
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 2048,
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      system,
      messages,
    });

    if (response.stop_reason === "refusal") {
      return NextResponse.json({ error: "refusal" }, { status: 200 });
    }
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) return NextResponse.json({ error: "empty" }, { status: 502 });
    return NextResponse.json({ answer: text });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "busy" }, { status: 503 });
    }
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("assistant: API key problem");
      return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`assistant: API error ${error.status}`);
    } else {
      console.error("assistant: unexpected error");
    }
    return NextResponse.json({ error: "failed" }, { status: 502 });
  }
}
