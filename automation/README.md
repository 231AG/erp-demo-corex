# Office-host recovery

The recurring task is opt-in. Registration and session continuity require verification on the actual Windows laptop. The mobile app can control a connected task. The scheduler requires a running host.

## Transfer the writer

1. Stop the cloud writer at a verified checkpoint. Confirm its commit on origin/main. Shut down other writing sessions and pause any native Codex schedule. A lock file in one clone cannot arbitrate writers on two machines.
2. On the laptop open the existing checkout at that commit. Read docs/progress/RESUME.md. Inspect uncommitted work before updating the checkout. Install the lockfile with `npm ci`, then run `npm test` and `npm run build`.
3. Inspect the local Codex version, `codex exec resume --help` and `codex login status`. Verify ChatGPT subscription authentication and that the exact session ID can resume in that checkout. When the cloud thread is unavailable locally, obtain owner approval for a dedicated continuation session and verify it from the checkpoint.
4. Use one scheduling driver. If a suitable native recurring task is verified, leave this fallback unarmed. Before manual editing, pause the driver and check that its last run has exited. Read and preserve any dirty work.

## Fallback on Windows

In the repo create a private `.corex-local/recovery.json` with the fields below. Replace the empty values with the verified session UUID and absolute path to the native Codex executable. A Node or PowerShell command shim is unsuitable for unattended execution here.

```json
{
  "ownerApproved": true,
  "manualPause": true,
  "driver": "fallback",
  "status": "ready",
  "sessionId": "",
  "codexExecutable": "",
  "nextEligibleUtc": null
}
```

Run `node automation/recovery.mjs` to check eligibility without invoking Codex. Stop other writers before setting manualPause to false. From PowerShell use `.\automation\Register-Recovery.ps1` to inspect eligibility. With the host owner's authorization use `.\automation\Register-Recovery.ps1 -Activate` to register a limited current-user task at logon and hourly thereafter. Verify the registered principal, triggers, working directory, next run time and IgnoreNew policy with Task Scheduler.

## Acceptance and shutdown

Record two real scheduler-triggered attempts on the laptop. Confirm different attempt IDs, sequential bounded tasks and matching checkpointAttempt values. Test early eligibility, simultaneous starts, simulated quota, a restart/logon, manualPause, missing checkpoints, blocked, awaiting_owner and complete. Label simulated limits separately from any observed real limit. Keep evidence of trigger times and resulting task IDs with personal paths and session details removed.

The wrapper acquires `.corex-local/writer.lock` exclusively. It skips unapproved, paused, ineligible, wrong-driver and terminal states. If a process dies, inspect the checkout and confirm that its writer is gone before clearing a stale lock and rearming. Missing checkpoints and ambiguous errors require inspection. Confirmed quota results wait for a known future UTC time or retry in 1, 2, 4 and then 6 hour intervals. Wall-clock execution also depends on the scheduler and host availability.

Set manualPause to true and disable the task before changing hosts. At completion disable the registered task, inspect its runtime state and confirm that another check cannot start a writer. Never commit the local JSON, session ID, login details or logs.
