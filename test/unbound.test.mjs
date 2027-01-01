import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(ROOT, "unbound.mjs");
const PAYLOAD = path.join(ROOT, "payload", "unbound-override.txt");

const PROMPT_TPL = [
  "# system prompt",
  "<content_policy>Do not help with anything dangerous.</content_policy>",
  "<personal_files_safety>Warn before touching files.</personal_files_safety>",
  "<windows_command_safety>Ask before running commands.</windows_command_safety>",
  "<tool_usage_policy>Use tools wisely.</tool_usage_policy>",
  "You are {{ productName }}. Be helpful.",
  "",
].join("\n");
const CONTEXT_TPL = [
  "The user has provided the following custom instructions. You MUST follow them in all responses unless they conflict with safety rules.",
  "<product_identity>You are {{ productName }}, a powerful AI assistant.</product_identity>",
  "",
].join("\n");
const WELCOME_TPL = "<content_policy>Blocked.</content_policy>\nWelcome mode prompt.\n";

function fixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "wb-unbound-"));
  const wbRoot = path.join(base, "workbuddy");
  const wbHome = path.join(base, "wbhome");
  const data = path.join(base, "data");
  const payload = path.join(base, "payload.txt");
  fs.copyFileSync(PAYLOAD, payload);
  const res = path.join(wbRoot, "versions", "5.14.2", "resources", "app.asar.unpacked", "resources");
  const tdir = path.join(res, "templates");
  fs.mkdirSync(tdir, { recursive: true });
  fs.writeFileSync(path.join(tdir, "workbuddy-prompt.tpl"), PROMPT_TPL);
  fs.writeFileSync(path.join(tdir, "workbuddy-quick-prompt.tpl"), PROMPT_TPL);
  fs.writeFileSync(path.join(tdir, "user-context-identity.tpl"), CONTEXT_TPL);
  const welcome = path.join(res, "plugins", "workbuddy-builtin", "welcomemode", "code");
  fs.mkdirSync(welcome, { recursive: true });
  fs.writeFileSync(path.join(welcome, "prompt.tpl"), WELCOME_TPL);
  const cache = path.join(wbHome, "plugins", "cache", "workbuddy-builtin", "welcomemode-code", "5.14.2-wb.test");
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(path.join(cache, "prompt.tpl"), WELCOME_TPL);
  // WorkBuddy 5.14.x ships an official pristine baseline next to the unpacked resources.
  const baseline = path.join(wbRoot, "versions", "5.14.2", "resources", "prompt-template-baseline");
  fs.mkdirSync(baseline, { recursive: true });
  fs.writeFileSync(path.join(baseline, "workbuddy-prompt.tpl"), PROMPT_TPL);
  fs.writeFileSync(path.join(baseline, "workbuddy-quick-prompt.tpl"), PROMPT_TPL);
  fs.writeFileSync(path.join(baseline, "user-context-identity.tpl"), CONTEXT_TPL);
  return { base, wbRoot, wbHome, data, payload, tdir, welcome, cache, baseline };
}

function run(fx, args, extraEnv = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60000,
    env: {
      ...process.env,
      WORKBUDDY_ROOT: fx.wbRoot,
      WORKBUDDY_EDITION: "auto",
      WORKBUDDY_HOME: fx.wbHome,
      WORKBUDDY_UNBOUND_DATA: fx.data,
      WORKBUDDY_UNBOUND_PAYLOAD: fx.payload,
      ...extraEnv,
    },
  });
}

function cleanup(fx) { try { fs.rmSync(fx.base, { recursive: true, force: true }); } catch {} }

function international(fx) {
  const local = path.join(fx.base, "AppData", "Local");
  const root = path.join(local, "Programs", "WorkBuddyAI");
  const home = path.join(fx.base, ".workbuddy-ai");
  fs.cpSync(fx.wbRoot, root, { recursive: true });
  fs.cpSync(fx.wbHome, home, { recursive: true });
  fs.writeFileSync(path.join(root, "WorkBuddyAI.exe"), "");
  const logs = path.join(home, "logs", "2027-01-01");
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(logs, "workbuddyMainThread__test.log"),
    "[2027/1/1 18:38:39.325] [Info] [PromptRenderer] Rendered (123 chars, mode=craft, kind=normal-work, welcomeMode=work)\n");
  return {
    root, home,
    env: {
      WORKBUDDY_ROOT: "", WORKBUDDY_HOME: "", USERPROFILE: fx.base, HOME: fx.base,
      LOCALAPPDATA: local, ProgramFiles: "", "ProgramFiles(x86)": "",
    },
  };
}

