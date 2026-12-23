# Current tasks
Account deletion/Google disconnect and OAuth escaping fixes are complete; all 74 tests pass.
- [ ] Add `.env.*` to `.gitignore` while keeping `.env` unignored. This platform-managed file needs the owner's one-line edit.

Published verification complete: trusted-origin setting applied, Google Calendar shows connected and refreshes without access errors. The scheduled channel job returned HTTP 200 through this project's trusted address; its normal 03:17 UTC schedule is restored.

Remaining verification (needs the owner's real calendar actions):
- A real Google push notification flagging a block, real events on screen, and disconnect stopping the channel.
