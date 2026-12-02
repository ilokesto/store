---
"@ilokesto/store": patch
---

Reject a store family lookup when its onCreate callback disposes the family
instead of returning an instance whose ownership has already been released.