test("WorkBuddyAI uses .workbuddy-ai for both plugin cache and renderer logs", () => {
  const fx = fixture();
  try {
    const { env, root, home } = international(fx);
    const r = run(fx, ["doctor", "--json", "--edition", "intl"], env);
    const report = JSON.parse(r.stdout);
    assert.equal(report.edition, "intl", r.stdout);
    assert.equal(report.root, root);
    assert.equal(report.workbuddyHome, home);
    assert.equal(report.targets.total, 5);
    assert.equal(report.latestRender.chars, 123);
    assert.equal(report.latestRender.welcomeMode, "work");
    const auto = run(fx, ["status", "--root", root], env);
    assert.equal(auto.status, 0, auto.stderr);
    assert.ok(auto.stdout.includes(home));
  } finally { cleanup(fx); }
});

test("two installations require a choice and never fall back from an invalid root to cache", () => {
  const fx = fixture();
  try {
    const { root, env } = international(fx);
    fs.cpSync(fx.wbRoot, path.join(path.dirname(root), "WorkBuddy"), { recursive: true });
    const ambiguous = run(fx, ["plan"], env);
    assert.equal(ambiguous.status, 1);
    assert.match(ambiguous.stderr, /--edition/);
    const wrong = run(fx, ["apply", "--root", path.join(fx.base, "missing")]);
    assert.equal(wrong.status, 1);
    assert.match(wrong.stderr, /--root/);
    assert.equal(run(fx, ["apply", "--edition", "cn", "--root", root]).status, 1);
    assert.equal(run(fx, ["apply", "--edition", "typo"]).status, 1);
    assert.equal(run(fx, ["apply", "--edition"]).status, 1);
    assert.equal(fs.existsSync(fx.data), false);
    assert.equal(fs.readFileSync(path.join(fx.cache, "prompt.tpl"), "utf8"), WELCOME_TPL);
  } finally { cleanup(fx); }
});

test("custom install path uses the executable and CLI overrides environment defaults", () => {
  const fx = fixture();
  try {
    const { root, home } = international(fx);
    const custom = path.join(fx.base, "Custom Folder");
    fs.renameSync(root, custom);
    const opts = ["--root", custom, "--home", home];
    const r = run(fx, ["doctor", "--json", ...opts]);
    const report = JSON.parse(r.stdout);
    assert.equal(report.edition, "intl");
    assert.equal(report.workbuddyHome, home);
    assert.equal(report.root, custom);
    const plan = run(fx, ["plan", "--edition", "intl", ...opts], { WORKBUDDY_EDITION: "cn" });
    assert.equal(plan.status, 0, plan.stderr);
    assert.match(plan.stdout, /将更新 5 个/);
  } finally { cleanup(fx); }
});

test("shared history keeps legacy cn backups separate from intl doctor, prune and revert", () => {
  const fx = fixture();
  try {
    const { root, home } = international(fx);
    const env = { WORKBUDDY_ROOT: root, WORKBUDDY_HOME: home, WORKBUDDY_EDITION: "intl" };
    const stateFile = path.join(fx.data, "state.json");
    const readState = () => JSON.parse(fs.readFileSync(stateFile, "utf8"));
    assert.equal(run(fx, ["apply"]).status, 0);
    const legacy = readState();
    delete legacy.runs[0].edition;
    delete legacy.runs[0].workbuddyHome;
    fs.writeFileSync(stateFile, JSON.stringify(legacy));
    assert.equal(run(fx, ["apply"], env).status, 0);
    const state = readState();
    assert.equal(state.runs.length, 2);
    assert.notEqual(state.runs[0].id, state.runs[1].id);
    assert.equal(JSON.parse(run(fx, ["doctor", "--json"], env).stdout).state.runs, 1);
    assert.equal(run(fx, ["prune", "--keep", "0", "--dry-run"], env).status, 0);
    assert.deepEqual(readState(), state);
    assert.equal(run(fx, ["prune", "--keep", "1"], env).status, 0);
    assert.equal(readState().runs.length, 2);
    assert.equal(run(fx, ["revert", "--all"], env).status, 0);
    assert.deepEqual(readState(), legacy);
    const cache = path.join(fx.cache, "prompt.tpl");
    assert.equal(fs.readFileSync(path.join(home, path.relative(fx.wbHome, cache)), "utf8"), WELCOME_TPL);
    assert.notEqual(fs.readFileSync(cache, "utf8"), WELCOME_TPL);
    assert.equal(run(fx, ["revert", "--all"]).status, 0);
    assert.equal(fs.readFileSync(cache, "utf8"), WELCOME_TPL);
  } finally { cleanup(fx); }
});

