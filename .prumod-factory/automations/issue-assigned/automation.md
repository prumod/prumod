---
triggers:
  - provider: github
    event: issue_assigned
    filter:
      repos: [prumod/prumod]
      assignees: [TiagoJacinto]
      labels: ["factory:Prumod"]
---
<!-- Copied from warpdotdev/warp-factory-examples, example 12 (MIT License, Copyright (C) 2026 Denver Technologies, Inc.). See LICENSES/warp-factory-examples.txt. -->
A maintainer assigned an issue carrying this factory's routing label to the
factory. The assignment is the whole request. Run the scope check, restate
the deliverable on the issue, and coordinate implementation through to a pull
request. If information is missing, pause at the clarification Gate for a
reply in the Run Thread. If the issue is out of scope, reject it with a reason.
