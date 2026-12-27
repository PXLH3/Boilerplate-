import { text } from "node:stream/consumers";

/** `deny` is never allowed. `ask` needs the approval of the person, whatever the permission mode. */
export interface Decision {
  permission: "deny" | "ask";
  reason: string;
}

interface Rule extends Decision {
  pattern: RegExp;
}

/** Start of a Git command, with optional global options such as `-C path`. */
const git = String.raw`\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*`;

const rules: Rule[] = [
  {
    permission: "deny",
    pattern: new RegExp(
      `${git}push\\b.*\\s(--force\\S*|--mirror|-[a-zA-Z]*f[a-zA-Z]*|\\+\\S+)(\\s|$)`,
    ),
    reason: "A forced push rewrites shared history. Make a new commit or use git revert.",
  },
  {
    permission: "deny",
    pattern: new RegExp(
      `${git}(commit\\b.*\\s--amend\\b|rebase\\b|pull\\b.*\\s(--rebase|-r)\\b|merge\\b.*\\s--squash\\b|filter-branch\\b|filter-repo\\b|reset\\b.*(\\s--(hard|soft|mixed|merge|keep)\\b|HEAD[~^@]))`,
    ),
    reason: "Existing commits never change. Make a new commit or use git revert.",
  },
  {
    permission: "deny",
    pattern: new RegExp(
      `--no-verify\\b|${git}commit\\s+(.*\\s)?-[a-zA-Z]*n[a-zA-Z]*(\\s|$)|\\bLEFTHOOK=(0|false)\\b|core\\.hooksPath|\\blefthook\\s+uninstall\\b`,
    ),
    reason: "The checks before a commit are never skipped. Fix what they report.",
  },
  {
    permission: "ask",
    pattern:
      /(^|[\s/"'=<@])\.(dev\.vars|env)(?!\.example)(\.[\w-]+)?(?=$|[\s"'):])|--secrets-file\b|\bcf\s+workers\s+secrets\b/,
    reason: "This command touches secrets.",
  },
  {
    permission: "ask",
    pattern:
      /\bproduction\b.*\bdeploy\b|\bdeploy\b.*\bproduction\b|\bprovision\b.*\bproduction\b|\bgh\s+workflow\s+run\b/,
    reason: "This command acts on production.",
  },
  {
    permission: "ask",
    pattern:
      /\bcf\s+(?!.*--local\b)(d1|r2|dns|zones|access|zero-trust|workers)\b.*\s(delete|update|edit|create|execute|query|raw|import|apply|put)\b/,
    reason: "This command changes the Cloudflare account or reads real data.",
  },
];

/** Removes commit messages, which can mention a forbidden option without using it. */
function removeMessages(command: string): string {
  return command.replace(/(\s(?:-[a-z]*m|--message)[\s=]*)("(?:\\.|[^"\\])*"|'[^']*')/g, '$1""');
}

/**
 * Judges a shell command. This is a safety net against mistakes, not a sandbox: a command hidden
 * in a script is not seen. The most severe rule wins.
 */
export function judge(command: string): Decision | null {
  const parts = removeMessages(command.replaceAll("\\\n", " ")).split(/[;&|\n]+/);
  const matches = rules.filter((rule) => parts.some((part) => rule.pattern.test(part)));
  const match = matches.find((rule) => rule.permission === "deny") ?? matches[0];
  return match ? { permission: match.permission, reason: match.reason } : null;
}

/** `PreToolUse` hook of Claude Code: receives the call as JSON and answers with a decision. */
if (import.meta.main) {
  const call = JSON.parse(await text(process.stdin)) as { tool_input?: { command?: unknown } };
  const command = call.tool_input?.command;
  const decision = typeof command === "string" ? judge(command) : null;
  if (decision) {
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: decision.permission,
          permissionDecisionReason: decision.reason,
        },
      }),
    );
  }
}