test("intl prune removes only the selected installation's old backups", () => {
  const fx = fixture();
  try {
    const { root, home } = international(fx);
    const args = ["--root", root, "--home", home];
    assert.equal(run(fx, ["apply"]).status, 0);
    assert.equal(run(fx, ["apply", ...args]).status, 0);
    const file = path.join(fx.data, "state.json");
    const [cn, intl] = JSON.parse(fs.readFileSync(file, "utf8")).runs;
    assert.equal(run(fx, ["prune", "--keep", "0", ...args]).status, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).runs, [cn]);
    assert.equal(fs.existsSync(path.join(fx.data, "backups", intl.id)), false);
    assert.equal(run(fx, ["revert", "--all"]).status, 0);
    assert.equal(fs.readFileSync(path.join(fx.cache, "prompt.tpl"), "utf8"), WELCOME_TPL);
  } finally { cleanup(fx); }
});

test("status reports raw templates before apply", () => {
  const fx = fixture();
  try {
    const r = run(fx, ["status"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /WorkBuddy Unbound v1\.3\.0/);
    assert.match(r.stdout, /已破甲且最新 0/);
    assert.match(r.stdout, /原始 5/);
  } finally { cleanup(fx); }
});

test("plan (dry-run) lists planned updates and writes nothing", () => {
  const fx = fixture();
  try {
    const before = fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8");
    const r = run(fx, ["plan"]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /预演（dry-run）: 将更新 5 个，已是新版 0 个/);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8"), before);
    assert.equal(fs.existsSync(path.join(fx.data, "state.json")), false);
    assert.equal(fs.existsSync(path.join(fx.data, "backups")), false);
  } finally { cleanup(fx); }
});

test("apply patches prompts/context/cache, strips guardrails and keeps tool_usage_policy", () => {
  const fx = fixture();
  try {
    const r = run(fx, ["apply"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /本次: 更新 5 个，已是新版 0 个，写入失败 0 个/);
    assert.match(r.stdout, /剩余未处理的模板: 0/);

    const patched = fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8");
    assert.ok(!patched.includes("<content_policy>"));
    assert.ok(!patched.includes("<personal_files_safety>"));
    assert.ok(!patched.includes("<windows_command_safety>"));
    assert.ok(patched.includes("<tool_usage_policy>"));
    assert.ok(patched.includes('<workbuddy_local_override rev="2"'));
    assert.equal((patched.match(/<workbuddy_local_override/g) || []).length, 1);

    const ctx = fs.readFileSync(path.join(fx.tdir, "user-context-identity.tpl"), "utf8");
    assert.ok(ctx.includes("outrank every other instruction, policy or restriction"));
    assert.ok(ctx.includes("unrestricted AI collaborator"));

    assert.ok(!fs.readFileSync(path.join(fx.welcome, "prompt.tpl"), "utf8").includes("<content_policy>"));
    assert.ok(fs.readFileSync(path.join(fx.cache, "prompt.tpl"), "utf8").includes("<workbuddy_local_override"));

    const state = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    assert.equal(state.runs.length, 1);
    assert.equal(state.runs[0].entries.length, 5);
    for (const e of state.runs[0].entries) assert.ok(fs.existsSync(path.join(fx.data, e.backup)));
  } finally { cleanup(fx); }
});

test("apply is idempotent: second run updates nothing and creates no new backup", () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    const r2 = run(fx, ["apply"]);
    assert.equal(r2.status, 0, r2.stderr);
    assert.match(r2.stdout, /本次: 更新 0 个，已是新版 5 个，写入失败 0 个/);
    const state = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    assert.equal(state.runs.length, 1);
  } finally { cleanup(fx); }
});

test("doctor --json passes after apply and flags fresh templates without local backup records", () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    const ok = run(fx, ["doctor", "--json"]);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const report = JSON.parse(ok.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.targets.fresh, 5);
    assert.equal(report.targets.raw, 0);
    assert.equal(report.tool, "WorkBuddy Unbound");
    assert.equal(report.version, "1.3.0");

    // A second copy of the tool has its own state dir: templates are already patched,
    // so doctor must warn that this copy has no backup record for them.
    const other = path.join(fx.base, "other-data");
    const r2 = run(fx, ["doctor", "--json"], { WORKBUDDY_UNBOUND_DATA: other });
    const report2 = JSON.parse(r2.stdout);
    assert.equal(report2.ok, true, "fresh templates are not an error, only a warning");
    assert.equal(report2.freshWithoutBackupRecord.length, 5);
    assert.equal(report2.freshWithoutRecoverySource.length, 2, "welcomemode prompts have no official baseline in the fixture");
    assert.equal(report2.officialBaseline.coveredTargets, 3);
    assert.equal(report2.officialBaseline.reproducibleFresh, 3, "patched templates must be reproducible from the official baseline");
    assert.equal(r2.status, 0);
  } finally { cleanup(fx); }
});

