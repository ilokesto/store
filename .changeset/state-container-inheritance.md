---
"@ilokesto/store": patch
---

Simplify `Store` by inheriting state management from `StateContainer` instead
of forwarding state reads, preserving existing public TypeScript methods and
middleware and subscription behavior.
