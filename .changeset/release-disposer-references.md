---
"@ilokesto/store": patch
---

Release cleanup references after middleware removal and unsubscription,
including ordinary, selector, and commit observers and owned derived/lifecycle
subscriptions. Keeping an inactive cleanup function no longer retains its
registration or owner. Owner disposal and failed lifecycle startup invalidate
the corresponding handles as well.

Duplicate registration independence, idempotent cleanup, cancellation of
captured notifications, and previously captured middleware continuations
remain unchanged.
