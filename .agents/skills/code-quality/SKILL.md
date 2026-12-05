---
name: code-quality
description: "Check code quality as you write it with `bun run code-quality`, which ranks functions by complexity, nesting, length and parameters, worst first. Use after finishing a function or a piece of a feature, before committing, or when asked which code is hardest to read."
---

# Code quality

`bun run code-quality` measures every function in the repository and prints the worst first, marking each value above the repository's 90th percentile with `*`. `bun run code-quality --help` defines each metric and option.

## When

Check quality as you go, while the code is fresh in your mind:

1. Finish a function or a piece of a feature, with its tests green.
2. Run `bun run code-quality --changed` to see the functions in the files you touched.
3. Read every starred function you wrote or changed, and judge it as below.
4. Before the final commit, run it once more on the whole change.

Pass paths (`bun run code-quality apps/web/src/pages/discovery`) to review one area, or `--json` to read the result as data.

## Judging a flagged function

The metrics point at code worth a second look; the reader decides. A function earns a change when it stands out from its neighbours: far more complex, more deeply nested, or longer than the rest of its module, and harder to follow because of it.

Simplify by removing the cause of the complexity:

- Return early to flatten nesting.
- Replace a chain of branches with a lookup table or an exhaustive `switch` over a union.
- Move a rule the function repeats into the entity or value object that owns it.
- Extract a step that has its own name in the domain, so the caller reads as a sequence of named steps.

Keep the tests green after each change and run the tool again.

Leave a function as it is when its complexity is the problem's: a parser over a real grammar, a mapping over every case of a union, or a test setup that builds a whole world. A split that only moves branches into a helper the caller still has to read, or a function that only forwards its arguments, makes the code worse while lowering a number. Aim for code a reader follows in one pass, not for lower numbers.
