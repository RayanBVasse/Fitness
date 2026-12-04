import { isMachinePath, timingSafeEqual, verifyMachineToken } from "./auth";

/**
 * The gate.
 *
 * These are the checks that matter if they are wrong: a comparison that
 * leaks, a token that is not set behaving as a token that matches anything,
 * and a path list that lets a machine reach more than the two routes written
 * for it.
 */

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}`, detail ?? "");
  }
}

console.log("auth");

// --- the comparison --------------------------------------------------------
{
  check("equal strings match", timingSafeEqual("abcdef", "abcdef"));
  check("a different string does not", !timingSafeEqual("abcdef", "abcdeg"));
  check("a prefix does not", !timingSafeEqual("abc", "abcdef"));
  check("the empty string is not a wildcard", !timingSafeEqual("", "abcdef"));
}

// --- the machine token -----------------------------------------------------
const GOOD = "a".repeat(40);

{
  delete process.env.COACH_API_TOKEN;
  check("no token configured means no machine path", !verifyMachineToken(GOOD));
  check("and an absent header is still refused", !verifyMachineToken(null));

  process.env.COACH_API_TOKEN = "";
  check("an empty token does not match an empty header", !verifyMachineToken(""));

  // The likeliest way this ends up guessable is a placeholder left behind.
  process.env.COACH_API_TOKEN = "changeme";
  check("a short token is refused outright", !verifyMachineToken("changeme"));

  process.env.COACH_API_TOKEN = GOOD;
  check("the configured token is accepted", verifyMachineToken(GOOD));
  check("a near miss is not", !verifyMachineToken(`${"a".repeat(39)}b`));
  check("nor is no header at all", !verifyMachineToken(undefined));
  delete process.env.COACH_API_TOKEN;
}

// --- what the token can reach ----------------------------------------------
{
  check("the facts endpoint", isMachinePath("/api/coach/week-facts"));
  check("the publish endpoint", isMachinePath("/api/coach/weekly-report"));
  check("the chat endpoint is not reachable with it", !isMachinePath("/api/coach"));
  check("nor is the write path", !isMachinePath("/api/write"));
  check("nor is a page", !isMachinePath("/today"));
  check(
    "and a lookalike prefix does not slip through",
    !isMachinePath("/api/coach/week-facts-and-more"),
  );
}

if (failures > 0) {
  console.error(`\n${failures} failing check(s)`);
  process.exit(1);
}
console.log("\nauth: all checks passed");