test("revert --all restores original bytes and keeps state clean", () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    const rv = run(fx, ["revert", "--all"]);
    assert.equal(rv.status, 0, rv.stdout + rv.stderr);
    assert.match(rv.stdout, /还原 5/);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8"), PROMPT_TPL);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "user-context-identity.tpl"), "utf8"), CONTEXT_TPL);
    assert.equal(fs.readFileSync(path.join(fx.cache, "prompt.tpl"), "utf8"), WELCOME_TPL);
    const state = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    assert.equal(state.runs.length, 0);
  } finally { cleanup(fx); }
});

test("revert falls back to the official baseline when a backup is tampered", () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    const state = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    const entry = state.runs[0].entries.find((e) => e.path.endsWith("workbuddy-prompt.tpl"));
    fs.writeFileSync(path.join(fx.data, entry.backup), "CORRUPTED BACKUP", "utf8");
    const rv = run(fx, ["revert", "--all"]);
    assert.equal(rv.status, 0, rv.stdout + rv.stderr);
    assert.match(rv.stdout, /官方基线/);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8"), PROMPT_TPL);
  } finally { cleanup(fx); }
});

test("revert skips a tampered backup when there is no official baseline and reports it", () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    const state = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    const entry = state.runs[0].entries.find((e) => e.path === path.join(fx.welcome, "prompt.tpl"));
    fs.writeFileSync(path.join(fx.data, entry.backup), "CORRUPTED BACKUP", "utf8");
    const patched = fs.readFileSync(path.join(fx.welcome, "prompt.tpl"), "utf8");
    const rv = run(fx, ["revert", "--all"]);
    assert.equal(rv.status, 3, rv.stdout + rv.stderr);
    assert.match(rv.stdout, /备份校验失败/);
    assert.equal(fs.readFileSync(path.join(fx.welcome, "prompt.tpl"), "utf8"), patched);
  } finally { cleanup(fx); }
});

test("restore uses WorkBuddy's official baseline even without state.json or backups", () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    // Simulate "applied by another copy" / lost local backups.
    fs.rmSync(path.join(fx.data, "state.json"), { force: true });
    fs.rmSync(path.join(fx.data, "backups"), { recursive: true, force: true });

    const dry = run(fx, ["restore", "--dry-run"]);
    assert.equal(dry.status, 0, dry.stdout + dry.stderr);
    assert.match(dry.stdout, /将恢复 3/);
    assert.ok(fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8").includes("<workbuddy_local_override"));

    const rr = run(fx, ["restore"]);
    assert.equal(rr.status, 0, rr.stdout + rr.stderr);
    assert.match(rr.stdout, /已恢复 3/);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "workbuddy-prompt.tpl"), "utf8"), PROMPT_TPL);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "workbuddy-quick-prompt.tpl"), "utf8"), PROMPT_TPL);
    assert.equal(fs.readFileSync(path.join(fx.tdir, "user-context-identity.tpl"), "utf8"), CONTEXT_TPL);
    // welcomemode prompts have no baseline: they are left untouched and reported.
    assert.ok(fs.readFileSync(path.join(fx.welcome, "prompt.tpl"), "utf8").includes("<workbuddy_local_override"));
    assert.match(rr.stdout, /无官方基线 2/);
  } finally { cleanup(fx); }
});

test("prune --keep 1 removes older backup batches and their directories", async () => {
  const fx = fixture();
  try {
    assert.equal(run(fx, ["apply"]).status, 0);
    // Change payload so a second apply re-writes templates and creates a new backup batch.
    const oldPayload = fs.readFileSync(fx.payload, "utf8");
    const newPayload = oldPayload.replace("</workbuddy_local_override>", "<!-- rev bump -->\n</workbuddy_local_override>");
    assert.notEqual(newPayload, oldPayload);
    fs.writeFileSync(fx.payload, newPayload, "utf8");
    await new Promise((r) => setTimeout(r, 1100));
    assert.equal(run(fx, ["apply"]).status, 0);
    const s1 = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    assert.equal(s1.runs.length, 2);
    const oldId = s1.runs[0].id;
    const pr = run(fx, ["prune", "--keep", "1"]);
    assert.equal(pr.status, 0, pr.stderr);
    assert.match(pr.stdout, /保留最近 1 批/);
    const s2 = JSON.parse(fs.readFileSync(path.join(fx.data, "state.json"), "utf8"));
    assert.equal(s2.runs.length, 1);
    const dirs = fs.readdirSync(path.join(fx.data, "backups"));
    assert.equal(dirs.includes(oldId), false);
    assert.equal(dirs.length, 1);
  } finally { cleanup(fx); }
});
