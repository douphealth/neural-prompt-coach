// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (req: Request) => Promise<Response>;
const APP = "https://promptgrade.efficientgptprompts.com";

/** Loads an edge function as it is in the repository, with stand-ins for its Deno imports. */
function load(name: string, fetchStub: unknown, env: Record<string, string>, Stripe?: unknown): Handler {
  const source = readFileSync(join(process.cwd(), "supabase", "functions", name, "index.ts"), "utf8");
  const js = ts.transpile(source.replace(/^import .*$/gm, ""), { target: ts.ScriptTarget.ES2022 });
  let handler: Handler | undefined;
  new Function("serve", "Stripe", "fetch", "Deno", js)(
    (h: Handler) => { handler = h; }, Stripe, fetchStub, { env: { get: (k: string) => env[k] } },
  );
  return handler!;
}

const post = (body: unknown, headers: Record<string, string> = { origin: APP }) =>
  new Request("https://fn.example/", { method: "POST", headers, body: JSON.stringify(body) });

describe("send-email", () => {
  const good = {
    email: "ann@example.com",
    prompt: "Write a post about <b>shoes</b>",
    result: { overallScore: 62, grade: "C", rewrite: "You are a coach.", dimensions: [{ emoji: "🎭", label: "Role", score: 40 }] },
  };
  const sent = vi.fn();
  let run: Handler;
  beforeEach(() => {
    sent.mockReset();
    sent.mockImplementation(async () => new Response("{}"));
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    run = load("send-email", sent, { RESEND_API_KEY: "test" });
  });
  const mail = (n: number) => JSON.parse(sent.mock.calls[n][1].body);

  it("sends the report and the two lessons", async () => {
    expect((await run(post(good))).status).toBe(200);
    expect(sent).toHaveBeenCalledTimes(3);
    expect(mail(0)).toMatchObject({ to: ["ann@example.com"], subject: "Your Prompt Audit Report (Score: 62/100)" });
    expect(mail(0).html).toContain("You are a coach.");
    expect(mail(0).html).toContain("🎭 Role");
  });

  it("never lets text of the request become markup or a link", async () => {
    const evil = '<a href="https://evil.example/x">Log in</a><img src=x onerror=1> www.evil.example/a evil.example/b';
    const result = { overallScore: "<i>9</i>", grade: "<b>", rewrite: evil, dimensions: [{ emoji: "<i>", label: evil, score: evil }] };
    expect((await run(post({ ...good, prompt: evil, result }))).status).toBe(200);
    const { html, subject } = mail(0);
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<i>");
    expect(html.match(/<a href="[^"]+/g).every((a: string) => a.includes("efficientgptprompts.com"))).toBe(true);
    expect(subject).toBe("Your Prompt Audit Report (Score: 0/100)");
  });

  it("refuses other sites, callers without an origin and bad requests", async () => {
    expect((await run(post(good, {}))).status).toBe(403);
    expect((await run(post(good, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await run(post(good, { origin: "https://x.pages.dev" }))).status).toBe(403);
    const bad = [null, {}, { ...good, email: "a@b" }, { ...good, email: "a@b.com,c@d.com" }, { ...good, email: ["a@b.com"] }, { ...good, prompt: 5 }, { ...good, result: {} }];
    for (const body of bad) expect((await run(post(body))).status).toBe(400);
    expect(sent).not.toHaveBeenCalled();
  });

  it("stops after two reports to one address and five from one caller", async () => {
    const from = { origin: APP, "x-forwarded-for": "203.0.113.7" };
    const codes: number[] = [];
    for (let i = 0; i < 3; i++) codes.push((await run(post(good, from))).status);
    for (let i = 0; i < 4; i++) codes.push((await run(post({ ...good, email: `p${i}@example.com` }, from))).status);
    expect(codes).toEqual([200, 200, 429, 200, 200, 200, 429]);
  });

  it("does not claim that an email was sent when none can be", async () => {
    run = load("send-email", sent, {});
    expect((await run(post(good))).status).toBe(503);
    expect(sent).not.toHaveBeenCalled();
  });
});

describe("create-payment", () => {
  it("returns the buyer to PromptGrade only", async () => {
    const create = vi.fn(async (_: { success_url: string; cancel_url: string }) => ({ url: "https://checkout.stripe.com/x" }));
    const run = load("create-payment", undefined, {}, class { checkout = { sessions: { create } }; });
    for (const origin of ["https://evil.example", "https://evil.pages.dev", APP]) await run(post({}, { origin }));
    await run(post({}, {}));
    expect(create).toHaveBeenCalledTimes(4);
    for (const [args] of create.mock.calls) {
      expect(args.success_url.startsWith(`${APP}/`)).toBe(true);
      expect(args.cancel_url.startsWith(`${APP}/`)).toBe(true);
    }
  });
});
