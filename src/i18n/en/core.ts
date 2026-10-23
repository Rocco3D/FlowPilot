export default {
  "error.internal": "Internal error",
  "jobs.notFound": "Job not found: {id}",
  "projects.ambiguous": "More than one project is named {name}: use its id ({ids}).",
  "queue.notCancellable": "Job {id} cannot be cancelled because it is {status}",
  "queue.notRetryable": "Job {id} cannot be retried because it is {status}: only a failed job can",
  "queue.modelReplaced":
    "The configured model {from} is no longer offered by Flow, so this job used {to}.",
  "queue.modelReplacedConfigUpdated":
    "The configured model {from} is no longer offered by Flow, so this job used {to}. The configuration has been updated.",
  "config.invalid": "Invalid configuration file {path}: {reason}",
  "config.unknownKey": "Unknown configuration key: {key}",
  "credits.overJobLimit":
    "This job costs {cost} credits, above the per-job limit of {limit}. Use --confirm to allow it.",
  "credits.overMonthlyLimit":
    "Monthly credit limit exceeded: {spent} spent, this job costs {cost}, limit is {limit}.",
  "update.available":
    "FlowPilot {latest} is available (installed: {installed}). Update with: git pull, npm install and npm run build in the FlowPilot folder, then run: flowpilot service stop",
} as const;
