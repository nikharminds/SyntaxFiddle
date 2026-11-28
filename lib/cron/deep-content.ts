import { getRecipe, type CronRecipe } from "./recipes";

/**
 * Deep-dive content for the highest-traffic cron recipes — the head-term
 * schedules people actually search for, plus platform-dialect pages whose
 * expressions carry lessons the Unix template cannot (six-field syntax, L/W/#/
 * modifiers, seconds fields, per-scheduler limits). Only recipes with
 * something genuinely cadence- or dialect-specific to say get an entry; the
 * remaining long tail keeps the standard recipe template, so the directory
 * never degenerates into near-duplicate programmatic pages.
 */

export interface RecipeDeepContent {
  sections: { heading: string; body: string[] }[];
  extraFaqs: { question: string; answer: string }[];
}

export const RECIPE_DEEP_CONTENT: Record<string, RecipeDeepContent> = {
  "every-5-minutes": {
    sections: [
      {
        heading: "What actually runs every 5 minutes in production",
        body: [
          "Five minutes is the classic polling interval — short enough that users never notice staleness, long enough that you are not hammering anything. The usual residents: HTTP health checks and synthetic probes that page someone within minutes of an outage; Prometheus-style metric exporters that scrape targets between evaluation passes; queue drainers that move work off slow database-backed tables; and cache warmers that pre-compute an expensive homepage or dashboard so the first request after a deploy is already fast. The */5 step form means the job fires at :00, :05, :10 — aligned to the wall clock, which also means every server running it fires at the same moment.",
          "That alignment is worth engineering around. Twelve fires per hour, all on the clock, produce a visible load sawtooth — the thundering-herd effect you can see in any metrics dashboard with 5-minute-period spikes. The standard mitigations: stagger the minute (7-59/5 fires at :07, :12, :17 — see the offset recipe), jitter the start inside the job, or accept the spikes when the work is trivial. If you are polling an external API, 12 calls an hour times your server count is also a rate-limit line worth counting before it counts against you.",
        ],
      },
      {
        heading: "Beyond crontab: systemd, Kubernetes, and Celery equivalents",
        body: [
          "On modern Linux, systemd timers are the crontab successor: a .timer unit with OnCalendar=*:0/5 fires every fifth minute with logging to journald, Persistent=false semantics, and the ability to survive reboots without a crontab install step. Kubernetes CronJobs take the same expression — schedule: \"*/5 * * * *\" in a batch/v1 CronJob — but add the operational knobs cron never had: concurrencyPolicy: Forbid stops a slow run from overlapping itself, backoffLimit bounds retries, and startingDeadlineSeconds decides whether a missed fire (during a controller outage) still counts. Since Kubernetes 1.27 you can set timeZone: directly; before that, the controller evaluated schedules in UTC and there was no per-job override.",
          "Python services usually skip OS cron for Celery beat: crontab(minute='*/5') in CELERY_BEAT_SCHEDULE delivers the same cadence inside your worker fleet, with the schedule shipped in code review instead of a server's crontab. Django's native answer for lightweight work is a management command invoked by any of the above. On Windows, Task Scheduler's schtasks /sc minute /mo 5 covers the same ground. The simulator above stays the same debugging tool for all of them — the expression is the contract; only the wrapper changes.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How do I run a cron job every 5 minutes but avoid the thundering herd?",
        answer:
          "Offset the minute field. */5 * * * * fires exactly on :00/:05/:10 alongside every other server in the world; 4-59/5 * * * * fires at :04/:09/:14 and spreads your load. Add jitter inside the job (a short random sleep before the real work) when the target is a shared external API, and use a distributed lock (Redis, a database lease) when multiple workers run the same schedule so only one actually executes.",
      },
      {
        question: "Does Kubernetes CronJob support \"*/5 * * * *\" directly?",
        answer:
          "Yes — the schedule field takes standard 5-field cron, so \"*/5 * * * *\" works verbatim in a batch/v1 CronJob. Two platform notes: the controller evaluates schedules in UTC unless you set timeZone (available since Kubernetes 1.27), and you want concurrencyPolicy: Forbid or Replace if a single run can exceed five minutes, otherwise overlapping jobs pile up silently. missed deadline behavior is governed by startingDeadlineSeconds.",
      },
    ],
  },
  "every-15-minutes": {
    sections: [
      {
        heading: "The 15-minute cadence: what belongs on it",
        body: [
          "Fifteen minutes is the sweet spot between responsiveness and politeness. Typical work: log and metric batch-pushes that aggregate and flush to S3 or an observability backend; SSL/TLS certificate and endpoint monitors that alert fast without paging on a single blip; session and token sweepers that expire stale rows; webhook retry queues; and git mirror or config pull jobs that keep read-only replicas warm. At 96 runs a day, a job that takes 30 seconds costs 48 minutes of daily CPU — cheap — but a job that silently fails sends 96 alert-noise opportunities, which is why the retry and deadline knobs below matter more at this cadence than people expect.",
          "The quarter-hour alignment also plays well with monitoring systems natively: most dashboards graph at 15-minute granularity, so a job firing on the quarter-hour makes its own success trail directly overlayable on business metrics. When you deliberately want to dodge that alignment — spreading load away from everyone else's :00/:15/:30/:45 — shift the minute to 9-59/15 and the whole schedule moves to :09/:24/:39/:54 without changing the interval.",
        ],
      },
      {
        heading: "The same schedule as a systemd timer or Celery beat entry",
        body: [
          "systemd expresses quarter-hour cadence as OnCalendar=*:0/15 (or *:15/30 style offsets), with the pairing .service unit holding the actual command — and systemctl list-timers showing the next fire time, which is the observability crontab never gave you. Celery beat writes it as crontab(minute='*/15') in the beat schedule, shipping the cadence in version control next to the task it triggers. Both inherit the same UTC-versus-local question as cron: systemd timers default to the machine's local timezone and accept OnCalendar=*:0/15 UTC to pin explicitly; Celery beat evaluates crontab in the worker's timezone unless timezone is configured in the app.",
          "On the managed-platform side, GitHub Actions runs \"*/15 * * * *\" schedules natively — with the documented caveat that scheduled workflows can be delayed or skipped entirely at busy times and during repo inactivity, so anything load-bearing needs a watchdog. Cloudflare Workers Cron Triggers take the same expression for edge jobs. The field-by-field breakdown and next-run table above validate the expression itself; the platform differences are purely in the wrapper.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why did my every-15-minutes job fire at :09 instead of :00?",
        answer:
          "Because the minute field says so: */15 means start-of-range stepping — :00, :15, :30, :45 — while 9-59/15 starts at minute 9 and steps by 15: :09, :24, :39, :54. Same interval, different phase. Offset forms are a deliberate anti-thundering-herd technique; if you did not intend the offset, write */15. The next-run table above always shows the exact fire times your expression produces.",
      },
      {
        question: "Is every 15 minutes too frequent for a database cleanup job?",
        answer:
          "It depends entirely on what one run costs and locks. At 96 executions a day, a cleanup that scans with an index and deletes in bounded batches is negligible; one that locks a hot table for seconds per run is not — you will see it in p99 latency as periodic spikes. Make the job idempotent, batch its deletes (LIMIT clauses or batched DML), and prefer low-traffic windows for heavy compaction. The cadence itself is cheap; the job's footprint is what you are budgeting.",
      },
    ],
  },
  "every-hour": {
    sections: [
      {
        heading: "Hourly jobs: the workhorse cadence",
        body: [
          "0 * * * * — top of every hour — is the default cadence for an enormous slice of production work: hourly digest and rollup jobs that aggregate events into summary tables; ACME-style certificate renewal checks; feed fetchers and scrapers that respect polite rate limits; backup verification and checksum passes; and the hourly log-rotation window many distributions still ship. The top-of-hour alignment means hourly jobs collide with each other and with everyone else's analytics batch — which is why 15 * * * * (quarter past) and 30 * * * * (half past) exist as first-class recipes in this directory rather than exotic variations.",
          "An hourly job runs 8,766 times a year (8,784 in leap years), so the economics differ from daily jobs in kind, not just degree. One wasted second per run is 2.4 hours of CPU a year; one wasted database round-trip is invisible, but a table scan is not. The reliable pattern is a job that checks whether work is due (a watermark row, a flag) and exits in milliseconds when it is not — letting you keep the simple hourly schedule while doing expensive work only when something changed.",
        ],
      },
      {
        heading: "Hourly across platforms: timers, CronJobs, and managed schedulers",
        body: [
          "systemd ships a dedicated alias for this one: OnCalendar=hourly is exactly the top-of-hour cadence, with journald logging and RandomizedDelaySec available for spreading load. Kubernetes takes \"0 * * * *\" verbatim in a CronJob — add concurrencyPolicy: Forbid when a run might exceed an hour, or you get a slow leak of overlapping pods. AWS EventBridge expresses it as cron(0 * * * ?) in its 6-field, UTC-only dialect (there is a dedicated EventBridge hourly recipe in this directory with the exact syntax). Celery beat writes crontab() with no arguments — hour='*', minute=0 is the default.",
          "The timezone question earns special attention on the hour boundary: an hourly job is usually meant to be timezone-neutral (every hour is every hour everywhere), but the DST transitions still bite once a year when a 1 AM or 2 AM fire happens twice or never on machines keeping local time. Servers pinned to UTC — the overwhelming default — never see this; a cron line inherited from a local-time-era server can. The timezone switcher in the simulator above shows exactly what your machine's TZ setting does to the schedule.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the difference between 0 * * * * and * * * * *?",
        answer:
          "The minute field. 0 * * * * fires once per hour, at minute 0 — the top of the hour, 24 times a day. * * * * * fires every single minute, 1,440 times a day. The difference is a 60x change in execution count, which is the most common copy-paste cron accident in existence: one stray asterisk turns an hourly rollup into a minute-level hammer. If a job suddenly seems to run constantly, check the minute field first.",
      },
      {
        question: "How do I run a job every hour but not at the top of the hour?",
        answer:
          "Move the minute field off zero: 17 * * * * fires at :17 every hour. This is the standard defense against the top-of-hour pile-up, where every cron on every server fires simultaneously at :00 — batch systems, databases, and APIs all see the same synchronized spike. The hourly-at-quarter-past, hourly-at-half-past, and hourly-at-quarter-to recipes in this directory exist precisely for this pattern.",
      },
    ],
  },
  "daily-at-midnight": {
    sections: [
      {
        heading: "Midnight jobs: the classic nightly batch",
        body: [
          "0 0 * * * is the most-written cron line in history, and its residents are the batch workload: full database backups and mysqldump/pg_dump runs; log rotation and archival (logrotate's own default); nightly ETL that folds the day's events into warehouse tables; retention sweeps that delete rows past their window; search-index rebuilds; and end-of-day financial or usage snapshots. Midnight is chosen because it is the lowest-traffic hour for most products — but it is also when every other nightly job runs, so databases see a synchronized backup-and-vacuum storm that operations teams know by heart.",
          "Two failure modes dominate midnight jobs. First, duration creep: a backup that took 20 minutes in year one takes three hours in year four, and now overlaps morning traffic — alert on runtime, not just exit code. Second, DST: on machines keeping local time, the 2 AM transition means one 23-hour day and one 25-hour day per year; a midnight job still fires daily, but anything scheduled between 1 and 3 AM can fire twice or not at all. UTC servers (the modern default) are immune; the timezone switcher above shows the difference for any zone you pick.",
        ],
      },
      {
        heading: "Nightly schedules on modern platforms",
        body: [
          "Kubernetes takes \"0 0 * * *\" directly, but the mature pattern for nightly batch is concurrencyPolicy: Forbid plus a generous activeDeadlineSeconds, because a nightly job that wedges should not still be running when the next one fires. systemd's OnCalendar=midnight (or the explicit *-*-* 00:00:00) pairs with Persistent=true — the setting that catches up a missed fire after downtime, which plain cron never does. Vercel Cron's canonical example is a daily schedule in vercel.json — crons run in UTC, and Hobby plans are limited to once-per-day precision, which is exactly this recipe's cadence.",
          "The managed-cloud version is usually better than cron for nightly work not because of the schedule but because of the surrounding contract: AWS EventBridge cron(0 0 * * ? *) into a Lambda or Step Functions state machine gives retries, DLQs, and observability that a bare crontab line does not. The expression is the same five fields you validate above; what changes is who guarantees the run. For anything that must not silently skip — billing, backups — that guarantee is the actual product feature.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Does 0 0 * * * mean midnight at night or noon?",
        answer:
          "Midnight at the start of the day: hour 0, minute 0 — 00:00, the boundary between one day and the next. Noon is 0 12 * * * (hour 12). The 24-hour clock maps directly onto cron's hour field, so 3 AM is 3, 3 PM is 15, and there is no AM/PM ambiguity — which is exactly why getting 11:30 PM wrong as 0 11 * * * (11 AM) is such a classic incident-report paragraph.",
      },
      {
        question: "What happens if the server is down at midnight when a daily cron job should run?",
        answer:
          "Nothing — the run is simply skipped forever. Classic cron has no catch-up: if the machine is off, suspended, or the cron daemon is dead at 00:00, that execution never happens and the next chance is the following midnight. That is why production nightly jobs use anacron or systemd timers with Persistent=true (both replay missed runs after boot), or managed schedulers with retry policies — and why idempotent job design matters whenever catch-up is possible.",
      },
    ],
  },
  "daily-at-9am": {
    sections: [
      {
        heading: "The 9 AM job: business-hours scheduling and its timezone trap",
        body: [
          "0 9 * * * is the schedule for everything aimed at the start of the business day: morning digest emails (yesterday's metrics, new signups, failed payments), daily standup-bot posts, report generation and delivery, and cache pre-warms timed so the first human traffic arrives at a warm system. Nine in the morning is a business-time concept — and that is the entire problem with the schedule: cron has no idea what a business hour is. The cron daemon evaluates 9 against the machine's clock, so 0 9 * * * means 9 AM wherever the server lives, and in 2026 that is usually UTC.",
          "The arithmetic is worth doing once and writing down: 9 AM in India is 3:30 AM UTC; 9 AM US Eastern is 13:00 or 14:00 UTC depending on daylight saving; 9 AM Central Europe is 7:00 or 8:00 UTC. Teams get this wrong in both directions — the schedule written as local time on a UTC server fires at the wrong hour, and a schedule corrected once drifts twice a year when DST flips. The simulator above computes the actual fire times for any timezone you select, which settles the argument in one click.",
        ],
      },
      {
        heading: "Scheduling 9 AM reliably across platforms",
        body: [
          "On a UTC server, 9 AM local must be expressed in UTC — 0 4 * * 1-5 for 9 AM in +05:30, or 0 13 * * 1-5 for US Eastern during standard time — and the DST drift is handled either by a CRON_TZ line (cronie), by scheduling in UTC and computing 'is it 9 AM somewhere relevant' inside the job, or by pinning the schedule to the recipient's zone in a proper scheduler. Kubernetes 1.27+ solves it directly with the timeZone: field on the CronJob; AWS EventBridge cannot — it is UTC-only by design, so the conversion is yours to do and test.",
          "For delivery-shaped work (emails, digests, alerts), the robust architecture separates schedule from send: one job (or a scheduler-native trigger) computes who should receive what now, and the send layer handles per-recipient timezones. That keeps the cron line boring — one fire, one decision — while the timezone logic lives where it is testable. The recipe's field breakdown above is the contract; everything downstream of it is your code's job.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How do I schedule a cron job for 9 AM in a specific timezone on a UTC server?",
        answer:
          "Convert once, encode the result: 9 AM IST is 0 3 * * * UTC (9 minus 5:30); 9 AM US Eastern is 0 13 * * * UTC in winter and 0 14 * * * in summer — a single static cron line cannot follow DST. Your options: cronie's CRON_TZ=Asia/Kolkata header before the job line, a scheduler with native timezone support (Kubernetes 1.27+ timeZone field, Quartz timeZone property, Celery CELERY_TIMEZONE), or schedule hourly and let the job check whether it is 9 AM in the target zone.",
      },
      {
        question: "Why did my 9 AM job start firing at 8 AM after a clock change?",
        answer:
          "Daylight saving moved the wall clock under a fixed cron expression. If the server keeps local time and the zone fell back, the hour field that meant 9 AM now means 8 AM local (or the reverse in spring) — the expression is unchanged, the wall clock moved. Servers running UTC never see this. The fix is structural: run the server in UTC and express business times in UTC explicitly, or use a scheduler with per-job timezone support instead of raw cron.",
      },
    ],
  },
  "weekdays-at-9am": {
    sections: [
      {
        heading: "Weekday-only 9 AM: the business-day trigger",
        body: [
          "0 9 * * 1-5 fires Monday through Friday at 9 AM — the schedule for standup and digest bots, daily report delivery, workday-morning cache pre-warms, and every internal tool that should stay quiet on weekends. The day-of-week field is where this one earns its FAQ entries: cron counts Sunday as 0 (or 7) through Saturday as 6, so 1-5 is Monday–Friday, and mixing 0-based and 1-based thinking is how a 'weekday' job ends up firing Sunday. The simulator above shows a full week of fire times, which settles the off-by-one instantly.",
          "The subtlety that bites weekday jobs is holidays: cron has no calendar awareness, so the standup bot posts through every public holiday and the report lands in empty inboxes on December 26. The standard design keeps the schedule dumb and gives the job the policy — check a holiday calendar (a table, a library, an API) on wake and exit early on excluded days. That keeps the cron line declarative and the exception logic versioned in code where it belongs, instead of editing crontabs every quarter.",
        ],
      },
      {
        heading: "Weekday schedules beyond the crontab",
        body: [
          "The platforms that wrap cron tend to inherit both its power and its day-numbering. Kubernetes takes \"0 9 * * 1-5\" verbatim — with timeZone available since 1.27 to pin the 9 AM to a real zone rather than the controller's clock. AWS EventBridge spells weekdays as cron(0 9 ? * MON-FRI *) in its 6-field dialect (there is a dedicated EventBridge weekdays recipe in this directory). Celery beat writes crontab(hour=9, minute=0, day_of_week='1-5') — accepting either numbers or names, where 'mon-fri' is the self-documenting form.",
          "Windows Task Scheduler, the platform that runs much of the corporate world, expresses this as a weekly trigger with Monday–Friday checkboxes rather than an expression — the same schedule in a different grammar. And for teams whose real requirement is 'every workday at 9 in each office's timezone,' the scalable answer is one schedule per zone or an hourly job with zone logic inside; a single cron line cannot mean nine different nines. The expression here is the starting point; the architecture decides how far it scales.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is Monday–Friday 1-5 or 0-4 in cron?",
        answer:
          "1-5. Cron's day-of-week field runs 0 (or 7) = Sunday, 1 = Monday, through 6 = Saturday, so 1-5 is Monday through Friday and 0,6 (or just 6, plus 0) covers the weekend. 0-4 would include Sunday. Names work too: MON-FRI is accepted by most modern cron implementations (cronie, Vixie derivatives, Quartz, EventBridge) and is immune to the off-by-one. The week-view in the simulator above shows exactly which days fire.",
      },
      {
        question: "How do I stop a weekday cron job from running on public holidays?",
        answer:
          "Cron cannot — it has no calendar concept, only fields. The accepted pattern is a guard inside the job: on wake, check a holiday table (a config file, a library like the Python holidays package, or an internal API) and exit early on excluded dates. Keep the cron line honest (weekdays) and the policy in code, so holiday rules are reviewed and versioned like everything else. Some schedulers offer calendar-aware schedules (Quartz calendars, ECS... none natively) — but a job-side guard is portable everywhere.",
      },
    ],
  },
  "every-minute": {
    sections: [
      {
        heading: "Every minute: the maximum cron frequency and its costs",
        body: [
          "* * * * * is cron's floor — 1,440 executions a day, one per minute. Legitimate residents are rare and small: liveness heartbeats that update a timestamp row another system watches, single-instance pollers pulling from a queue or mailbox, file watchers that would otherwise need inotify, and monitoring agents that need per-minute granularity. At this frequency the job's own weight dominates: 500 ms of runtime means the system spends 12 hours a day inside your job's process, and any lock the job takes is contended essentially always.",
          "The operational reality is that every-minute is usually the wrong tool worn smooth by habit. Polling a queue every minute when a message broker could push instantly; checking a file when inotify or fs.watch exists; recomputing state that could be event-driven — these are the refactors that delete the cron line entirely. When the cadence is genuinely needed, guard it: a distributed lock so only one node in a fleet actually runs, a runtime cap so a wedged job cannot stack 60 deep, and alerting on duration because at one-minute cadence a slow job is an outage wearing a schedule.",
        ],
      },
      {
        heading: "Per-minute scheduling on modern platforms",
        body: [
          "systemd timers go below the minute with OnUnitActiveSec=30s or OnCalendar=*:*:* for true per-minute fires, plus AccuracySec to trade precision for batching — by default systemd coalesces timers within a minute window, which is usually what you want and occasionally surprises people. Kubernetes CronJob documentation itself recommends against schedule: \"* * * * *\" for anything but trivial jobs (missed-fire accounting under load is explicitly called out); the platform-preferred shape is a Deployment with a sleep loop or a queue consumer instead.",
          "AWS EventBridge cannot schedule finer than one minute — cron(* * * * ? *) is its maximum rate, matching classic cron. Cloudflare Workers cron triggers do exactly per-minute. GitHub Actions runs \"* * * * *\" scheduled workflows but will disable them on repo inactivity, and its runners add minutes of startup latency — a per-minute Action is almost always a design smell. The field table above confirms the expression; whether the expression deserves to exist is the bigger question at this cadence.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is there anything faster than * * * * * in standard cron?",
        answer:
          "No — one minute is the resolution of the five-field format; there is no seconds field. Sub-minute scheduling requires a different mechanism: systemd timers (OnUnitActiveSec=15s), Quartz (six-field expressions with a leading seconds field — see the every-30-seconds Quartz recipe), a sleep-loop process, or an event-driven design that removes the timer entirely. The Quartz dialect exists precisely because classic cron cannot express seconds.",
      },
      {
        question: "Why is my every-minute cron job skipping runs?",
        answer:
          "Because a run overran. Cron does not run overlapping copies by default — while one instance is executing, the next minute's fire is skipped, silently. A job that takes 90 seconds executes roughly 24 times per hour, not 60. The fixes: make the job faster, make it async (enqueue and exit), or use flock-style locking with an explicit policy. On systems where a stuck job blocks the line, cron can also delay every job behind it — a 10-minute hang starves everything scheduled in that window.",
      },
    ],
  },
  "every-10-minutes": {
    sections: [
      {
        heading: "Ten-minute cadence: polling that respects limits",
        body: [
          "*/10 * * * * fires six times an hour — 144 runs a day — and it is the default interval for externally-facing polling precisely because it fits inside most API rate limits with room to spare. Common tenants: third-party API syncs (CRM to warehouse, payment status checks), email and webhook processors that batch for digestibility, DNS or certificate propagation checks, and status-page probes that need to be fresher than 15 minutes without being noisy. Six checks an hour is also the alerting sweet spot: an outage is detected within 10 minutes while a single failed check (one flaky network hop) does not page anyone.",
          "The offset variants matter more at ten minutes than anywhere else in the directory because */10's clock alignment (:00, :10, :20...) collides with a remarkable amount of infrastructure that batches on the ten-minute boundary. Shifting to 3-59/10 (:03, :13, :23...) costs nothing and removes the collision; the offset recipe in this directory exists for exactly this. And when the workload grows, ten-minute polling is the natural candidate for conversion to event-driven — a webhook plus reconciliation job on a slower schedule beats 144 daily polls that mostly discover nothing changed.",
        ],
      },
      {
        heading: "Ten-minute schedules in systemd, Kubernetes, and Django",
        body: [
          "systemd: OnCalendar=*:0/10 on a .timer unit, with the service unit holding the command — journald gives you per-fire logs, and systemctl list-timers shows the next three fire times, which is the debugging affordance crontab never had. Kubernetes: schedule: \"*/10 * * * *\" in a batch/v1 CronJob; the two settings that earn their keep at this cadence are concurrencyPolicy: Forbid (a ten-minute job that occasionally runs twelve minutes should never overlap itself) and a jobsHistoryLimit small enough to keep the API tidy.",
          "Django and Celery ship this as crontab(minute='*/10') in the beat schedule — note that Celery's crontab defaults to the app's timezone, which is the setting to verify before assuming UTC. GitHub Actions accepts \"*/10 * * * *\" with its usual caveat that scheduled workflows may be delayed several minutes under load — fine for reconciliation, wrong for anything latency-sensitive. Every platform here takes the identical five fields validated in the breakdown above; the wrapper changes, the expression does not.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the difference between */10 and 0,10,20,30,40,50 in the minute field?",
        answer:
          "Nothing functionally — both fire at :00, :10, :20, :30, :40, :50. */10 means 'starting at the field minimum, every 10th value'; the explicit list names each one. The step form is easier to read and modify; the list form lets you break alignment (0,13,27,41,55) or skip a specific slot (0,10,30,40,50 — skipping :20). Use */10 when the alignment is intentional and a list when you need irregular fires.",
      },
      {
        question: "How many times per day does an every-10-minutes cron job run?",
        answer:
          "144 times: six fires per hour (at :00, :10, :20, :30, :40, :50) across 24 hours. In a 31-day month that is 4,464 executions — a number worth knowing when you are budgeting API quota (144 daily calls against a per-endpoint limit), database load, or log volume. Each execution writing 10 log lines produces 1,440 lines a day from one job.",
      },
    ],
  },
  "every-30-minutes": {
    sections: [
      {
        heading: "Half-hourly: the half-way house",
        body: [
          "*/30 * * * * fires twice an hour at :00 and :30 — 48 runs a day — and it hosts the work that wants to be 'fairly fresh' without polling overhead: RSS and feed aggregation, metrics snapshot jobs between finer-grained scrapes, API token and session refreshes with 30-minute validity, price or inventory syncs, and CRM-to-warehouse reconciliation. At 48 executions a day, even a job costing several seconds is operationally invisible, which is why half-hourly is often chosen as the de-escalation cadence when an every-minute poll proves excessive.",
          "The :00/:30 alignment shares the top-of-hour collision problem with hourly jobs — half the fires land exactly when the world's batch jobs fire. 7-59/30 shifts to :07/:37; 5 and 35 gives :05/:35 by list form. The list form is worth knowing here specifically because */30's two-fire symmetry makes it the easiest cadence to hand-place: 12,42 is the same interval with the phase moved out of everyone's way. The offset variants in this directory cover the common choices.",
        ],
      },
      {
        heading: "Half-hourly on timers, CronJobs, and EventBridge",
        body: [
          "systemd: OnCalendar=*:0/30, or the more readable *-*-* *:00,30:00 form; both fire at :00 and :30. Kubernetes: \"*/30 * * * *\" verbatim — at 48 runs a day, the CronJob history settings are the main hygiene item, since default retention accumulates thousands of job objects a month on busy clusters. AWS EventBridge: cron(0/30 * * * ? *) in its 6-field form — with the standing EventBridge caveats that evaluation is UTC-only and the day fields require '?' in one position.",
          "For long-running half-hourly work, the platform-native pattern beats a bare timer: EventBridge → Step Functions for anything with multi-step retry; Cloudflare Cron Triggers for edge-side freshness; Celery beat (crontab(minute='*/30')) for in-process tasks. The choice among wrappers is about observability and retries, not the schedule — the five fields above are identical in all of them.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Does */30 mean every 30 minutes or every 30 hours?",
        answer:
          "Every 30 minutes. A step value applies within a single field and never crosses field boundaries: */30 in the minute field means minute 0 and minute 30 of every hour — 48 fires a day. The same */30 in the hour field would mean hour 0 only (30 is outside the 0-23 hour range), firing once a day at midnight — a real copy-paste bug when the minute and hour positions get swapped. Field position determines meaning; the breakdown table above keeps every field labeled.",
      },
      {
        question: "How do I run every 30 minutes offset from the hour, like at :10 and :40?",
        answer:
          "Use a list: 10,40 * * * * fires at :10 and :40. The step form 10-59/30 also works — starting at minute 10, stepping 30 within the 10-59 range gives :10 and :40. This offset pattern is the polite-scheduling move that avoids the :00/:30 batch collisions; the every-15-minutes-offset recipe in this directory demonstrates the same technique at a finer cadence.",
      },
    ],
  },
  "daily-at-8am": {
    sections: [
      {
        heading: "8 AM daily: pre-office warmups and early reports",
        body: [
          "0 8 * * * sits an hour before the typical workday: overnight-build summaries ready for the morning standup, pre-office cache and search-index warmups so 9 AM traffic arrives warm, daily digest emails with an 8 AM send time that lands near the top of the inbox, and financial closeouts stamped with an 8 AM date boundary. Scheduling at 8 rather than 9 gives the job an hour of runway — a report that occasionally runs 40 minutes still lands before its readers do, which is the margin that separates 'morning report' from 'apology email'.",
          "As with every business-hour schedule, the timezone question is the real work: 8 AM is a wall-clock concept and cron reads the machine's clock. 8 AM IST is 02:30 UTC; 8 AM US Eastern is 12:00/13:00 UTC; 8 AM CET is 07:00/08:00 UTC. On a UTC server the expression must encode the converted time, and any DST-observing target zone needs either a per-zone schedule, a scheduler with timezone support, or an hourly job with zone logic inside. The simulator's timezone picker shows the fire times for whichever zone the job is actually meant for.",
        ],
      },
      {
        heading: "Running the 8 AM job on schedulers that scale",
        body: [
          "For multi-timezone products the architecture beats the expression: a scheduler-native daily trigger (EventBridge cron(0 8 * * ? *), Kubernetes \"0 8 * * *\" with timeZone set since 1.27, Vercel's once-daily cron) fires one job that computes the recipient list and per-zone send times, then dispatches. That single 8 AM trigger becomes '8 AM wherever each user is' without 200 cron lines — and the timezone logic is testable code rather than crontab archaeology.",
          "The reporting jobs at this hour share one operational duty: they are the first thing that breaks visibly when upstream data is late. An 8 AM report that reads yesterday's warehouse tables inherits the warehouse's SLA — if the ETL slipped, the report faithfully publishes wrong numbers on time. The reliable pattern is a data-freshness check at job start (watermark timestamp) with a fail-fast-and-alert path, so the 8 AM job is the alarm for upstream delay rather than its cover-up.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How do I write 8 AM local time if my server runs UTC?",
        answer:
          "Convert the wall time to UTC and encode it. 8 AM IST (UTC+5:30) is 30 2 * * * in UTC; 8 AM US Eastern is 0 12 * * * UTC in winter, 0 13 * * * in summer; 8 AM CET is 0 7 * * * UTC in winter, 0 6 * * * in summer. A fixed line cannot follow DST — use cronie's CRON_TZ, Kubernetes' timeZone field, Quartz's timezone property, or schedule hourly with in-job zone checks. The simulator above with the timezone picker computes the conversion for any zone.",
      },
      {
        question: "Should the daily report job run at 8 AM or midnight when data arrives overnight?",
        answer:
          "Run it as late as safely possible before readers arrive — 8 AM beats midnight because overnight ETL has a full window to finish, and the report reads fresh data rather than racing it. Keep a freshness check at job start: verify the upstream watermark (last successful load time) and fail loudly if it is stale, because an on-time report built on late data is worse than a late report. Midnight scheduling makes sense only when the job must not collide with anything else on the box.",
      },
    ],
  },
  "every-monday-at-9am": {
    sections: [
      {
        heading: "Monday 9 AM: the weekly kickoff trigger",
        body: [
          "0 9 * * 1 fires once a week — 52 times a year — and hosts the kickoff workload: weekly metric digests and business-review reports, sprint-start automation (board resets, ticket rotations), Monday standup-bot summaries, weekly newsletter generation, and database maintenance windows light enough for business hours (index rebuilds on replicas, VACUUM ANALYZE). At one fire a week the runtime budget is nearly unlimited — a job may run an hour without anyone noticing — but the blast radius of a miss is maximal: a skipped weekly job is invisible until someone asks where Monday's numbers are, a week later.",
          "That miss-visibility asymmetry defines the operational duty: weekly jobs need success alerting far more than daily ones, because cron's default silence compounds over seven days. It also makes the DST arithmetic matter more — 9 AM Monday in a DST zone moves twice a year relative to UTC, and a UTC-encoded 'correction' drifts the other way. The Monday field itself is the classic off-by-one: day 1 is Monday (Sunday is 0 or 7), and 0 9 * * 1 miswritten as 0 9 * * 0 quietly becomes a Sunday job nobody reads.",
        ],
      },
      {
        heading: "Weekly schedules with day names across platforms",
        body: [
          "Names kill the off-by-one: most modern cron implementations, Quartz, EventBridge, and Celery all accept MON (or Monday in some) in the day-of-week field — 0 9 * * MON reads the way it fires. Kubernetes takes \"0 9 * * 1\" with the same numbering and, since 1.27, a timeZone field to pin the 9 AM. AWS EventBridge writes it cron(0 9 ? * MON *) — six fields, '?' mandatory in one day position, UTC only. Celery beat: crontab(hour=9, day_of_week='monday') in the schedule dictionary.",
          "For 'last Monday of the month' and 'every other Monday' variants — questions every weekly schedule eventually attracts — plain cron cannot express them: the day-of-week field has no ordinal, no parity. The platform answers: Quartz (2#1 style ordinals, see this directory's first-Monday recipe), EventBridge's L/W modifiers, or the standard job-side guard (wake Monday, check the date, maybe exit). The weekly field table above covers what cron can say; the rest is architecture.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is Monday day 1 or day 0 in cron?",
        answer:
          "Monday is 1. Cron's day-of-week field counts 0 = Sunday (7 is also Sunday in most implementations), 1 = Monday, through 6 = Saturday — so 0 9 * * 1 is Monday at 9 AM and 0 9 * * 0 is Sunday, the classic wrong-weekday bug. Most modern cron implementations also accept names: 0 9 * * MON fires identically and cannot be miscounted. Quartz flips the convention — in Quartz, 1 = Sunday and 2 = Monday — which is the trap when moving schedules between the two (see the platform-specific recipes).",
      },
      {
        question: "How do I run a job every other Monday?",
        answer:
          "Standard cron cannot express fortnightly parity — there is no 'week number' concept in the five fields. The three workarounds: have the job keep state (touch a timestamp file or database row and exit unless 13+ days have passed — scheduled 0 9 * * 1); compute ISO week parity inside the job (odd/even week numbers, with the caveat that ISO weeks and calendar years misalign at boundaries); or use a scheduler with richer triggers — Quartz calendars, EventBridge with a state-machine guard, or Airflow with a custom schedule. The state-file pattern is the most portable and the most debuggable.",
      },
    ],
  },
  "first-day-of-month": {
    sections: [
      {
        heading: "Month-start jobs: billing, closeouts, and retention",
        body: [
          "0 0 1 * * fires at midnight on the first of every month, and its workload is the calendar-driven core of the business: billing runs and invoice generation, subscription renewals and quota resets, monthly report snapshots (the 1st is the natural 'as of' boundary), data-warehouse partition rotation, and retention enforcement that deletes the month of data now past its window. Month-start differs from every other cadence in one structural way: the interval between fires is 28, 29, 30, or 31 days — variable — which breaks every naive 'days since last run' calculation a job might do.",
          "February is the stress test. A job assuming 30-day months drifts every month; a billing job that prorates on 'days in period' must ask the calendar how long the period actually was (28 in common years, 29 in leap years, and leap-year logic itself is a known bug farm). The 1st also collides with the weekend problem: a month starting Saturday means billing and reports land in empty inboxes, which is why many teams schedule the business action for the 1st but deliver notifications on the first business day — a policy the job implements, not the cron line.",
        ],
      },
      {
        heading: "Month-start across schedulers — and the last-day problem",
        body: [
          "Every platform expresses the first of the month directly: 0 0 1 * * in cron and Kubernetes; cron(0 0 1 * ? *) in EventBridge; OnCalendar=*-*-01 00:00:00 in systemd; crontab(day_of_month='1') in Celery. The interesting sibling problem is the LAST day of the month, which five-field cron cannot express (there is no 31st in every month) — Unix workarounds use the 28-31 guard-day pattern (see this directory's month-end-guard recipe), while Quartz, EventBridge, and CloudWatch scheduled expressions all have a native L modifier. If your job is really a month-end job, the L-bearing dialects are the honest answer.",
          "Month-start jobs are also the natural home of the idempotency discipline: they run rarely, touch money, and will inevitably be re-run manually after a bad deploy. The reliable pattern is a run ledger — one row per (job, month) with status — written before work begins, so a re-run resumes or refuses cleanly instead of double-billing. Cron guarantees the schedule; only the job can guarantee the semantics, and monthly is the cadence where that distinction pays rent.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How do I run a cron job on the last day of every month?",
        answer:
          "Standard five-field cron cannot — day-of-month 31 does not exist in every month, and there is no 'last day' token. The Unix workaround is the guard-day pattern: schedule on days 28-31 (0 0 28-31 * *) and have the job check whether tomorrow is the 1st, exiting early if not — see this directory's month-end-guard recipe for the exact form. Quartz and AWS EventBridge support a native L: 0 0 L * ? in Quartz fires on the last day directly, making them the cleaner answer when the dialect is yours to choose.",
      },
      {
        question: "Does 0 0 1 * * run at midnight or at 1 AM?",
        answer:
          "Midnight at the start of the 1st: minute 0, hour 0, day-of-month 1 — 00:00 on the first of each month. The day field here is day-of-MONTH (1-31), not day-of-week; the two day fields occupy positions 3 and 5 respectively, and mixing them up turns a monthly job into a weekly one (0 0 * * 1 is Monday). The field table above labels each position explicitly, and the simulator's next-run list confirms you are looking at monthly fires.",
      },
    ],
  },
  "never-runs": {
    sections: [
      {
        heading: "Why 0 0 31 2 * never fires: February only has 28-29 days",
        body: [
          "The expression 0 0 31 2 * is syntactically valid in every dialect — five legal fields, every value in range — and describes a fire time that cannot exist: midnight on February 31st. No year since the calendar reform has had one, and none ever will. Vixie cron (the Debian, Ubuntu, RHEL, and macOS default) parses it without complaint and simply never matches a date against it, which is precisely what makes it useful: a job line that looks scheduled to any reader but can never execute. Whether other daemons behave the same way is the first thing to check — Quartz and AWS EventBridge validate day-of-month against the month and reject 31 FEB outright with a parse error, and GitHub Actions rejects the equivalent schedule at workflow-lint time, so the pattern is a Unix-cron idiom, not a portable one.",
          "The expression earns its keep in two real situations. First, disabling a job without deleting it: commenting out a crontab line works, but a line that stays uncommented keeps its syntax highlighting, its documentation, and its place in the file — and teams who comment lines out routinely lose them. Scheduling a retired job at February 31st keeps the line visible, keeps 'why was this here?' answerable, and makes re-enabling a one-character-per-field edit back to the real schedule. Second, it documents intent in shared files: a job that must not run under the current configuration (a migration script kept for rollback, an experiment paused mid-incident) reads as explicitly parked rather than accidentally broken.",
        ],
      },
      {
        heading: "Deliberately never-running cron jobs: legitimate uses and safer alternatives",
        body: [
          "The pattern has honest critics, and they are half right. A schedule that never fires is a config value that lies about itself: monitoring that checks cron syntax will pass it, new teammates will assume it works, and nothing in the file says 'this is a tombstone' unless a comment says so. If the goal is simply to stop a job, the sharper tools are the ones built for it — comment the line and leave a dated note, move the script out of the scheduler's path, systemctl disable --now for timer-based services, or concurrencyPolicy: suspend via kubectl patch on a Kubernetes CronJob (the schedule stays, execution provably stops, and the state is visible in kubectl get cronjobs). Those options carry their disabled status in the system's own interface rather than in a trick of arithmetic.",
          "Where a never-expression remains genuinely useful is exactly where those tools do not reach: a single shared crontab with no systemd unit, no Kubernetes object, and no deployment pipeline — the dozens of small servers where cron is still the only scheduler. There, 0 0 31 2 * is the cheapest reversible off-switch that survives reviews and diffing. If you use it, mark the line: '# PARKED (never fires — Feb 31 does not exist): <original schedule>' so the real schedule is one copy-paste away. For platforms that validate the expression, the equivalent trick is an explicit far-future year — EventBridge's cron(0 0 31 2 ? * 2099) fires once next century, and Quartz accepts the same year field — which passes validation while remaining, for operational purposes, a job that never runs.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the cron expression that never runs?",
        answer:
          "0 0 31 2 * — midnight on February 31st. February has 28 days (29 in leap years), so day-of-month 31 in month 2 matches no date that will ever occur, and the job never executes. It parses as valid five-field syntax in Vixie-compatible crons (Linux, macOS), which is why it works as a way to park a job without deleting it. Two caveats: some schedulers validate day-of-month against the month and reject it — Quartz and AWS EventBridge throw a parse error, so use their year field instead (0 0 31 2 ? * 2099) — and a parked line should carry a comment naming the original schedule so re-enabling it is a copy-paste, not an archaeology project.",
      },
      {
        question: "Why won't my scheduler accept 0 0 31 2 * as a cron expression?",
        answer:
          "Because not every scheduler trusts the operator to know the calendar. Quartz and AWS EventBridge validate field combinations at parse time and reject day-of-month 31 paired with month 2 as an impossible date; GitHub Actions' workflow parser does the same for its schedule key. Plain Unix cron is deliberately dumber — it stores five fields and evaluates them per-minute against real dates, so an unmatchable combination is simply never selected, no error, no log line. The result: the same text is a valid tombstone on a Linux server and a broken config in a Quartz scheduler. Portability-minded teams pick the explicit alternatives — commented-out lines, Kubernetes suspend, or the far-future year form — so the disable intent travels across platforms without rewriting.",
      },
    ],
  },
  "every-4-hours-offset": {
    sections: [
      {
        heading: "Why 30 */4 beats */4 for shared infrastructure",
        body: [
          "The two expressions fire six times a day at the same interval, but on different minutes: 0 */4 * * * lands exactly on 00:00, 04:00, 08:00, 12:00, 16:00, and 20:00 — the same six instants every other four-hourly job on the planet uses, because */4 in the hour field means 'start at 0, step by 4'. Adding the explicit minute — 30 */4 * * * — slides the whole schedule to 00:30, 04:30, 08:30, 12:30, 16:30, 20:30 without changing the interval. On any shared target, that thirty-minute offset is the entire point: database maintenance windows, API rate limits, and upstream service restarts cluster on the hour and half-hour, and a poller that lands at :30 of every fourth hour collides with none of them by construction rather than by luck.",
          "The offset also buys diagnostic clarity. When a four-hourly job fires at the top of the hour, its execution is confounded with every hourly, half-hourly, and quarter-hourly job in the fleet — log volume spikes, connection pools saturate, and slow runs are indistinguishable from slow neighbors. Move the job to :30 and its logs occupy a quiet band; latency and error traces for that window belong to one job, not a herd. The cost is equally real and worth stating: the schedule is now surprising — a reader scanning the crontab sees 30 in the minute field and must know that 30 */4 means 'every fourth hour at half past', not 'at 30 minutes past some other interval'. One comment in the crontab settles it; the plain-English translation above is generated from the expression, so what you see there is exactly what the daemon computed.",
        ],
      },
      {
        heading: "Every four hours on other schedulers: systemd, Kubernetes, and EventBridge forms",
        body: [
          "The same six-fires-a-day cadence translates directly. systemd expresses it as OnCalendar=*-*-* 00/4:30:00 — the 00/4 hour repetition carries the every-four-hours semantics, and the :30 keeps the offset; systemctl list-timers shows the next transitions. Kubernetes CronJobs accept the cron syntax verbatim — schedule: \"30 */4 * * *\" — and, since 1.27, a timeZone field, which matters at this cadence because six fires a day in UTC drift visibly against a local business day when the offset between them is not a multiple of four hours. AWS EventBridge needs the six-field form with '?' in one day field: cron(30 */4 * * ? *), evaluated in UTC, with the year field trailing. Quartz is the trap: its step in the hour field counts the same way, but its seconds field comes first — 0 30 0 */4 * ? — and forgetting the leading seconds zero or misplacing the mandatory '?' between the two day fields is the most common porting error.",
          "Operational notes specific to a six-fire cadence: it is short enough that a failed run self-heals within four hours and rare enough that each run should be worth alerting on — the right monitoring posture is a heartbeat check (did the job's last-run timestamp advance past two intervals?) rather than per-run alarms. The interval is also longer than most default timeouts, so a hung run overlaps its successor exactly once before anyone notices; set concurrencyPolicy: Forbid in Kubernetes or use a lockfile in plain cron to make the overlap impossible rather than merely unlikely. The simulator above shows the next fires in your timezone — paste the expression and confirm the :30 phase lands where your infrastructure expects it.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What times does 30 */4 * * * actually fire?",
        answer:
          "At half past every fourth hour: 00:30, 04:30, 08:30, 12:30, 16:30, and 20:30 — six runs per day. The hour field */4 selects hours 0, 4, 8, 12, 16, 20 (starting at 0 and stepping by 4), and the minute field 30 pins each fire to half past. The schedule repeats in the daemon's timezone — UTC on most servers, local time where the crontab or Kubernetes timeZone field says otherwise — so the wall-clock times shift with the zone. The next-run table above is computed from the same field logic the daemon uses, so the six timestamps shown are exactly the ones a Linux crontab will honor.",
      },
      {
        question: "How do I run a job every 4 hours starting at a different minute?",
        answer:
          "Pin the minute and keep the step form in the hour field: <minute> */4 * * * — so 15 */4 * * * fires at quarter past every fourth hour (00:15, 04:15, 08:15, …) and 30 */4 * * * at half past. To offset which hours the cycle lands on rather than the minutes, give the hour field a range with a step: 0 1-23/4 * * * starts the cycle at 01:00 and fires at 01:00, 05:00, 09:00, 13:00, 17:00, and 21:00. Both forms are standard five-field cron, and the every-2-hours-offset recipe in this directory shows the same technique at a different cadence — paste any variant into the simulator above and the field table and next-run list confirm the times it will actually fire.",
      },
    ],
  },
  "every-15-minutes-offset": {
    sections: [
      {
        heading: "Why 7-59/15 exists: phase control without changing the interval",
        body: [
          "The step form in a cron field always anchors at the start of the range: */15 means 'start at 0, step by 15' and lands on :00, :15, :30, :45. Writing 7-59/15 keeps the same every-fifteen-minutes interval but moves the anchor to minute 7, so the fires land at :07, :22, :37, :52 — still four per hour, still 96 a day, but on a phase that almost nothing else in the world uses. That is the entire point: :00/:15/:30/:45 is where everyone's batch jobs, monitoring rollups, and certificate checks fire, and a poller that lands on those exact seconds contends with all of them for CPU, database connections, and API quota.",
          "The offset buys two concrete things. Load isolation: your four fires per hour now occur in quiet bands on every shared system you touch, so latency spikes in your logs belong to your job, not to the synchronized herd. Diagnostic clarity: when you correlate a slow run with system metrics, the 10-minute window around :07 contains only your workload. The cost is equally real: dashboards that aggregate at quarter-hour boundaries will straddle your fires two-to-one, so if you graph job outcomes against minute-aligned panels, either accept the split buckets or move the dashboard, not the job.",
        ],
      },
      {
        heading: "Staggering a fleet of pollers on the same interval",
        body: [
          "The technique generalizes when more than one process polls the same interval. Three pollers at */15 all fire simultaneously; the same three at 4-59/15, 9-59/15, and 14-59/15 fire at :04/:19/:34/:49, :09/:24/:39/:54, and :14/:29/:44/:59 — an even five-minute interleave with no coordination beyond three different range starts. The rule is mechanical: to split an N-minute interval across K workers without collision, pick K distinct range starts separated by less than N/K minutes, and each worker keeps its own anchor for as long as the crontab stays stable.",
          "One caveat keeps this honest: the offset is per-line, not per-host. Copying the same crontab to ten servers reproduces the synchronized herd ten-fold regardless of the range you picked, so true fleet isolation needs either per-host crontabs (configuration management territory), jitter inside the job, or a distributed lock that elects a single runner per fire. The expression above solves the phase problem; only the deployment layer solves the duplication problem.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the difference between 7-59/15 and */15?",
        answer:
          "Interval and count are identical — both fire four times per hour, 96 times per day. The difference is the phase: */15 anchors at 0 and fires at :00/:15/:30/:45; 7-59/15 anchors at 7 and fires at :07/:22/:37/:52. The range-start form exists precisely because */N cannot express any other phase — if you want the interval without the crowd, you shift the anchor by writing an explicit range.",
      },
      {
        question: "How many times per day does 7-59/15 fire, exactly?",
        answer:
          "96 times. Starting at minute 7 and stepping by 15 within 0-59 yields 7, 22, 37, 52 (67 would be out of range), so four fires per hour across 24 hours. The same arithmetic applies to any 15-minute offset: the hour always contains four members of the sequence, just at different minutes. The next-run table above shows the four per-hour times your expression actually produces.",
      },
    ],
  },
  "every-15-minutes-during-business-hours": {
    sections: [
      {
        heading: "What */15 9-17 actually computes: range plus step, independently",
        body: [
          "The two fields do separate jobs and combine multiplicatively: */15 in the minute field selects :00, :15, :30, :45 of every hour, and 9-17 in the hour field selects the nine hours from 9 AM through 5 PM inclusive — so the page fires 36 times per day, at 09:00 through 17:45. People frequently misread the hour range as exclusive or as 'up to 4:59' — it is neither: 17 is a member of 9-17, and the last fire of the day is at 5:45 PM. If the requirement is to stop at 5 PM sharp, the honest expression is */15 9-16, whose final fire is 16:45.",
          "Who lives on this schedule: internal tooling that only matters while staff can react (build queues, ticket routers, license servers); development and staging environments where every-15-minutes syncs run during work hours and the machine idles overnight; and support-hours automation — anything that would generate pages nobody is around to receive at 3 AM. The overnight gap is a feature, but it must be designed for: state that accumulates between 17:45 and 09:00 arrives as one lump on the first morning fire, so the job should process that backlog bounded and idempotently rather than assuming its usual 15-minute delta.",
        ],
      },
      {
        heading: "Whose business hours? The timezone and calendar caveats",
        body: [
          "9-17 means 9 to 5 wherever the daemon's clock lives — on a UTC server that is 9 AM to 5 PM UTC, which is 4:30 AM to 12:30 PM in India and 5 AM to 1 PM in New York during standard time. Teams that genuinely need office-window behavior pin the schedule to a zone: cronie's CRON_TZ header, Kubernetes 1.27+ timeZone, Quartz's time zone property, or a scheduler that supports per-job zones. There is no DST-proof single line for '9 to 5 local' on a UTC box — the choice is static UTC math with twice-yearly review, or a zone-aware scheduler.",
          "The second caveat is the calendar: 9-17 includes Saturdays, Sundays, and public holidays, because the day-of-week field is still *. A schedule meant for the workweek needs the range duplicated with a day restriction — */15 9-17 * * 1-5 — which is exactly the expression this recipe pairs with business hours. The simulator above honors every field, so pasting the day-restricted form and stepping through a weekend shows the silence you intended.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Does 9-17 in cron include 5 PM?",
        answer:
          "Yes — cron ranges are inclusive on both ends, so 9-17 covers nine full hours and the schedule fires at 09:00, 09:15, …, 17:45, with 17:45 the last fire of the day inside the range. To finish at 5 PM sharp rather than 5:45, write */15 9-16. To add the 5:00 PM fire exactly, use an explicit list: 0,15,30,45 9-16 * * * plus a separate line — or accept that the list form 0,15,30,45 with hours 9-17 gives the same 36 fires as the step form.",
      },
      {
        question: "How do I restrict this schedule to weekdays only?",
        answer:
          "Add the day-of-week range: */15 9-17 * * 1-5 fires every 15 minutes from 9 AM to 5:45 PM, Monday through Friday, and stays silent on weekends and holidays (cron has no holiday concept — guard inside the job against a holiday calendar if you need those excluded too). Without the day field, the expression runs 36 fires on Saturday and Sunday as well, which is the most common surprise when this schedule is deployed without reading the final field.",
      },
    ],
  },
  "every-10-minutes-between-9am-and-5pm": {
    sections: [
      {
        heading: "Windowed polling: why ten minutes only while people are awake",
        body: [
          "*/10 9-17 * * * is the schedule for data that must be fresh during working hours and is allowed to be sixteen hours stale overnight: payment-gateway reconciliation against systems whose support staff keep business hours, market-hours data feeds that close at the bell, customer-record syncs where an overnight failure cannot be acted on until someone arrives, and dashboards projected on office screens that nobody watches after 6 PM. The arithmetic: six fires per hour across nine hours — 54 per day — versus the 144 a round-the-clock */10 would spend, a 62% reduction in API calls, log volume, and failure alerts for a workload that mostly sleeps when its users do.",
          "The design duty this cadence creates is gap tolerance. Between the 17:50 fire and the 09:00 fire lies a 15-hour window in which everything that happened upstream arrives at once: a sync that assumes its usual ten-minute delta will mis-handle the overnight backlog unless it keys on timestamps or watermarks rather than 'changes since last run'. Jobs that manage it well mark their data with a freshness timestamp so downstream consumers can distinguish morning-stale from morning-fresh; jobs that manage it badly produce a 9:00 AM spike of duplicate processing that looks, in every monitoring panel, exactly like a bug.",
        ],
      },
      {
        heading: "The boundary semantics people get wrong",
        body: [
          "Both fields' edges are worth stating precisely. The minute step */10 anchors at zero, so within the window the fires are :00, :10, :20, :30, :40, :50 — the first fire of the day is exactly at 09:00:00, simultaneous with every other top-of-hour job, and the last is 17:50, leaving ten minutes of coverage before the 5 PM boundary rather than a fire at it. If coverage up to 17:59 matters, extend the hour range (9-17 with a 17:50 last fire, versus a list like 9-16 plus explicit 17:00 handling) — the step form cannot land a fire on the range's final wall-clock minute unless the range end happens to be a step member.",
          "The hour range is inclusive of both ends: 9-17 contains 9 and 17. A schedule written '9 AM to 5 PM' in prose and */10 9-17 in cron therefore covers nine hours, not eight — the fence-post error that quietly produces ten extra fires per day (a fire at 17:00-17:50 that the author believed was excluded). The field-by-field table above renders exactly these memberships; when a boundary dispute arises in review, the simulator settles it in seconds.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why doesn't my */10 9-17 job fire at 8:50 AM?",
        answer:
          "Because the hour range is 9-17: hours 8 and below are outside the window entirely, so the day's first fire is 09:00:00 sharp. A schedule that must begin before the hour (say 8:50 through 17:50) cannot be expressed as one step-in-range — write two lines (*/10 8-16 * * * plus */10 9-17 * * * would double-fire; the clean forms are a minute list or explicit hour lists). Most of the time the 09:00 start is actually intended, and the 8:50 expectation comes from conflating 'nine to five' with 'eight hours of coverage'.",
      },
      {
        question: "How many runs per day is every 10 minutes between 9 and 5?",
        answer:
          "54: six fires per hour (:00, :10, :20, :30, :40, :50) across nine inclusive hours (9 through 17). Over a five-day week that is 270 executions, and over a month roughly 1,620 — numbers worth having when negotiating API rate limits, since a ten-minute poller inside business hours consumes quota at the same moments your users' traffic does. If the window should track weekends off, add 1-5 to the day-of-week field and the count drops to weekdays only.",
      },
    ],
  },
  "every-even-minute": {
    sections: [
      {
        heading: "0-59/2 versus */2: what the explicit range teaches",
        body: [
          "Functionally these two expressions are the same schedule: */2 in the minute field is defined as 'start at the field minimum (0), step by 2', producing 0, 2, 4, …, 58 — thirty fires per hour, 720 per day — which is exactly what 0-59/2 enumerates. So why write the range form? Because it documents the anchor. A reader meeting */2 must recall that steps anchor at zero; a reader meeting 0-59/2 sees the anchor written down. The explicit form also generalizes to the schedule */2 cannot express: 1-59/2 fires every odd minute (:01, :03, …, :59) — there is no star form for odd minutes, because */N is hardwired to the range minimum.",
          "That asymmetry is the real lesson of this page: the range-with-step is cron's general tool for phase control, and the star form is just its zero-anchored special case. Once internalized, the whole family reads mechanically: 0-59/5 is */5; 3-59/5 is the every-five-minutes-at-:03 pattern; 0-58/2 and 1-59/2 interleave to cover every minute from two independent jobs without collision. Any two of these even/odd partners can share a target safely — the classic pairing when migrating a poller with zero downtime: run the new job on odd minutes, retire the old one from even minutes, and the two never overlap.",
        ],
      },
      {
        heading: "The load profile of 30 fires per hour",
        body: [
          "Every-even-minute is half of every-minute, and inherits half its problems. 720 executions a day leave a job's own startup cost as the dominant expense: 400 milliseconds of process spawn per run is nearly five hours of daily CPU before any real work happens. The residents that justify the cadence are the same small, stateless pollers that justify * * * * * — heartbeats, queue peeks, watchdog checks — with the addition of one genuinely useful pattern: splitting a former every-minute job across two instances, one taking even minutes and one odd, to halve per-node load without changing anyone's freshness guarantees.",
          "Operationally, guard the same four edges as the minute-level recipes: a distributed lock so one node in a fleet wins each fire, a runtime cap well under two minutes so a wedged run cannot collide with its next slot, duration alerting because at this cadence slowness equals outage, and the knowledge that cron skips (never queues) a fire that lands while the previous run is still executing — a 90-second job on even minutes effectively becomes a 90-second job on a three-minute schedule. The next-run table above shows the skip-free ideal; your runtime metrics show reality.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How do I run a cron job every odd minute?",
        answer:
          "1-59/2 * * * * — start at minute 1 and step by 2, yielding :01, :03, :05, …, :59. The star form cannot express this: */2 is defined to anchor at 0, and cron has no 'offset the anchor' operator other than writing the explicit range. This even/odd pairing is also a zero-overlap migration tool: old job on 0-59/2, new job on 1-59/2, and the two schedules never share a minute.",
      },
      {
        question: "Is there any difference between 0-59/2 and */2?",
        answer:
          "None — both fire at every even minute, 30 times per hour. */2 is shorthand whose definition ('step from the field minimum') makes it identical to 0-59/2 by construction. The explicit range earns its verbosity only when the anchor moves (1-59/2, 4-59/2) or when you want the phase documented for the next reader. Semantically they are one schedule written twice; pick per crontab, not per mixed convention.",
      },
    ],
  },
  "hourly-at-quarter-past": {
    sections: [
      {
        heading: "Slot allocation: giving each hourly job its own minute",
        body: [
          "15 * * * * fires once per hour at :15 — and in a fleet with several hourly jobs, that specificity is its purpose. Four hourly residents on one machine can divide the hour cleanly: the metric rollup at :00, the health-check sweep at :15, the queue drainer at :30, the cache warmer at :45. Slot allocation is the low-tech answer to a problem that otherwise produces confounded logs, connection-pool contention, and mystery latency spikes at the top of the hour — because :00 is where every unthinking hourly job on Earth runs, and the herd is real.",
          "The quarter-slots are also where human-readable schedules and machine schedules meet: :15 past the hour is late enough that a job consuming the previous hour's complete data is safe (data written at :59:59 has landed well before), yet early enough that its outputs are ready mid-hour for the half-past consumers. That producer-consumer staggering — raw data lands on the hour, rollups run quarter past, dashboards refresh half past, alerts evaluate quarter to — is the quiet architecture behind most operations dashboards, and it is built entirely out of minute fields like this one.",
        ],
      },
      {
        heading: "Reading the expression: fixed minute, wildcard hour",
        body: [
          "The grammar is worth internalizing because it inverts the step form: here the minute field is fixed (15) and the hour field is the wildcard, so the schedule fires at 00:15, 01:15, …, 23:15 — 24 times a day, always at the same offset within each hour. Newcomers occasionally write 15 in the hour position by mistake (hour 15 = 3 PM, once daily), which is why the field table above exists: position decides meaning, and the human-readable line under the expression is generated from the same parser the daemon uses.",
          "Timezone and DST behave as they do for every hourly schedule: the fire is timezone-neutral in the sense that every hour is every hour, but servers keeping local time see the 1-to-2 AM fire doubled or deleted on transition nights (US zones in March and November). UTC machines — the modern default — are immune. Platforms translate directly: systemd OnCalendar=*:15, Kubernetes schedule: \"15 * * * *\", EventBridge cron(15 * * * ? *), Celery crontab(minute=15). The expression is the contract; the wrapper is a detail.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How do I stop my hourly jobs all running at the same time?",
        answer:
          "Give each one a distinct minute: 0 * * * *, 15 * * * *, 30 * * * *, 45 * * * * for four jobs — or break the quarter alignment entirely (7, 23, 41) if the contention is with other teams' jobs rather than your own. The intervals stay hourly; only the phase moves. This slot allocation costs nothing, needs no tooling, and is the first fix to try before reaching for queues, locks, or schedulers when the top-of-hour load spike appears.",
      },
      {
        question: "What times does 15 * * * * run each day?",
        answer:
          "At fifteen past every hour: 00:15, 01:15, 02:15, …, 23:15 — 24 fires per day, always 60 minutes apart. The minute field is pinned to 15 and the hour field matches every hour. In the daemon's timezone the wall-clock times are fixed (:15 each hour); pin the crontab, container, or scheduler to a different zone and the UTC times shift, but the every-hour-at-quarter-past shape never changes.",
      },
    ],
  },
  "at-15-and-45-past-every-hour": {
    sections: [
      {
        heading: "List form versus step form: two grammars for the same fires",
        body: [
          "15,45 * * * * names its two minutes explicitly, and cron offers three equivalent ways to say it: the list (15,45), the anchored step (15-59/30 — start at 15, step 30: 15, 45), and two separate crontab lines. All three produce the identical schedule — :15 and :45 of every hour, 48 fires a day, half-hourly cadence phase-shifted a quarter hour from the */30 crowd at :00/:30. The list form is the most readable for two values and the only form for irregular ones (15,50 has no step expression); the step form earns its keep when the count may grow (15-59/15 becomes four fires without renaming anything).",
          "The schedule itself is the twice-hourly workhorse with the herd avoided: digest flushes that batch outbound mail in two waves per hour, log shippers that chunk on a half-hour rhythm without colliding with the half-past rollups, ticketing pollers, and any job whose freshness contract is 'never more than 30 minutes stale' but whose author declined the top-of-hour collision that */30 buys. Because the fires sit inside monitoring's quarter-hour windows (:15 and :45 are themselves dashboard boundaries), latency graphs for this job align with the panels above it — a small thing that pays off during every incident review.",
        ],
      },
      {
        heading: "The half-hour cadence in production: duration budgets and overlap",
        body: [
          "At 48 executions a day the duration budget is generous — a 25-minute run still finishes before its successor — but the overlap rule deserves stating because it defines the ceiling: cron never runs two instances of one line concurrently, so a run that exceeds 30 minutes silently consumes its successor's slot. A job that usually takes 5 minutes but occasionally wedges for 40 executes 46 times a day, and the two skipped fires are invisible unless you alert on missed schedules. The standard guards: flock around the command with a timeout, a last-run watermark that monitoring checks, or — on platforms that support it — concurrencyPolicy: Forbid plus an explicit failure policy for the overlap case.",
          "Timezone arithmetic is neutral for this cadence the way it is for all sub-daily schedules: :15/:45 exists in every zone, so moving the server between timezones shifts the UTC instant but not the shape. The platforms take the fields verbatim — EventBridge requires its sixth-field form cron(15,45 * * * ? *), Quartz its leading seconds field 0 15,45 * * * ?, Celery crontab(minute='15,45') — and the simulator above validates the five-field core they all share.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is 15,45 the same as 15-59/30?",
        answer:
          "Yes — both fire at :15 and :45. 15-59/30 means 'start at 15, step by 30 within the range', which yields exactly the two members 15 and 45; the list names them directly. Use the list when the values are conceptually two appointments; use the step when they are conceptually one interval. They differ only in intent documentation, never in behavior.",
      },
      {
        question: "How many times a day does a twice-hourly cron job run?",
        answer:
          "48 — two fires per hour at :15 and :45, across 24 hours. Budgeting numbers follow: 336 per week, roughly 1,460 per month (accounting for 30-31 day months), and 17,520 per year. Each fire writing even one log line and one metric produces 35,000+ daily records from this single line, which is why twice-hourly jobs deserve the same log-hygiene review as their more frequent cousins.",
      },
    ],
  },
  "hourly-between-9am-and-5pm": {
    sections: [
      {
        heading: "Office-hours hourly: the on-while-staffed schedule",
        body: [
          "0 9-17 * * * fires at the top of every hour from 9 AM through 5 PM inclusive — nine fires a day, silence all night. Its residents are jobs whose outputs only matter while people can read them: report and dashboard refreshes for office screens, email digest batches timed to working hours, development environments syncing test data, and internal tools whose upstreams (office networks, VPN'd databases, SSO) are themselves only meaningfully available during the day. The cadence keeps every consumer within an hour of fresh while spending a third of the compute an around-the-clock hourly schedule would.",
          "The overnight gap defines the engineering again: nine hours of accumulated change lands on the 09:00 fire at once, so the job needs watermark-based processing (what changed since my last successful run, not what changed in the last hour) and a freshness stamp downstream consumers can trust. The alternative — letting the 09:00 fire fail on an oversized backlog — produces the worst kind of Monday: the report silently missing because the Sunday-night volume broke the loader. Bound the backlog, process it idempotently, and alert if the gap exceeded the expected window.",
        ],
      },
      {
        heading: "Boundary and calendar precision: 9-17, weekends, and zones",
        body: [
          "The range 9-17 is inclusive of both endpoints: fires at 09:00, 10:00, …, 16:00, and 17:00 — nine fires, with 17:00 the last of the day, not the first excluded one. Teams writing 'nine to five is eight hours' and then 9-17 get nine fires and occasionally a 5 PM batch they did not want; 9-16 is the eight-hour version. The day-of-week field remains *, so Saturday and Sunday run the same nine fires — restrict to workdays with 0 9-17 * * 1-5 if the office calendar applies, and remember cron still has no holiday concept: the guard belongs inside the job.",
          "Whose 9 to 5 is the standing question for any business-hours schedule: 0 9-17 on a UTC server is 4:30 AM–12:30 PM in India and 5 AM–1 PM in New York on standard time, and DST moves the second one twice a year. Zone-pinning options are the usual set — CRON_TZ in cronie, timeZone in Kubernetes 1.27+, zone in Quartz, per-zone schedules multiplied out — with no single-line DST-proof form. The simulator above evaluates the expression in any zone you select, which is the fastest way to confirm whose office hours you actually scheduled.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Does 9-17 fire at 5 PM?",
        answer:
          "Yes — cron ranges include both ends, so 0 9-17 * * * fires at 17:00 exactly, making it the ninth and final fire of the day. The eight-hour version that stops before 5 PM is 0 9-16 * * *, whose last fire is 16:00. This fence-post detail is the difference between a schedule that ends with the workday and one that fires a full batch at closing time — frequently the exact opposite of the intent.",
      },
      {
        question: "How do I make this run only on weekdays?",
        answer:
          "Add the day-of-week range: 0 9-17 * * 1-5. Cron counts 1 = Monday through 5 = Friday (0 and 7 are Sunday), so the five-day restriction is 1-5 and the weekend goes silent. For holidays, cron alone cannot help — have the job check a holiday calendar on wake and exit early, keeping the crontab declarative and the exception policy versioned in code where it can be reviewed.",
      },
    ],
  },
  "every-2-hours-between-9am-and-6pm": {
    sections: [
      {
        heading: "The step-in-range trap: why 9-18/2 never fires at 6 PM",
        body: [
          "0 9-18/2 * * * reads as 'every two hours from 9 AM to 6 PM' and computes something subtly different: a step applied to a range anchors at the range start and advances by the step while inside the range — 9, 11, 13, 15, 17 — and stops there. 18 is not a member (9 + 2×5 = 19 exceeds 18), so the last fire of the day is 5 PM and 6 PM passes in silence despite the prose. Five fires per day, not six. This is the single most-cited surprise in the range-with-step grammar, and the reason schedules like this deserve a simulator pass before review sign-off.",
          "The fix depends on intent. If the interval should end by 6 PM, 9-18/2 is already correct and the prose should say 'every two hours from 9 AM until 6 PM, last fire 5 PM'. If an 18:00 fire is genuinely required, no range-step form produces it — the span 9→18 is nine hours and indivisible by two — so the honest expression is the explicit list 0 9,11,13,15,17,18 * * * or a second line for the evening fire. Lists are not a failure of elegance; they are what cron offers when the arithmetic refuses to cooperate.",
        ],
      },
      {
        heading: "Choosing the cadence: what five fires a day is for",
        body: [
          "The every-two-hours-within-office-hours shape sits between the hourly office schedule (nine fires) and the twice-daily bookends (two fires): frequent enough that a queue, feed, or dashboard is never more than two hours stale while staffed, sparse enough that each run can afford real work — a 15-minute report build, a full reconciliation pass, an API sync with pagination. Typical tenants: twice-per-shift sync jobs in factories and support desks, midday price or inventory refreshes in retail, and internal data pipelines that feed tools checked 'a few times a day'.",
          "The overnight silence carries the same duty as every windowed schedule: the 17:00 fire and the next morning's 09:00 fire bracket sixteen hours of accumulation, so watermark-based processing and bounded backlog handling are mandatory, not optional. And because the day field is still *, the schedule runs weekends as written — pair it with 1-5 (0 9-18/2 * * 1-5) when the office calendar governs. The next-run table above enumerates the five daily fires and the gap to the following morning's first, which is the exact number your backlog logic must tolerate.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why doesn't 0 9-18/2 fire at 6 PM (18:00)?",
        answer:
          "Because a step inside a range starts at the range's first value and advances by the step: 9, 11, 13, 15, 17 — and 19 would fall outside 9-18, so the sequence stops at 17. The 6 PM endpoint named in prose is a boundary of the range, not a member of the arithmetic sequence. To include an 18:00 fire, write the explicit list 9,11,13,15,17,18 or reframe the schedule as 9-18/2 with a documented 5 PM last fire.",
      },
      {
        question: "How many times per day does 0 9-18/2 run?",
        answer:
          "Five: 09:00, 11:00, 13:00, 15:00, and 17:00. The intuitive 'six' comes from counting the endpoints (9, 11, 13, 15, 17, 18) as if the step sampled them evenly, but the step form generates members arithmetically from the anchor rather than sampling boundaries. 35 fires per week on the unrestricted daily form, 25 when paired with a Monday-Friday day range.",
      },
    ],
  },
  "daily-at-2am": {
    sections: [
      {
        heading: "2 AM: the quiet window that daylight saving deletes",
        body: [
          "0 2 * * * owns the deepest trough of the traffic day — after the late-night users, before the first commuters — and hosts the medium-weight nightly work: incremental database backups, log compaction, index maintenance, and the second wave of ETL that the midnight jobs fed. The choice of 2 rather than midnight is usually sequencing: midnight belongs to the heavy backups, 1 AM to their verification, and 2 AM to the dependents. On a UTC server all of this composes cleanly and the schedule is boring, which is the goal.",
          "Boring is exactly what 2 AM is not, on machines keeping local time in a DST zone. The US spring-forward transition jumps the clock from 1:59:59 to 3:00:00 — the 2 AM hour does not exist — so 0 2 * * * simply never fires that day: one missed backup per year, discovered eleven months later if nobody alerted. The fall-back transition repeats the hour, and the same line fires twice: two compactions, two increments, occasionally two alert emails for one incident. EU zones deform differently (1 AM is the casualty), but the lesson is identical: wall-clock schedules near the transition hour are structurally unreliable once a year.",
        ],
      },
      {
        heading: "Making a 2 AM schedule trustworthy: UTC, catch-up, idempotency",
        body: [
          "The structural fixes, in order of preference: run the server in UTC so the expression means one instant per day, every day (the modern container default, and the reason DST incidents have quietly faded); if local time is mandatory, use a scheduler with catch-up semantics — systemd timers with Persistent=true replay a missed fire at next boot, anacron exists for exactly the daily-and-missed case, and Kubernetes' startingDeadlineSeconds decides whether a missed fire still counts within its window. Plain cron offers none of this: a fire that lands in a deleted hour is gone, and a fire in a repeated hour is duplicated.",
          "Duplicated is the more dangerous of the two, because it arrives silently. The defense is idempotent job design: key each run on the date it belongs to, record that key in a run ledger before work starts, and refuse or resume rather than repeat. That pattern costs an hour to build, survives manual re-runs and deploys as well as DST, and converts 'did the 2 AM job run twice?' from an investigation into a SELECT. The simulator above shows the fire times in any zone — switch between UTC and a DST zone and step across a transition night to see the deletion and the duplication with your own eyes.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why did my 2 AM cron job not run at all one day in March?",
        answer:
          "Your server keeps local time in a DST zone, and the spring-forward transition deleted the 2 AM hour — the clock moved from 1:59:59 to 3:00:00, so the schedule's target time never occurred. Plain cron does not replay missed fires. The durable fixes: run the server in UTC, use systemd Persistent=true or anacron for catch-up, or move the job off the transition hour (jobs at 4 AM and later are structurally safer than 2-3 AM in DST zones).",
      },
      {
        question: "Why did my 2 AM job run twice in one night?",
        answer:
          "The fall-back transition repeated the 2 AM hour: clocks moved from 1:59:59 back to 1:00:00 (US zones), so local time 02:00 occurred twice and the daemon fired on both occurrences. The job ran twice because the schedule said so — twice a year. Make the job idempotent with a date-keyed run ledger so the second fire becomes a no-op, or eliminate the class of problem entirely by keeping the server in UTC.",
      },
    ],
  },
  "daily-at-noon": {
    sections: [
      {
        heading: "0 12 * * *: noon, and the 12 o'clock ambiguity tax",
        body: [
          "Hour 12 is noon — midday, 12:00 PM, the moment half the day's metrics roll over — and 0 12 * * * schedules against it daily. Its residents: midday digests and 'morning recap' emails that arrive at lunch, half-day data snapshots (the natural checkpoint between midnight and midnight), medication and watering reminders built on 12-hour rhythms, and price or menu syncs timed to the lunch lull. Midday is also a traffic event for consumer products — the lunch-hour surge — which is why production noon jobs either embrace the surge (a pre-noon cache warm at 11:30) or dodge it (30 12, firing at 12:30 into the post-lunch trough).",
          "The 12 o'clock ambiguity is the schedule's signature bug source. In the 24-hour clock, midnight is 0 and noon is 12; in the 12-hour clock, '12:00' is ambiguous until the AM/PM suffix arrives, and both humans and code mix them up: a midnight job written as 0 12 * * * fires at lunch daily and looks 'roughly nightly' in every dashboard with daily buckets. The reliable habit is writing the 24-hour form everywhere — docs, tickets, config — and letting cron's lack of AM/PM be a feature. The human-readable line under the expression above is generated from the parsed fields, so the simulator's verdict on any ambiguous input is authoritative.",
        ],
      },
      {
        heading: "Noon across platforms and zones",
        body: [
          "Every platform takes noon directly: systemd OnCalendar=*-*-* 12:00:00, Kubernetes \"0 12 * * *\" (timeZone field since 1.27 for a real-zone noon), EventBridge cron(0 12 * * ? *) in UTC-only six-field form, Celery crontab(hour=12, minute=0), Quartz 0 0 12 * * ? with its seconds field. The timezone question is sharper at noon than at midnight because noon is a human concept: a noon digest is meant for local noon, and a single UTC-encoded line delivers it at 5 AM in one zone and 9 PM in another. Multi-zone products either run one schedule per zone or — better — trigger once and compute per-recipient local noon in the send layer.",
          "The load shape around noon deserves one more note: many organizations' own batch systems use noon as a secondary alignment point (half-day rollups), so a noon job may collide with internal half-day batches the way midnight jobs collide with nightly ones. If your noon job shares a database with a product that has visible lunch-hour traffic, offset to 12:15 or 12:30 — same day-part, quieter minute. None of this changes the expression's five fields; it changes which minute field you write.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is 0 12 * * * noon or midnight?",
        answer:
          "Noon — 12:00 midday, every day. Cron's hour field is 24-hour: 0 is midnight, 12 is noon, 13 is 1 PM. Midnight would be 0 0 * * *. The classic accident is writing a nightly job as 0 12 * * * after translating '12 AM' incorrectly; if a 'nightly' job's logs all say 12:00:00 local lunchtime, this is the bug.",
      },
      {
        question: "How do I schedule a job for 12:30 PM instead of exactly noon?",
        answer:
          "30 12 * * * — minute 30, hour 12. The minute field carries the offset within the hour, so any 'half past noon' schedule is one digit away from this recipe. This is also the standard dodge for the noon load alignment: 12:30 sits after the lunch surge starts settling in most markets, keeping the job out of the traffic spike while staying in the midday window it targets.",
      },
    ],
  },
  "daily-at-5pm": {
    sections: [
      {
        heading: "The close-of-business job and the boundary it owns",
        body: [
          "0 17 * * * fires at 5 PM sharp and inherits the close-of-business workload: end-of-day reports and exports ('everything through today'), timesheet and ticket nudges before staff log off, daily financial closeouts that summarize the business day, evening digest emails that catch people as they leave, and handoff snapshots that package state for overnight automation. It is the second-busiest boundary in business software — after midnight — and unlike midnight, its traffic context is peak-adjacent: 5 PM is a consumer traffic spike in many markets, so the job should be sized to run during load, not in its absence.",
          "The boundary itself needs a decision written down: what data window does 'today' cover? A job firing at 17:00:00 naturally reads events through 16:59:59 — but an event stamped 17:00:01 belongs to tomorrow's window, and events arriving late (retries, timezone-skewed clients) blur the edge regardless. Production close-of-day jobs pin their cutoff explicitly ('events with timestamp < 17:00 UTC'), run idempotently (the 17:00 run can be re-executed after a bad deploy without double-counting), and stamp their outputs with the window they covered, so downstream consumers never have to infer what 'the daily export' actually contained.",
        ],
      },
      {
        heading: "Whose 5 PM: zones, week fields, and the evening cascade",
        body: [
          "Five PM is a business-hour concept, and cron reads it against the daemon's clock: 0 17 on a UTC box is 10:30 PM in India and noon or 1 PM in New York — useful only if those are the intended hours. For local close-of-business behavior the options are the standing ones: CRON_TZ, Kubernetes timeZone, Quartz zone, one schedule per office, or a single trigger with per-zone logic in the send layer. For workday-only behavior, the day field carries it: 0 17 * * 1-5 fires at 5 PM Monday through Friday and leaves the weekend alone; without it, Saturday and Sunday get closeouts nobody asked for.",
          "The schedule also anchors the evening cascade: 5 PM closeout, 6 PM post-business batch start, 8-10 PM heavy maintenance — a sequencing most teams build by placing dependent jobs at increasing evening hours so that the 6 PM batch reads a closed, stamped day rather than a moving one. When the 5 PM job runs late (upstream data late, a wedged dependency), everything downstream inherits the delay, which is why the closeout deserves a freshness check and a failure alert: it is the day's deadline, and missing it should be loud hours before the evening batch discovers it quietly.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is 17 in cron 5 PM?",
        answer:
          "Yes — cron's hour field is 24-hour, so 17 is 5 PM and 0 17 * * * fires daily at 17:00 local to the daemon's clock. There is no AM/PM in cron; 5 AM would be 5, 5 PM is 17, and the mix-up between them is the most common transcription error in business-hour schedules. The plain-English line under the expression above is parsed from the fields, so it settles any 5-versus-17 doubt instantly.",
      },
      {
        question: "How do I run the 5 PM job only on weekdays?",
        answer:
          "0 17 * * 1-5 — the day-of-week range 1-5 covers Monday through Friday (0 and 7 are Sunday, 6 is Saturday). Weekends then stay silent, which matches the close-of-business semantics for most businesses. For public holidays, add a guard inside the job against a holiday calendar and exit early; cron has no calendar concept and will otherwise fire the closeout on every non-weekend holiday the office takes.",
      },
    ],
  },
  "daily-at-11-30pm": {
    sections: [
      {
        heading: "23:30: the day-close slot that beats the midnight race",
        body: [
          "30 23 * * * fires at half past eleven each night — the traditional slot for jobs that must complete before the date changes: accounting day-close routines that stamp ledgers with today's date, daily counters and quotas that reset at the boundary, 'end of day' summaries whose recipients expect them dated today, and pre-midnight data snapshots that the midnight batch will consume. The half-hour slot exists to buy completion headroom: a job at 23:59:59 races the boundary, and one that runs twenty minutes crosses midnight mid-execution, producing output stamped with two different dates and sometimes two different days' semantics.",
          "The 23:30 choice is therefore an SLA statement: this job must finish inside the day, so it starts with a 29-minute margin. Jobs on this slot should enforce their own deadline (stop-and-alert at 23:55 rather than spill into tomorrow), because the failure mode — spilling — corrupts the boundary for every consumer that trusts date keys. It composes with the nightly cascade cleanly: 23:30 closes the day, 00:00 starts the batch on the closed day, 00:30 backups verify it. Three slots, no overlap, no ambiguity about which day any output belongs to.",
        ],
      },
      {
        heading: "Boundary mechanics: date stamps, UTC servers, and the 23:59 mistake",
        body: [
          "The reason the slot matters at all is that date keys change at midnight, and consumers join on them. A nightly export that starts 23:55 and finishes 00:10 writes rows whose created_at straddles two dates; a billing routine that reads 'today' before midnight and writes after it books the day twice or not at all. The robust pattern decouples the schedule from the boundary semantics: capture the intended business date at job start (the day being closed), stamp all output with it, and never call 'today' after midnight inside the job. UTC servers keep the wall clock stable, which removes the DST wrinkle — 23:30 local schedules in DST zones sit far from the 1-3 AM transitions and are unaffected twice a year anyway.",
          "Why not 23:59 or 23:45? Because margin is the entire product. At 23:59 any runtime over one second crosses the boundary; at 23:45 a 20-minute job still fits with ten minutes to spare; at 23:30 a job may take half an hour and still land inside the day. Teams that inherited 23:59 schedules and later 'randomly' see date-mixed output are observing the margin running out as data grows. The fix is always the same: move the start earlier, keep the deadline, and alert when the job's runtime approaches the margin rather than when it first crosses the line.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why schedule at 11:30 PM instead of 11:59 PM?",
        answer:
          "Completion margin. A 23:59 fire has sixty seconds before the date changes, so any runtime over a minute produces output stamped across two dates — the classic cause of 'random' date-mixing in daily exports and day-close routines. 23:30 grants a 29-minute margin, and the job can enforce a hard deadline at 23:55 so it never spills into tomorrow. The pattern: close the day at 23:30, let the midnight batch operate on the closed, stamped day.",
      },
      {
        question: "What is the difference between a 23:30 day-close job and a midnight job?",
        answer:
          "Sequencing, not duplication. The 23:30 job finalizes today — closing entries, stamping summaries, snapshotting state — and must finish inside the day. The 00:00 job then starts tomorrow's work on a day that is closed and immutable: backups of the finalized data, retention sweeps, ETL into the warehouse. Running both at midnight creates a race between a job still writing today's data and a job reading it; the half-hour gap removes the race by construction.",
      },
    ],
  },
  "twice-daily-at-9am-and-5pm": {
    sections: [
      {
        heading: "The hour list: one line, two fires, the business bookends",
        body: [
          "0 9,17 * * * fires at 9 AM and 5 PM every day, and the hour field's comma list is what makes one line carry both: 9,17 enumerates members exactly as the minute field's lists do, in any order, with duplicates collapsing harmlessly. The 9-and-5 pairing is the bookend pattern — the open and close of the business day — and its residents reflect that: morning digests that summarize yesterday paired with evening wrap-ups that summarize today; shift-handover snapshots; open-and-close syncs for systems whose state changes while the office is awake. Two fires, one job, one line to review.",
          "The spacing is deliberately uneven and worth stating in numbers: nine hours between the morning and evening fires, sixteen hours overnight (17:00 to the next 09:00). That asymmetry is the point of bookends — the schedule hugs the workday — but it breaks any logic assuming 'twice daily means twelve hours apart.' For an even split use 0 6,18; for a business-anchored pair with different times (say 8:30 and 4:30), the list form extends trivially: 30 8,16 * * *. The expression stays one line either way; only the members change.",
        ],
      },
      {
        heading: "One line or two: when a list is the wrong tool",
        body: [
          "A cron line runs one command, so the list-versus-two-lines decision reduces to whether the two fires share a job. 0 9,17 running /usr/local/bin/sync.sh is idiomatic; the same command twice daily is one list. But 'morning report' and 'evening closeout' are usually different scripts — and forcing them into one line means the command itself must branch on the hour (date +%H inside a wrapper script), which trades crontab clarity for script opacity. Two lines — 0 9 * * * script-morning.sh and 0 17 * * * script-evening.sh — keep each schedule one-command and individually disableable, which is worth more than the saved line.",
          "Platform notes are brief because lists are universal: EventBridge takes cron(0 9,17 * * ? *) in its six-field form, Quartz prepends the seconds (0 0 9,17 * * ?), Celery writes crontab(hour='9,17'), and systemd's OnCalendar=*-*-* 09,17:00:00 expresses the same members. The timezone rules inherit from any fixed-clock-time schedule: 9 and 17 mean the daemon's local zone, so multi-zone products either multiply lines per zone or move the per-recipient decision into the application layer. The simulator above lists both daily fires and the two gaps between them — the numbers to check against whatever consumes the job's output.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the gap between the two runs of 0 9,17?",
        answer:
          "Nine hours during the day (9 AM to 5 PM) and sixteen hours overnight (5 PM to the next 9 AM) — a deliberate business-hours asymmetry, not an even 12-hour split. If the requirement is equal spacing, use 0 6,18 (12 hours apart around the clock) or a three-fire list for 8-hour spacing. The bookend pattern accepts the long overnight gap because nothing the job serves changes while the office is closed.",
      },
      {
        question: "Can I run two different commands at 9 and 5 in one cron line?",
        answer:
          "Not cleanly — one cron line invokes one command. The idiomatic forms are two lines (0 9 * * * morning.sh and 0 17 * * * evening.sh) or one line with a wrapper that branches on the hour. Two lines are preferable: each job stays independently editable, disableable, and visible in logs, while the wrapper-branching approach hides two schedules inside one script and makes both harder to audit.",
      },
    ],
  },
  "three-times-daily": {
    sections: [
      {
        heading: "0 8,14,20: three fires shaped around a waking day",
        body: [
          "0 8,14,20 * * * fires three times a day at 8 AM, 2 PM, and 8 PM — a cadence chosen less for arithmetic than for where the fires land in human time: morning, mid-afternoon, evening. Its classic tenants are the thrice-daily rituals: medication and plant-care reminders, three-shift handover reports in operations teams, thrice-daily news or market digests, and data syncs spread across the day so no consumer is more than six hours stale during waking hours. The schedule's honesty note: it is not evenly spaced. 8→14 is six hours, 14→20 is six, and 20→8 wraps a twelve-hour overnight gap — by design for human rhythms, and wrong for anything needing true uniformity.",
          "When uniform spacing is the actual requirement, the pure form is 0 0,8,16 * * * — three fires eight hours apart with no special overnight treatment (and, unlike this recipe, no reason to exist outside UTC conventions: 0,8,16 honors any zone but its 'morning' member depends on which zone the daemon keeps). The distinction matters in monitoring and expectations management: a job on 8,14,20 that 'missed' its 2 AM slot did not miss anything — there is no 2 AM slot. Writing the three members into runbooks and alert thresholds prevents that specific confusion, which this schedule generates roughly once per team.",
        ],
      },
      {
        heading: "Lists at scale: reading and editing multi-member schedules",
        body: [
          "0 8,14,20 is also the smallest realistic showcase of list grammar in two fields at once potential: the hour list carries the schedule while the minute field pins :00, and everything else stays wildcard. Extensions follow the same grammar — 30 8,14,20 moves all three fires to half past; 0 8,12,16,20 becomes four fires; 0 8,14,20 * * 1-5 keeps the three daily fires but only on weekdays. Each edit touches one field's member list, which is the maintainability argument for lists over multiple crontab lines when the command is shared.",
          "Platforms accept the members verbatim: EventBridge cron(0 8,14,20 * * ? *), Quartz 0 0 8,14,20 * * ? with the seconds field leading, Celery crontab(hour='8,14,20'), Cloudflare Workers' plain five-field crons array. At three fires per day — ninety a month, 1,095 a year — the operational budget is trivial, and the schedule's failure profile is benign: a missed fire self-heals within six daytime hours. The jobs that justify alerting at this cadence are the ones whose consumers act on each fire (shift handovers, digests with deadlines); the rest do fine with a daily did-it-run-at-all check.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is 0 8,14,20 evenly spaced?",
        answer:
          "No — the gaps are six hours, six hours, then twelve hours overnight (8 PM to the next 8 AM). It is a waking-hours cadence, not a uniform one. For three fires exactly eight hours apart around the clock, use 0 0,8,16 * * *. Choose between them by asking who consumes the outputs: human schedules want 8/14/20; machine schedules (cache refreshes, rotation) want 0/8/16.",
      },
      {
        question: "How do I shift all three fires to a different minute, like 8:30, 2:30, and 8:30 PM?",
        answer:
          "Change the minute field: 30 8,14,20 * * * fires at 8:30 AM, 2:30 PM, and 8:30 PM. The minute field applies uniformly to every member of the hour list. If the members need different minutes (8:30, 2:15, 7:45), the hour list can no longer carry the schedule — write three separate lines, one per fire, since a single cron line pairs one minute value with each hour member.",
      },
    ],
  },
  "weekdays-at-midnight": {
    sections: [
      {
        heading: "Combining fields: a day-of-week range carrying a nightly time",
        body: [
          "0 0 * * 1-5 fires at midnight on Monday, Tuesday, Wednesday, Thursday, and Friday — five nights a week — and is built from the same pieces as the daily-midnight recipe with one field changed: the day-of-week range 1-5 replaces *. The composition is cron's core competence, and this particular combination is the nightly schedule for systems that follow the work week: development and staging database resets, test-data reloads, CI cache refreshes, non-production certificate rotations, and any nightly chore whose consumers are themselves offline on weekends. Skipping weekends saves 104 runs a year per job on machines where those runs were pure waste.",
          "The semantics of the boundary deserve one careful sentence each. First, 'midnight Monday' is the midnight that begins Monday — the fire at 00:00 Monday operates on the weekend's final state, making it the natural 'prepare for the work week' slot. Second, Friday 00:00 (the week's last fire) operates on Thursday's data; anything meant to run 'end of Friday' needs Saturday 00:00 — 0 0 * * 6 in this grammar — or a 23:xx Friday schedule. Teams that conflate these two produce the classic 'why did the Friday-night job run Thursday-night data' incident, which the next-run table above resolves by simply showing which dates each fire lands on.",
        ],
      },
      {
        heading: "When the weekend silence is wrong: freshness and Monday backlogs",
        body: [
          "The weekend gap is a policy choice with consequences: between Friday 00:00 and Monday 00:00, seventy-two hours of change accumulate, and the Monday fire inherits them as one lump. For test-data reloads and cache refreshes that gap is harmless — the point of the schedule is cheap freshness for people who arrive Monday. For anything whose consumers keep working weekends (monitoring, customer-facing caches, security patching), the weekday restriction is the wrong policy and the plain 0 0 * * * is right; 'the office is closed' is a fact about people, not about servers, and cron cannot tell the difference.",
          "Platform translation is direct: Kubernetes takes \"0 0 * * 1-5\" verbatim (timeZone available since 1.27), EventBridge writes cron(0 0 ? * MON-FRI *) with its names-and-question-mark dialect, Celery uses crontab(hour=0, day_of_week='1-5'), and systemd's OnCalendar=Mon..Fri *-*-* 00:00:00 expresses the same members in calendar syntax. All of them share cron's calendar blindness — public holidays get their midnight fire — so the job-side holiday guard remains the pattern wherever the policy is 'working days', not merely weekdays.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Which days does 0 0 * * 1-5 fire on, exactly?",
        answer:
          "At 00:00 on Monday, Tuesday, Wednesday, Thursday, and Friday — five fires per week, 260 per year. The 1-5 range means Monday through Friday (0 and 7 are Sunday, 6 is Saturday). Note that 'Friday midnight' here is the midnight that begins Friday, not the one that ends it: the final fire of the work week lands at the start of Friday and processes Thursday's data.",
      },
      {
        question: "How do I include weekend midnights only when needed, like Sunday for Monday prep?",
        answer:
          "Widen the list: 0 0 * * 0,1-5 adds Sunday midnight (0) for a Sunday-night prep run ahead of Monday, or use explicit members 0 0 * * 0,6 for the weekend nights themselves. Cron lists are free-form — any subset of 0-7 works. The rule of thumb: express exactly the nights the job's consumers need, because each midnight fire on an unused night is pure cost with no reader.",
      },
    ],
  },
  "weekends-at-midnight": {
    sections: [
      {
        heading: "The nobody-is-watching window: weekend midnight maintenance",
        body: [
          "0 0 * * 0,6 fires at midnight on Saturday and Sunday — the two nights with the least traffic and the least staff attention — and that combination makes it the default window for work too disruptive for weeknights: full backups that lock tables, staging schema migrations, replica rebuilds, report archives that scan entire months, and version upgrades rehearsed on quiet systems before touching production. The day list is 0,6 — Sunday is 0, Saturday is 6 — and order in the list is irrelevant; cron sorts by value, not by writing.",
          "The boundary arithmetic trips people exactly once: Saturday 00:00 is the midnight that begins Saturday, which follows Friday evening — so 'the Friday-night maintenance slot' is written as this recipe, not as a Friday schedule. If the intent is Sunday-night prep for Monday (the other weekend midnight), the same expression covers it, since Sunday 00:00 belongs to Sunday. Both weekend midnights in one line is what makes this recipe efficient: two fires a week, 104 a year, each landing in the quietest hour of its night, with Monday morning arriving before any cumulative effect needs review.",
        ],
      },
      {
        heading: "Designing for the quiet window: duration budgets and alerting",
        body: [
          "The weekend window is long — fifty-four hours between Friday evening and Monday morning — which tempts teams to schedule heavy work at midnight and assume completion. The discipline that keeps it reliable: still budget runtime explicitly (a 'weekend' backup that runs forty hours has consumed the window even if nothing failed), still alert on failure (quiet windows fail quietly; a Saturday-midnight backup that dies should page someone Saturday morning, not surface as missing archives next Friday), and still make jobs resumable (a migration interrupted at 03:00 by an unrelated incident should resume, not restart, when the weekend's remaining hours allow).",
          "The cadence also pairs naturally with its weekday mirror: weekdays-at-midnight (0 0 * * 1-5) handles the light nightly chores Monday through Friday, and this recipe handles the heavy work Saturday and Sunday — together they tile the week's midnights into light and heavy slots. Platform forms: EventBridge cron(0 0 ? * SAT,SUN *) (or the numeric 0,6), Quartz 0 0 0 ? * 1,7 (where its 1=SUN numbering makes Sunday 1 and Saturday 7 — the trap this site's Quartz recipes document), Celery crontab(hour=0, day_of_week='0,6'). The five-field core above is the portable version; the numberings are the porting risk.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is Sunday 0 or 6 in the day-of-week field?",
        answer:
          "Sunday is 0 (with 7 as an alias in most implementations) and Saturday is 6, so 0,6 covers both weekend days — 0 0 * * 0,6 fires at Saturday midnight and Sunday midnight. Writing 6,0 behaves identically; cron treats day lists as sets. The trap lives in Quartz, which numbers 1=SUN through 7=SAT — there the weekend is 1,7, and porting a weekend schedule between dialects without remapping the numbers is a classic bug.",
      },
      {
        question: "Does 'weekends at midnight' include Friday night?",
        answer:
          "Yes, in effect: Saturday 00:00 is the midnight immediately following Friday evening, so Friday-night maintenance is scheduled with this expression. The fire at Saturday 00:00 begins the weekend's quiet hours. If you also want the Sunday-night-to-Monday slot, it is the same schedule — Sunday 00:00 is already one of the two members of 0,6.",
      },
    ],
  },
  "every-monday-wednesday-and-friday": {
    sections: [
      {
        heading: "Day lists and the MWF rhythm: three fires, 48-and-72-hour gaps",
        body: [
          "0 0 * * 1,3,5 fires at midnight on Monday, Wednesday, and Friday — the classic Monday-Wednesday-Friday rhythm, borrowed from training schedules and tiered backup rotations alike. The day list is pure set membership: 1,3,5 selects those three days in any written order. The cadence's defining number is the gap: 48 hours between consecutive fires on Monday, Wednesday, and Friday — but 72 hours from Friday's midnight to the next Monday's. A schedule that is 'three times a week' is not 'every other day', and anything consuming its output (incremental backups chained to the MWF fulls, digest subscribers, sync watermarks) must tolerate the long weekend gap explicitly.",
          "The MWF pattern's most productive tenant is the alternating backup tier: full backups on Monday-Wednesday-Friday midnights, incremental or differential fills on Tuesday-Thursday (0 0 * * 2,4 — this directory has the partner recipe), which tiles the week into heavy and light nights with a weekly rhythm every operations team can recite. The same tiling serves content and comms: MWF digests with TTH deep-dives, office-days syncs for hybrid teams on three-day-in-office patterns, and sprint-boundary automation anchored to the days the team actually works.",
        ],
      },
      {
        heading: "Reading and extending the list: members, partners, and platforms",
        body: [
          "Every field in this expression is doing minimal work: 0 pins the minute, 0 pins the hour to midnight, 1,3,5 selects the days, and both wildcards leave month and date unconstrained. Extensions stay one-field edits: 30 0 * * 1,3,5 moves the three fires to 00:30; 0 12 * * 1,3,5 moves them to noon; 0 0 * * 1,3,5#-style ordinals do not exist in plain cron (first-Monday-of-month and friends are Quartz/EventBridge territory — this directory's platform recipes cover the L and # modifiers). The partner pattern worth memorizing: MWF (1,3,5) and TT (2,4) partition the workweek without overlap, and 1-5 covers all five — three spellings of the same field with three different weekly shapes.",
          "Platform dialects shift the numbers, not the grammar: EventBridge accepts cron(0 0 ? * MON,WED,FRI *) — names sidestep the numbering entirely and are the recommended form there; Celery writes crontab(day_of_week='mon,wed,fri') equally name-based; Quartz numbers 1=SUN so MWF becomes 2,4,6 — the off-by-one trap this site's Quartz recipes call out; systemd's OnCalendar=Mon,Wed,Fri *-*-* 00:00:00 uses calendar names. The five-field 1,3,5 above is the portable core; when porting, translate through names, never through raw numbers across dialects.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the interval between runs of 0 0 * * 1,3,5?",
        answer:
          "Forty-eight hours from Monday to Wednesday and Wednesday to Friday, then seventy-two hours from Friday's midnight to the next Monday's — the weekend gap. The schedule is 'three times a week', not 'every other day'; over a year it fires 156 times. Anything consuming its output must handle the 72-hour weekend gap explicitly, which is the number most often missing from runbooks for this cadence.",
      },
      {
        question: "How do I pair MWF jobs with Tuesday-Thursday jobs without overlap?",
        answer:
          "Use the complementary list: 0 0 * * 2,4 fires Tuesday and Thursday midnights, and the two lists (1,3,5 and 2,4) partition the workweek with no shared nights. The same pairing works at any hour — 0 12 * * 1,3,5 and 0 12 * * 2,4 split afternoons the same way. This heavy/light night tiling is the standard shape for full-plus-incremental backup rotations across a five-day week.",
      },
    ],
  },
  "every-saturday-at-9am": {
    sections: [
      {
        heading: "Saturday morning: the weekly slot with the whole system to itself",
        body: [
          "0 9 * * 6 fires once a week, Saturday at 9 AM — 52 times a year — and its residents are the weekly chores that want staff awake but traffic absent: the weekly full backup and its verification pass, week-in-review digests compiled from the week's data, library and dependency update bots (the Saturday-morning renovate/dependabot window), photo and media library syncs, and the maintenance tasks rehearsed 'off-hours' that Saturday morning defines for most products. Nine AM rather than midnight because the work is often supervised: someone is awake to read the report, confirm the backup, and merge the update PRs — the schedule is quiet-by-traffic, not quiet-by-sleep.",
          "The day field carries the whole recipe: 6 is Saturday (0 and 7 are Sunday, 1 Monday, through 5 Friday), and 0 9 * * 6 is the fixed weekly appointment. Two variants account for most real requests and neither is expressible in five fields: first Saturday of the month and fortnightly Saturdays. Both resolve to job-side logic — fire weekly and exit unless the date qualifies (day-of-month ≤ 7 for first-Saturday; a state file comparing dates for fortnights) — or to dialects with ordinals: Quartz's 6#1, EventBridge's... which lacks # and needs the guard. The pattern is cron providing the weekly pulse, code providing the calendar.",
        ],
      },
      {
        heading: "The weekend economics: why Saturday 9 AM beats Sunday and midnight",
        body: [
          "Among weekly slots, Saturday 9 AM wins on three margins. Traffic: Saturday morning is the global minimum for business products — consumer products dip too, after the Friday-evening peak settles. Staff: on-call engineers are awake, unbothered, and able to act on failures within minutes, which is not true of a 3 AM Sunday fire that pages someone out of sleep. Recovery runway: a failure at Saturday 9 AM has all weekend to be retried or fixed before Monday's traffic, the widest recovery window in the week — the reason backup verification, upgrade rehearsals, and 'scary but important' jobs cluster here.",
          "Operationally, weekly is where miss-visibility peaks: cron's silence means a skipped Saturday fire is discovered by whoever wanted Saturday's report — possibly nine days later. The standard posture for weekly jobs is therefore success alerting (a heartbeat that must advance weekly, not merely an alarm on error), idempotent reruns (Monday-morning manual execution after a missed Saturday should be safe), and an explicit owner, because weekly jobs outlive the teams that wrote them more thoroughly than any other cadence. The simulator above shows the next twelve months of fire dates — including how the schedule lands relative to month boundaries, which the job-side first-Saturday logic depends on.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is Saturday 6 or 7 in cron's day-of-week field?",
        answer:
          "Saturday is 6. The 0-based convention runs 0 = Sunday (7 is an alias for Sunday in most implementations), 1 = Monday, through 6 = Saturday. So 0 9 * * 6 fires Saturdays at 9 AM, and 7 or 0 would be Sundays. Watch the dialect when porting: Quartz numbers 1 = SUN through 7 = SAT, so the same Saturday schedule becomes 0 0 9 ? * 7 there — names (SAT) are the safe spelling across platforms.",
      },
      {
        question: "How do I run a job on only the first Saturday of each month?",
        answer:
          "Five-field cron cannot — there is no ordinal concept in the day-of-week field. The portable pattern: schedule weekly (0 9 * * 6) and have the job check the calendar, exiting early unless day-of-month ≤ 7. Quartz expresses it natively as 0 0 9 ? * 6#1 (sixth day-of-week — Friday is 6 in Quartz's 1=SUN scheme, 7#1 would be first Saturday — so 7#1 is the correct Quartz form), while EventBridge has no # and needs the job-side guard. Keep the guard's logic visible in the job's logs so the 3-4 silent exits per month are legible as intentional.",
      },
    ],
  },
  "every-tuesday-at-noon": {
    sections: [
      {
        heading: "Tuesday noon: the release-train slot the industry standardized",
        body: [
          "0 12 * * 2 fires every Tuesday at noon, and its cultural weight exceeds its 52 annual fires: Tuesday is the industry's change day. Microsoft's Patch Tuesday (the second Tuesday of the month) anchored OS security updates to it, mobile vendors shipped store releases mid-week, and SaaS release trains converged on Tuesday because it maximizes staffed hours for both the deploy and the response — early-week enough to fix with days remaining, late enough that Monday's chaos has settled. Noon sits inside every major timezone's business day in sequence: Tuesday 12:00 UTC is Tuesday evening in Asia, morning in Europe, and early morning on the US East Coast — a release window that touches each region during staffed hours across the day.",
          "The tenants of the weekly Tuesday-noon slot reflect that: deployment trains and announcement bots that post release notes, weekly sprint-midpoint digests, certificate and dependency update batches timed to land when reviewers are at their desks, and the Patch Tuesday-adjacent automation — staging rings that promote on Tuesday after Microsoft's Monday-night advisories. The day field is 2 under cron's 0 = Sunday numbering (Tuesday is the third listed day but the number 2 — the off-by-one this directory's FAQ entries keep flattening), and noon's timezone caveat is the standing one: on a UTC server, 'noon' is noon in UTC, and regional teams experience it as 8 AM or 9 PM — per-zone schedules or send-layer logic for anything audience-facing.",
        ],
      },
      {
        heading: "The second-Tuesday problem: cron's missing ordinals",
        body: [
          "The schedule most people arrive here wanting — Patch Tuesday, the second Tuesday of the month — is not expressible in five-field cron: the grammar has day lists (2) and ranges (2-4) but no 'nth occurrence' operator. The portable answer is the weekly pulse plus a job-side date check: fire every Tuesday (this recipe) and exit unless day-of-month is between 8 and 14, which selects exactly the second Tuesday. The pattern costs four lines of code, is trivially testable, and keeps the crontab declarative — the same shape as this directory's month-end-guard recipe, which uses the identical 'cron proposes, code disposes' structure.",
          "Dialects that carry ordinals natively: Quartz's # operator — 3#2 (3 = Tuesday in its 1 = SUN numbering) fires the second Tuesday directly, and this directory's Quartz recipes document the numbering trap in detail. EventBridge and Salesforce follow Quartz-style fields but (in EventBridge's case) omit #, so AWS schedules fall back to the guard pattern or a Step Functions calendar check. Plain cron's answer remains the check — and the check's advantage is portability: the same four lines work on the Linux box, the container, and the CI scheduler, while every dialect-native form is a porting decision.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is Tuesday 2 or 3 in cron's day-of-week field?",
        answer:
          "Tuesday is 2, under the 0 = Sunday convention (0/7 Sunday, 1 Monday, 2 Tuesday, 3 Wednesday, 4 Thursday, 5 Friday, 6 Saturday). The 'third day of the work week' intuition pushes people to 3, which is Wednesday — the classic off-by-one. Write 0 12 * * 2 for Tuesday noon, or use names where the dialect allows (TUE in cronie, EventBridge, and Celery) and let the parser do the counting.",
      },
      {
        question: "How do I run a job only on Patch Tuesday (the second Tuesday of the month)?",
        answer:
          "Five-field cron has no nth-weekday operator, so schedule weekly — 0 12 * * 2 — and have the job exit unless the date is between the 8th and the 14th, which is exactly the second Tuesday's window. Quartz is the dialect with native support: 0 0 12 ? * 3#2 (3 = Tuesday in Quartz's 1 = SUN numbering, #2 = second occurrence). EventBridge lacks #, so AWS users use the job-side check or a Step Functions calendar. Either way, log the exits — a schedule that silently no-ops three Tuesdays a month should read as intentional in its own logs.",
      },
    ],
  },
  "every-sunday-at-noon": {
    sections: [
      {
        heading: "Sunday noon: the weekly reset before the week begins",
        body: [
          "0 12 * * 0 fires once a week, Sunday at midday — the slot for the weekly reset: pre-Monday full backups taken while the week's data is complete but Monday's changes have not started, 'week ahead' preparation jobs (board snapshots, calendar digests, sprint-setup automation), leaderboard and quota resets keyed to the calendar week, newsletter and digest generation, and the weekly archives that pair with daily incrementals. Noon rather than midnight because the outputs are for humans: a Sunday-noon report lands during the quiet afternoon when someone might actually read it, and pre-Monday automation gets twelve hours of runway before the week's traffic begins.",
          "The day field is 0 — Sunday, with 7 as the widely-supported alias — and the expression 0 12 * * 0 is the canonical spelling. One integration note bites teams mixing cron with ISO-week logic: ISO 8601 defines weeks as Monday-started (Sunday is day 7), while cron's field is Sunday-anchored (0). A job on 0 12 * * 0 that also computes 'current ISO week' inside its logic is mixing two conventions whose boundaries differ by twelve hours — the Sunday-noon fire belongs to ISO week N's end and ISO week N+1's eve, depending on which edge you ask. Pin the convention in the job, not in the crontab, and the ambiguity stays documentation-level rather than becoming a data-key bug.",
        ],
      },
      {
        heading: "Weekly-on-Sunday in production: pairing, alerting, and dialects",
        body: [
          "The schedule composes best as the calm anchor of a weekly pair: Sunday noon prepares (backups, snapshots, digests), Monday 9 AM announces (0 9 * * 1 — this directory's Monday recipe) — the twelve-hour gap is deliberate, giving the prep jobs a full margin before anything consumer-facing fires. The alerting posture for weekly jobs mirrors its failure economics: a missed weekly fire is invisible for seven days by default, so success alerting (heartbeat must advance every seven days) beats failure alerting, and reruns must be idempotent because the manual catch-up — 'just run it now' on Monday — is how teams actually recover.",
          "Dialect translation shifts the number, not the shape: EventBridge cron(0 12 ? * SUN *) and Celery's day_of_week='sunday' sidestep numbering with names; Quartz numbers Sunday 1 (0 0 12 ? * 1), the inverse of cron's 0; systemd writes OnCalendar=Sun *-*-* 12:00:00. The five-field 0 above is the portable core. One more platform note: GitHub Actions schedules in UTC only and disables on repository inactivity — a Sunday-noon-UTC workflow in a quiet repo will silently stop, which makes it the wrong home for anything weekly and load-bearing; the cron-on-a-server pattern remains the dependable choice.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Is Sunday 0 or 7 in cron?",
        answer:
          "Both, in most implementations: 0 is the canonical spelling and 7 is a widely-supported alias — 0 12 * * 0 and 0 12 * * 7 fire identically. Do not mix them in one field: 0,7 lists Sunday twice (harmless but confusing). The real trap is cross-dialect: Quartz numbers 1 = SUN through 7 = SAT, so cron's 0 (Sunday) becomes Quartz's 1, and cron's 1 (Monday) becomes Quartz's 2 — translate weekly schedules through day names, never raw numbers.",
      },
      {
        question: "What should run on Sunday at noon versus midnight?",
        answer:
          "Noon when the output is for people — weekly digests, pre-Monday reports, reset confirmations someone should eyeball. Midnight when the work is for machines — heavy full backups, replica rebuilds, batch migrations that benefit from the deepest quiet window. The pairing works because the slots are twelve hours apart: midnight does the heavy lifting invisibly, noon produces the summary a human checks, and Monday morning finds both complete.",
      },
    ],
  },
  "on-the-1st-and-15th": {
    sections: [
      {
        heading: "Semi-monthly machinery: the day list and its uneven calendar",
        body: [
          "0 0 1,15 * * fires at midnight on the 1st and the 15th of every month — 24 fires a year — and the comma list in the day-of-month field is the entire mechanism: 1,15 enumerates two dates the same way the hour field's lists do. This is the semi-monthly cadence that payroll, billing, and quota systems standardized on: salary runs and contractor invoices on the 1st/15th cycle, mid-month quota resets, semi-monthly report snapshots with a stable 'as of' boundary, subscription renewals split across the month, and the financial-close checkpoints that fall between the monthly books.",
          "The cadence's defining quirk is its unevenness — and unlike the thrice-daily recipe's fixable asymmetry, this one is irreducible because the calendar itself is irregular. The 1st→15th gap is always fourteen days; the 15th→1st gap is sixteen days after a 31-day month, fifteen after a 30-day month, and thirteen or fourteen after February. Anything consuming the schedule must therefore anchor on the calendar dates, never on 'days since last run': a billing engine that assumes a uniform period double-bills February's customers or under-bills March's, and a retention job that prunes '15 days back' reads a different window each half-month. Store the period boundaries (1st–14th, 15th–end) as data, and the unevenness becomes a lookup rather than a bug.",
        ],
      },
      {
        heading: "Semi-monthly versus biweekly: the conflation that breaks payroll",
        body: [
          "The most expensive confusion in this space is reading 'twice a month' as 'every two weeks.' They are different cadences that diverge visibly within a quarter: 1st/15th is calendar-anchored — always the same two dates, 24 fires a year, periods of 14-17 days; biweekly is interval-anchored — every fourteen days, 26 fires a year, drifting across month boundaries and occasionally landing twice in one calendar month. Payroll systems care intensely: semi-monthly employees get 24 paychecks computed on calendar halves; biweekly employees get 26 and two months a year contain three paydays. Cron expresses the former with this recipe; the latter is impossible in five fields (there is no week-parity concept) and belongs to job-side state or a real scheduler.",
          "Implementation notes are short because day lists are universal: EventBridge cron(0 0 1,15 * ? *), Quartz 0 0 0 1,15 * ? with seconds leading, Celery crontab(day_of_month='1,15'), systemd OnCalendar=*-*-01,15 00:00:00. Two refinements cover the rest: pair the date list with an hour that fits the audience (0 6 1,15 for reports landing at a civil 6 AM rather than midnight), and add the weekday guard when the recipient is a business process — 'the 1st' lands on weekends a third of the time, and teams that care move the action to the first business day in code (check the date, roll forward), keeping the cron line on the true calendar dates.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What is the interval between the 1st and the 15th runs?",
        answer:
          "Fourteen days from the 1st to the 15th, then fifteen to seventeen days from the 15th to the next 1st, depending on the month's length — sixteen after a 31-day month, fifteen after 30 days, and thirteen or fourteen out of February. The cadence is calendar-anchored, not interval-anchored: consume it by date (1st–14th, 15th–end), never by 'days since the last fire'.",
      },
      {
        question: "Is 'on the 1st and 15th' the same as biweekly?",
        answer:
          "No — this schedule fires 24 times a year on fixed calendar dates; biweekly fires 26 times a year every fourteen days and drifts across month boundaries (two months a year contain three biweekly fires). Five-field cron cannot express biweekly at all — no week-parity concept — so true biweekly schedules need job-side state (a last-run timestamp and a 14-day check) or a scheduler with interval triggers. Payroll is the domain where confusing the two has legal consequences.",
      },
    ],
  },
  "month-end-guard": {
    sections: [
      {
        heading: "The guard pattern: how five-field cron says 'last day of month'",
        body: [
          "59 23 28-31 * * fires at 23:59 on the 28th, 29th, 30th, and 31st of every month — four candidate nights — and the job's first line does the real scheduling: check whether tomorrow is the 1st, and exit immediately if it is not. On the 28th of February in a common year, tomorrow is March 1st, so the job runs and closes the month; on the 28th of a leap-year February, tomorrow is the 29th and the job exits, waiting for the following night; on April 28th-30th it exits nightly until the 30th, April's true last day. Cron supplies the candidate days — every possible month-end date — and the one-line calendar test selects the right one. It is the canonical workaround for five-field cron's most-cited missing feature.",
          "Why the guard works as well as it does is worth appreciating: the day-of-month range 28-31 covers every possible final day (no month ends before the 28th; none after the 31st), and 23:59 places the fire inside the month being closed — a month-end job that ran at 00:00 would already belong to the next month. The trade-off is deliberate silence on non-final nights: three or four guard exits per month that monitoring must distinguish from failures. Log the exit path explicitly ('guard: tomorrow is not the 1st'), and alert on the job failing to reach that log line on candidate nights — the inverse of the usual alerting polarity, and the reason guard-pattern jobs need their runbooks updated, not just their crontabs.",
        ],
      },
      {
        heading: "When the dialect has an L: the native alternatives",
        body: [
          "The guard is the portable answer, but several dialects close the gap natively with the L modifier: Quartz fires the true last day with 0 0 0 L * ? (six fields, seconds leading, ? in day-of-week); AWS EventBridge takes cron(0 0 L * ? *) in its UTC-only six-field form — and this directory carries dedicated recipes for both; Salesforce Apex accepts 0 0 0 L * ? in System.schedule. Where L exists, it is the honest expression: the scheduler owns the calendar test, validation catches typos, and no candidate-night silence needs runbook explanation. systemd users get OnCalendar=*-*-*~1/1 or the 'last day' via calendar wildcards with more ceremony — the guard usually remains simpler.",
          "The guard retains one durable advantage beyond portability: composability with month-end business logic. Because the job runs on the true last day at 23:59, it can close ledgers, stamp summaries, and snapshot 'as of' state with a documented inside-the-month position — and teams needing 'last business day' variants (skip weekends, roll to Friday) add that rule to the same guard in code, where it is testable. Dialect-native L cannot express last-business-day either; the calendar logic belongs to the job in every case. The simulator above shows the guard's candidate nights for the current month — including the ones it will silently skip.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why does the month-end guard fire on days that aren't the last of the month?",
        answer:
          "By design — 28-31 are the candidate final dates, and the job's own check (is tomorrow the 1st?) makes the final decision. On April 28th, 29th, and 30th minus the last, the job exits immediately; it only executes real work when the calendar confirms the month is ending. This 'cron proposes, code disposes' structure exists because five-field cron has no last-day token; log the guard exits so monitoring can tell intentional no-ops from failures.",
      },
      {
        question: "Is there a cron expression that fires on the last day directly, without the guard?",
        answer:
          "Not in five-field Unix cron — but dialects with the L modifier do it natively: Quartz 0 0 0 L * ?, AWS EventBridge cron(0 0 L * ? *), and Salesforce 0 0 0 L * ? in System.schedule all fire on the true final day (February 29th included in leap years). This directory has dedicated recipes for each. The 59 23 28-31 guard remains the portable form where only plain cron is available, and the only form that extends to rules like 'last business day' — that logic lives in the job regardless of dialect.",
      },
    ],
  },
  "quarterly": {
    sections: [
      {
        heading: "Quarter starts via month list: what 1,4,7,10 encodes",
        body: [
          "0 0 1 1,4,7,10 * fires at midnight on January 1st, April 1st, July 1st, and October 1st — the calendar quarter boundaries, four fires a year. The month field's comma list is the mechanism (the same grammar as day lists one position over), and the schedule composes from exactly the pieces the field table shows: minute 0, hour 0 (midnight of the quarter's first day), day 1, months 1/4/7/10, any weekday. Its residents are the quarterly administrative cycle: board and investor reporting packages, quarterly estimated processes (tax prepayments in jurisdictions that use them, insurance reviews), quarterly patch and dependency cycles (OS image rebuilds, certificate rotations for longer-lived certs), OKR and planning-system rollovers, and warehouse partition maintenance that creates the new quarter's tables before the first event lands.",
          "The calendar-versus-fiscal caveat is the schedule's one real trap: 1,4,7,10 is the January-started calendar year, and many organizations' fiscal quarters are offset — the US federal year starts October 1 (quarters 10,1,4,7), the UK's April 6, retailers run 4-4-5 calendars that end quarters mid-month, and some industries start their year in July. Encoding the wrong quarter map quietly schedules every quarterly job one quarter off, which surfaces as 'the Q2 report ran in Q3' — discoverable, but embarrassing at board-report latency. The fix is documentation plus the same list grammar: a fiscal year starting October writes 10,1,4,7 and the rest of the expression is untouched.",
        ],
      },
      {
        heading: "Quarterly in production: the low-frequency ops calendar",
        body: [
          "At four fires a year, quarterly is the lowest-frequency cadence most teams operate, and its failure economics are unique: a missed fire is invisible for ninety days, so success alerting (heartbeat that must advance quarterly) is mandatory where failure alerting is merely useful. The jobs also tend to be the organization's most tedious — compliance reviews, access recertifications, dependency upgrades — which makes them the most likely to be skipped manually; the defense is making the quarterly job open a tracking ticket as its first action, converting the schedule into an auditable artifact rather than a hope. Idempotent reruns matter the same way: 'run it now' after a missed quarter must be safe, and a run ledger keyed on (job, quarter) is the standard shape.",
          "Platform forms: EventBridge cron(0 0 1 1,4,7,10 ? *) with the question mark in day-of-week, Quartz 0 0 0 1 1,4,7,10 ? (seconds leading), Celery crontab(month_of_year='1,4,7,10', day_of_month=1), systemd OnCalendar=*-01,04,07,10-01 00:00:00. Variants compose from the same fields: midnight-to-6 AM (0 6 1 1,4,7,10) lands reports at a civil hour; quarter-MID points (months 2,5,8,11 on the 15th — 0 0 15 2,5,8,11) schedule the mid-quarter checkpoint jobs that review rather than roll over. The simulator above enumerates the year's four fires and their weekdays, which matters when the job's recipients are office-bound humans.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Does 0 0 1 1,4,7,10 mean calendar quarters?",
        answer:
          "Yes — January, April, July, October: the four starts of a January-started calendar year's quarters. Fiscal calendars with different year starts shift the list: a US-federal (October-start) year writes 10,1,4,7, and 4-4-5 retail calendars do not align to the 1st at all. The month list is yours to encode; the rest of the expression (midnight of the 1st) stays fixed.",
      },
      {
        question: "How many times per year does a quarterly cron job run?",
        answer:
          "Four — once per quarter, on the 1st of January, April, July, and October for the calendar form. The full cadence math: every 90-92 days, with the interval varying by the month lengths in between. Because gaps are that long, add success alerting (a heartbeat that must advance each quarter) and a run ledger keyed on the quarter, so a missed fire — invisible for up to three months otherwise — is caught within days.",
      },
    ],
  },
  "yearly-on-january-1st": {
    sections: [
      {
        heading: "0 0 1 1 *: the annual boundary and what belongs on it",
        body: [
          "0 0 1 1 * fires once a year, at midnight on January 1st — minute 0, hour 0, day-of-month 1, month 1, any weekday — the most scoped schedule five-field cron can express. Its residents are the year-boundary jobs: archive-then-prune (move the completed year's data to cold storage and enforce retention windows against it), year-keyed rollovers (invoice sequences, document number series, fiscal tables, partition creation for the new year's data), 'as of December 31, 23:59:59' snapshots that freeze the year for reporting and audits, and the annual administrative cycle — access recertifications, domain and certificate inventories, insurance and license renewals — that compliance frameworks anchor to the calendar year.",
          "The boundary race is the schedule's one structural hazard: midnight January 1st shares its instant with the nightly batch, the monthly jobs (0 0 1 * * fires the same second — it is a strict superset schedule), and every New Year's automated greeting job ever written. The annual job must not race the December jobs still finishing: either sequence it later (0 1 1 1 — 1 AM, after the nightly wave completes) or give it an explicit dependency on the year-close job's completion stamp. The deeper discipline is the same as month-end: capture the business year at start, stamp all output with it, and never compute 'this year' after midnight — the year being archived is the year that ended, not the one that began while the job ran.",
        ],
      },
      {
        heading: "Annual jobs in practice: verification, idempotency, and the fiscal mismatch",
        body: [
          "A yearly fire gives one attempt per failure mode, so the job's design budget should be spent on verification and recovery rather than scheduling cleverness: verify the archive (checksums, restore test) inside the same run, write a run ledger keyed on (job, year) before work begins so a re-run resumes or refuses rather than double-archives, and alert on success — a heartbeat that must advance annually — because a silently-missed annual job surfaces at the worst possible time (the audit, the restore, the renewal deadline). Dry-run first is the annual-cadence superpower: schedule a 0 0 25 12 * rehearsal a week early that exercises everything except the irreversible step.",
          "The calendar-year assumption deserves the quarterly recipe's skepticism: fiscal years starting October (US federal), April (UK), July, or February (retail 4-4-5) move the real annual boundary, and 'yearly on January 1st' then fires at a nothing-special instant while the actual year-end passes unautomated. Encode your year: a fiscal year starting October 1 is 0 0 1 10 *; the fields carry any (day, month) pair. Moving targets are the genuine limit — Easter-anchored schedules, lunar new years, and 'first Monday after the first Wednesday' exist outside cron's grammar entirely and belong to job-side calendar computation or an external calendar service. The simulator above shows the next January 1sts and their weekdays — worth checking when the job's consumers are offices rather than machines.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What does each field of 0 0 1 1 * mean?",
        answer:
          "Minute 0, hour 0 (so midnight at the start of the day), day-of-month 1, month 1 (January), day-of-week unconstrained — together: midnight on January 1st, once a year. The two day fields are the ones to check when reading it: position 3 is day-of-month (1 = the first), position 5 is day-of-week (1 = Monday) — the same '1' in each position means something different, which is why the field table above labels every position explicitly.",
      },
      {
        question: "Can cron schedule a job for any date every year, like July 15th?",
        answer:
          "Yes — any fixed (day-of-month, month) pair works: 0 0 15 7 * fires at midnight every July 15th, and pairs like 0 9 1 10 (October 1st at 9 AM) encode fiscal-year starts. What cron cannot do is moving dates: Easter, lunar new year, or 'the third Thursday in November' have no fixed (day, month) and require job-side calendar computation or an external calendar API. Fixed civil dates are cron's home turf; floating dates belong in code.",
      },
    ],
  },
  "aws-eventbridge-every-hour": {
    sections: [
      {
        heading: "Six fields, one question mark: the EventBridge grammar",
        body: [
          "cron(0 * * * ? *) is the hourly schedule in AWS EventBridge's six-field dialect: minute, hour, day-of-month, month, day-of-week, year — the classic five with a year field appended. The expression's one visible novelty is the ? in the day-of-week position, and it is mandatory grammar, not style: EventBridge requires that exactly one of the two day fields be ? whenever the other is constrained (or *), because AWS refuses to evaluate a rule whose day fields could both constrain — the ambiguity five-field cron resolves with an OR that surprises people. Every EventBridge cron in this directory carries one ?: in dom when dow is pinned, in dow when dom is pinned.",
          "The dialect's other load-bearing rule is timezone: EventBridge evaluates all cron expressions in UTC — there is no per-rule timezone option, and the year field cannot help. An 'hourly' rule is therefore UTC-hourly: fire times align to UTC wall-clock, and a business-hours schedule for a specific region is a hand conversion (9 AM New York is hour 13 or 14 depending on DST, which a static expression cannot follow). For timezone-native schedules AWS's newer EventBridge Scheduler supports named timezones and DST — it is the recommended service when local-clock semantics matter, with EventBridge rules remaining the fit for UTC-anchored, event-bus-integrated schedules.",
        ],
      },
      {
        heading: "Hourly on AWS: rate expressions, targets, and the storm question",
        body: [
          "When wall-clock alignment is irrelevant — 'every hour' rather than 'on the hour' — EventBridge's rate expressions are the simpler spelling: rate(1 hour) fires every hour from rule creation, rate(1 day) daily, with minute-level minimum granularity. Choose cron form when the alignment matters (top-of-hour batch windows, UTC-midnight cutovers); choose rate when only the interval does. Either way the rule's targets define what 'fires' means: Lambda invocations (with cold starts — provisioned concurrency or SnapStart for latency-sensitive hourly work), SQS queue pushes, Step Functions executions for multi-step flows, and cross-account/event-bus fanouts, each with their own retry and DLQ policies that cron never had.",
          "The thundering-herd question follows the rule to AWS: cron(0 * * * ? *) aligns to UTC top-of-hour alongside every other hourly rule in the region, and services with per-minute billing granularity see the synchronized spike. The offset trick ports directly — cron(15 * * * ? *) or any minute of your choosing — and EventBridge Scheduler adds flexible time windows with jitter out of the box. The simulator above computes the five-field core your expression wraps; the ? and year field are dialect spelling, and the UTC evaluation is the semantic difference worth internalizing before writing business-hours rules in this dialect.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why does the EventBridge expression need the ? character?",
        answer:
          "AWS requires exactly one of the two day fields (day-of-month, day-of-week) to be ? — 'no specific value' — whenever the other is constrained, refusing rules where both day fields carry values because their combined semantics would be ambiguous. In cron(0 * * * ? *), dom is * and dow carries the ?, satisfying the rule. Writing * in both day fields is a validation error in EventBridge, unlike classic cron where both wildcards are legal.",
      },
      {
        question: "Are EventBridge cron schedules always in UTC?",
        answer:
          "Yes — EventBridge rules evaluate cron expressions in UTC with no per-rule override, so cron(0 * * * ? *) fires at the top of every UTC hour regardless of where your users are. Business-local schedules need manual UTC conversion (which drifts with DST), or the newer EventBridge Scheduler, which supports named timezones and DST-aware schedules. For '9 AM in the office's timezone' requirements, Scheduler is the AWS-native answer; rules remain ideal for UTC-anchored automation.",
      },
    ],
  },
  "aws-eventbridge-last-day-of-month": {
    sections: [
      {
        heading: "The L modifier: EventBridge's native last-day support",
        body: [
          "cron(0 0 L * ? *) fires at 00:00 UTC on the final day of every month — January 31st, April 30th, February 28th (29th in leap years) — with no guard logic and no candidate nights. The L in the day-of-month field is the entire mechanism: 'last day of month', evaluated by the scheduler against the real calendar. This is the expression the Unix guard pattern (59 23 28-31 with a tomorrow-is-the-1st check) exists to approximate, and AWS validating L at rule-creation time means a typo fails loudly instead of silently skipping months — a meaningful upgrade over a guard job whose date logic broke six months ago.",
          "The timing choice deserves a decision, because 00:00 UTC on the last day is midnight at the START of that day, not its end: a month-end billing close scheduled as cron(0 0 L * ? *) fires on the last day's midnight with the month's final day still ahead of it. If the job must run after the final day's activity, the honest expressions are cron(59 23 L * ? *) (23:59 on the last day) or cron(0 0 1 * ? *) — midnight on the 1st of the next month, closing the just-ended month as its first act. Teams porting from Unix guard jobs (which conventionally fire 23:59) most often want the second form; the L recipes in other dialects carry the same caveat.",
        ],
      },
      {
        heading: "L and friends: the modifier family EventBridge supports",
        body: [
          "L is the best-known of EventBridge's day-field modifiers but not the only one: W in day-of-month selects the nearest weekday to a given day (15W — the weekday nearest the 15th, used for business-day scheduling), L in combination with a day-of-month number (L-1 — the second-to-last day, for pre-close staging runs), and L in the day-of-week position means Saturday (7L-style constructions select the last named weekday of the month in Quartz-family dialects). EventBridge supports the core set — L, W, L-n in dom — while omitting Quartz's # nth-weekday operator; 'third Friday' in AWS therefore needs a Step Functions calendar check or a job-side guard, the same pattern five-field cron users know.",
          "Operational notes for the AWS-specific wrapper: the rule fires at 00:00 UTC sharp, so downstream consumers in other zones should key on the rule's own timestamps rather than local midnight assumptions; a Lambda target gets one invocation with the rule's retry policy applying on failure (dead-letter queue for the exhausted case — month-end jobs with no natural retry window until next month deserve a DLQ and a pager); and Step Functions is the better target for month-end closes with multiple ordered steps, since a failed middle step in a Lambda chain has no built-in resume. The five-field simulator above does not parse L — it is dialect grammar — but the monthly next-run list it shows for a fixed-day expression illustrates the calendar positions L generalizes over.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What does L mean in an EventBridge cron expression?",
        answer:
          "'Last' — in the day-of-month field, L stands for the final day of the month as evaluated against the real calendar: 31 in January, 30 in April, 28 or 29 in February. cron(0 0 L * ? *) fires at 00:00 UTC on each month's last day, with AWS validating the modifier at rule creation. Related modifiers extend the idea: L-3 is three days before month-end, 15W is the weekday nearest the 15th, and the guard-pattern arithmetic these replace disappears entirely.",
      },
      {
        question: "How is EventBridge's L different from the Unix 28-31 guard pattern?",
        answer:
          "Ownership of the calendar: L is evaluated by AWS against the real month (with rule-level validation catching errors), while the guard pattern fires on four candidate nights and a line of job code decides. The guard's cost is deliberate silent no-ops three or four nights a month that monitoring must whitelist; L's cost is dialect lock-in — portable only across Quartz-family schedulers. EventBridge has L, so use it there; keep the guard for plain five-field crontabs where L does not exist.",
      },
    ],
  },
  "quartz-every-30-seconds": {
    sections: [
      {
        heading: "The seconds field: what six-field Quartz adds to cron",
        body: [
          "*/30 * * * * ? fires twice a minute — at :00 and :30 of every minute's seconds — 120 times an hour, 2,880 times a day, and the schedule's existence is the point: five-field cron cannot express sub-minute intervals, and the seconds field Quartz prepends is the dialect's headline feature. The full Quartz grammar is seconds, minutes, hours, day-of-month, month, day-of-week, with an optional seventh year field; the ? rides in exactly one of the two day fields as in EventBridge, and the step form */30 anchors at zero here exactly as it does in every other field. Reads naturally left to right: 'every 30 seconds of every minute of every hour...'",
          "Legitimate tenants at 30-second cadence are narrower than the schedule's availability suggests: in-process cache or session refreshes where staleness is measured in seconds; payment-status pollers as the fallback leg under a webhook (check twice a minute, with the webhook as primary and this as the reconciliation); instrument and IoT telemetry aggregation; and game or trading loops that Quartz's in-process scheduler serves well. Against external APIs, 2,880 calls a day is a rate-limit line item to negotiate before deploying, and against any webhook-capable system the honest review question is 'why polling at all?' — 30-second polling is usually the transitional state before the webhook lands, not the destination.",
        ],
      },
      {
        heading: "Quartz's execution model: in-process, misfire policies, and the cluster question",
        body: [
          "Quartz schedules inside your JVM (or .NET port) — a scheduler instance holding triggers and firing jobs on a configured thread pool — so a 30-second trigger's reliability inherits the process's: redeploy the app mid-interval and the fire is governed by the trigger's misfire policy (fire-now, skip, or fire-all-missed per MisfireInstruction), not by any external guarantee. Thread-pool exhaustion is the cadence-specific hazard: 2,880 daily executions of a job that occasionally blocks can starve the pool and cascade into missed fires across every job the scheduler owns — cap job durations, size the pool for the worst resident, and monitor queue depth, not just fire counts.",
          "Clustering is Quartz's answer to the fleet question: scheduler instances sharing a database (JobStore with clustering enabled) elect leadership per-fire, so a 30-second trigger in a five-node cluster fires once, not five times — the distributed-lock problem solved at the framework layer, at the cost of a shared store and its latency on every fire. Outside the JVM, the Unix world's nearest equivalents are systemd timers (OnUnitActiveSec=30s, with the caveat that systemd coalesces within AccuracySec) or a supervisor loop with sleep 30 — both schedulers for the same need. The five-field simulator above cannot show second-level fires (its floor is one minute); the human-readable line and field table still confirm the grammar your Quartz instance will run.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "How does */30 in the seconds field differ from */30 in the minute field?",
        answer:
          "Position — Quartz's first field is seconds, so */30 there means :00 and :30 of every minute (120 fires an hour), while */30 in the second field (minutes) means the classic twice-hourly :00/:30 (two fires an hour). The 60x difference between misplacing one field is the standard Quartz porting bug; the field table above labels each position, and the leading-seconds layout is why every Quartz expression in this directory starts with a 0, an */N, or a *.",
      },
      {
        question: "Can standard Unix cron run a job every 30 seconds?",
        answer:
          "No — five-field cron's finest granularity is one minute; there is no seconds field. The nearest equivalents: two cron lines twelve seconds apart cannot do it either (minutes are the floor), so the real options are systemd timers (OnUnitActiveSec=30s on a .timer unit), Quartz/Spring-style in-process schedulers, or a supervised loop (while true; do work; sleep 30; done) under a process manager. Cron-based approximations — like firing two jobs at :00 and :30 — halve the gap but remain minute-locked at one minute minimum.",
      },
    ],
  },
  "quartz-first-monday-of-month": {
    sections: [
      {
        heading: "The # operator: Quartz's nth-weekday grammar",
        body: [
          "0 0 12 ? * 2#1 fires at 12:00 on the first Monday of every month, and the 2#1 in the day-of-week field is Quartz's ordinal operator: weekday#nth-occurrence. Reading it requires Quartz's numbering, which differs from Unix cron's: Quartz counts 1 = SUN through 7 = SAT, so Monday is 2 (Unix would call it 1), and #1 selects that weekday's first occurrence within the month. The ? occupies day-of-month because exactly one day field must be unconstrained — same rule as EventBridge. Together: 'the Monday (#2's) first appearance (#1) in each month.' The family extends mechanically: 2#2 is the second Monday, 3#2 the second Tuesday (Patch Tuesday in Quartz's native spelling), 6#5 the fifth Friday of months that have one.",
          "The operator's edge case is the fifth occurrence: #1 through #4 exist in every month (even 28-day February contains exactly four of each weekday), but #5 exists only in months long enough to hold a fifth of that weekday — a 5#5 trigger simply does not fire in the other months, silently by design. Schedules relying on #5 need either acceptance of the skip, a fallback #4, or job-side logic. The related modifier L handles the opposite question: 6L is the LAST Friday of the month (last-named-weekday), and 2L the last Monday — between # (nth from start) and L (nth from end), Quartz covers the ordinal weekday calendar that five-field cron cannot approach without guard code.",
        ],
      },
      {
        heading: "First-Monday workloads: the maintenance-calendar pattern",
        body: [
          "The first Monday of the month is operations' favorite recurring appointment, and the schedule's residents show why: monthly maintenance windows placed early in the month (leaving three-plus weeks before the next one for follow-ups), monthly patch and dependency review cycles, access recertifications and compliance checkpoints, billing-cycle opens, and the monthly report generation that lands 'first Monday morning' by policy. Noon rather than midnight because these are supervised activities — a maintenance window people participate in — and 12:00 gives the morning's preparation (staging rehearsal, checklist review) a deadline and the afternoon's execution a start gun.",
          "Porting notes complete the picture: Unix five-field cron has no # and needs the guard pattern (fire weekly on Mondays, 0 12 * * 1, with a day-of-month ≤ 7 check); EventBridge likewise lacks # and falls back to the same guard or a Step Functions calendar; Spring's cron (since 5.3) and the Quarts-compatible dialects accept the # syntax directly; Salesforce's Apex cron supports it with its own numbering — also 1 = SUN — so the same 2#1 semantics port there, and this directory's Salesforce recipes show the spelling. Everywhere the numbering differs from Unix, names-plus-ordinals documentation ('first Monday') beats raw expressions for human review — the expression above is for the scheduler; the words are for the runbook.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why is first Monday 2#1 and not 1#1 in Quartz?",
        answer:
          "Quartz numbers day-of-week 1 = SUN through 7 = SAT, so Monday is 2 — and 1#1 would be the first Sunday. The Unix convention (0/7 = SUN, 1 = MON) is inverted, which makes 2#1 the correct spelling for first Monday and the numbering mismatch the standard Quartz porting bug. When in doubt, remember the family: 3#1 first Tuesday, 4#1 first Wednesday, and 1#1 first Sunday — Quartz's 1 is always Sunday.",
      },
      {
        question: "What happens in months that have no fifth occurrence, like a 5#5 trigger?",
        answer:
          "Nothing — the trigger simply does not fire that month, silently: #5 exists only in months containing a fifth of that weekday (roughly a third of months for any given weekday). #1 through #4 are safe — even 28-day February holds exactly four of every weekday — so schedules needing guaranteed monthly execution should anchor at #1-#4, or add explicit fallback logic. The same edge applies to L-based constructions only at month lengths' extremes; L itself always resolves to a real date.",
      },
    ],
  },
  "spring-boot-daily": {
    sections: [
      {
        heading: "@Scheduled's cron: six fields, seconds first, and the porting trap",
        body: [
          "@Scheduled(cron = \"0 0 0 * * *\") fires at midnight in Spring's dialect, and its grammar is the first thing to internalize: Spring cron expressions have six (optionally seven with year) fields with SECONDS leading — seconds, minutes, hours, day-of-month, month, day-of-week. A five-field crontab line pasted verbatim fails validation (too few fields), and the standard fix is prepending the seconds value: 0 0 0 * * * is midnight; */5 * * * * becomes 0 */5 * * * *. Since Spring 5.3 the parser is CronExpression and supports the full Quartz-family modifier set — L, W, and # in the day fields — closing the gap with the dedicated schedulers; earlier versions' CronSequenceGenerator lacked them.",
          "The annotation's other load-bearing knobs: @EnableScheduling on a configuration class activates the scheduler (the missing-annotation failure mode is a schedule that silently never fires); zone pins the evaluation timezone — @Scheduled(cron = \"0 0 0 * * *\", zone = \"Europe/Berlin\") fires Berlin midnight regardless of server clock, the clean answer to the midnight-timezone question; and property placeholders externalize the expression — @Scheduled(cron = \"${jobs.daily}\") reads application.yml, so the schedule is configuration rather than compiled code. Three knobs, and most Spring scheduling incidents trace to one of them being absent.",
        ],
      },
      {
        heading: "The single-threaded default: TaskScheduler sizing and overlap behavior",
        body: [
          "Spring's @Scheduled runs on a TaskScheduler whose default is single-threaded — every cron, fixed-rate, and fixed-delay task in the application shares one thread, and the consequences are structural: a midnight job that runs forty minutes blocks every other scheduled task behind it, delays cascade silently, and fixed-rate schedules drift. Production applications size a pool explicitly (ThreadPoolTaskScheduler with poolSize sized to the concurrent-schedule worst case) or register their own TaskScheduler bean — it is the single highest-value line of Spring scheduling configuration and the one most often missing. SchedulingConfigurer is the escape hatch for full programmatic control over trigger wiring.",
          "Overlap semantics differ by schedule type and deserve stating once: cron and fixed-delay schedules never overlap a still-running previous execution (the next fire waits), while fixed-rate schedules overlap by default unless the pool forces queuing — the opposite of what many teams assume. Midnight-migration notes complete the picture: containers default to UTC (so zone = \"...\" is the honest way to encode business midnights), Kubernetes CronJobs remain the better home for jobs that must survive pod restarts with catch-up semantics, and the five-field simulator above validates the last five fields of the Spring expression — the leading seconds value (0 here) is the dialect prefix Spring adds.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why does my Spring @Scheduled cron expression fail to parse?",
        answer:
          "Almost certainly a five-field expression: Spring requires six fields with seconds first. Prepend the seconds value — 0 0 0 * * * for midnight, 0 */5 * * * * for every five minutes, 0 0 * * * * for hourly. On Spring 5.3+, the parser also accepts L, W, and # day-field modifiers; older versions reject them. If the schedule silently never fires instead, check for @EnableScheduling — the second-most-common cause.",
      },
      {
        question: "What timezone does Spring's @Scheduled cron use?",
        answer:
          "The JVM's default timezone — typically UTC in containers, the host's local time on bare metal — unless the annotation pins one: @Scheduled(cron = \"0 0 0 * * *\", zone = \"Asia/Kolkata\") evaluates the expression in that zone regardless of the server clock. The zone attribute is the reliable way to encode business-midnight semantics; relying on server defaults reproduces the classic drift when the app moves between environments with different clocks.",
      },
    ],
  },
  "cloudflare-every-hour": {
    sections: [
      {
        heading: "Workers Cron Triggers: plain five-field cron on the edge",
        body: [
          "0 * * * * is the hourly Cron Trigger for a Cloudflare Worker, and the dialect is refreshingly plain: standard five-field Unix cron, no seconds field, no ? placeholders, no year field — written in the wrangler.toml (or wrangler.jsonc) crons array: crons = [\"0 * * * *\"]. The Worker's scheduled() handler receives each fire as a ScheduledEvent (with event.cron carrying the matching expression when multiple schedules share a Worker), runs on Workers' runtime with its CPU limits, and returns; failures surface in Workers observability and can retry per the handler's configured behavior. It is the tightest path from 'a cron expression' to 'code that runs on it' — no server, no crontab file, no daemon.",
          "Two platform semantics matter before relying on it. UTC only: the trigger evaluates the expression in UTC with no per-Worker timezone, so 'hourly' is UTC-hourly (harmless here, decisive for business-hours schedules — Cloudflare's answer for local-clock behavior is application logic or an external scheduler). Single-location execution: a scheduled invocation does NOT fan out to every data center — each fire executes in one location (by default chosen near the origin or via the handler's geo hints / scheduled event's preferred region), so the job runs once globally per slot, which is exactly what most maintenance work wants and a surprise for teams assuming edge-fanout semantics.",
        ],
      },
      {
        heading: "The hourly edge workload: what belongs on it, and the limits",
        body: [
          "Hourly Workers cron is the home of edge-native maintenance: KV namespace cleanup (expiring stale keys and compacting metadata), cache purge and pre-warm passes (invalidating stale assets so the next request regenerates), feed and upstream polling written as fetch-then-store into KV, R2, or D1, certificate and config refresh checks, and hourly usage metering rolls. The workloads share a shape: small, stateless, network-bound — well inside Workers' CPU and memory ceilings — with state delegated to KV/R2/D1 rather than local disk. Jobs needing long durations or heavy compute outgrow the platform: queue consumers or scheduled containers are the escalation paths, not larger cron entries.",
          "Limits worth knowing before design: a Worker supports up to five cron triggers (multiple schedules per Worker are the free-tier-friendly pattern — one Worker, several cadences, event.cron disambiguating), and per-schedule overlap behavior is best-effort rather than a hard lock — a handler that might exceed its interval should guard itself (an idempotency key in KV with TTL is the idiomatic edge lock, atomic and globally consistent). GitHub Actions' inactivity-disable has no analog here — schedules persist through quiet periods — which makes Workers cron the dependable choice for low-frequency edge chores. The simulator above validates the five fields verbatim; the wrapper is the wrangler array entry and the scheduled() handler.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Does a Cloudflare Workers cron trigger run in every data center?",
        answer:
          "No — each scheduled fire executes in a single location, not edge-fanout: the invocation lands in one Worker instance (location influenced by the platform's scheduling and any handler hints), runs the scheduled() handler once, and the rest of the network is untouched. That is the desired semantics for maintenance work (one global run per slot) and the wrong assumption for work that wanted per-region execution — that pattern needs explicit fanout (e.g., writing to a queue or using Durable Objects per region), not more cron entries.",
      },
      {
        question: "How many cron schedules can one Cloudflare Worker have?",
        answer:
          "Up to five Cron Triggers per Worker — the crons array in wrangler.toml holds up to five expressions, each firing the same scheduled() handler, which disambiguates via event.cron (the literal expression that fired). One Worker with five schedules (say */5, hourly, daily, weekly, monthly entries) is the idiomatic free-plan pattern; each additional Worker gets its own five. The expressions are standard five-field cron evaluated in UTC.",
      },
    ],
  },
  "salesforce-daily-at-midnight": {
    sections: [
      {
        heading: "The Salesforce cron dialect: six fields, GMT evaluation, System.schedule",
        body: [
          "0 0 0 * * ? is midnight in Salesforce's cron dialect, and the grammar is Quartz-family with Salesforce-specific rules: six fields (seconds, minutes, hours, day-of-month, month, day-of-week — no year field), ? mandatory in exactly one of the two day fields, day-of-week numbered 1 = SUN through 7 = SAT, and the L modifier supported in the day fields. The expression is consumed by System.schedule('NightlyJob', '0 0 0 * * ?', new NightlySchedulable()) in Apex (or scheduled via the UI's equivalent), where the Schedulable class's execute() method carries the work. The job's name matters operationally: scheduling again with the same name replaces the prior schedule, which is the idempotent-deploy pattern — schedule-by-name in setup scripts so re-runs update rather than duplicate.",
          "The dialect's decisive semantic is timezone: Salesforce evaluates cron expressions in GMT, not in the organization's default timezone and not in the scheduling user's locale — 'midnight' here is 00:00 GMT, which is 5:30 PM in India, 4-5 PM in New York, and 9-10 AM in Sydney. Business-midnight schedules (nightly data loads timed to the org's quiet hours) therefore need GMT conversion encoded in the fields — 00:00 org-local midnight in a GMT+5:30 org is 18:30 GMT, written 0 30 18 * * ? — or, better, the batch-interface conventions: schedule slightly off the GMT midnight peak (00:15, 01:00 GMT) because every org's default-suggested jobs cluster there, and Salesforce's shared infrastructure feels the herd.",
        ],
      },
      {
        heading: "Scheduling limits and the Apex ecosystem around the expression",
        body: [
          "The governing limits: an org may have up to 100 scheduled Apex jobs active at once (System.schedule enqueued — each counts even while sleeping between fires), 50 batch executions concurrently of the broader async pool, and the flexible scheduling nuance that exact-time execution is best-effort — Salesforce queues and throttles jobs under load, so a midnight-scheduled job may run minutes later; anything needing precise timing or ordering should chain explicitly (a Schedulable whose execute() launches a Batchable, with the batch's finish method launching the next stage) rather than scheduling a cascade of clocks. The ScheduledJobs page and the AsyncApexJob object make the queue observable — scheduled jobs are rows, queryable and cancellable by CronTrigger record.",
          "The idiom complete: the schedule expression above is the trigger; the Schedulable class is usually a thin launcher for a Database.Batchable (which gets chunking, retry, and scope-based parallelism), with System.scheduleBatch as the alternative when the work is inherently batch-shaped and a one-off or rescheduled cadence suffices. Testing scheduled code follows Apex norms (Test.startTest/stopTest flushes the queue) and the simulator above validates the six fields — including the ? placement Salesforce enforces — so the expression pasted into System.schedule behaves exactly as the field table shows. This directory's Salesforce hub carries the full field reference and the L/# recipes (month-end via L, nth-weekday via #) for the schedules five-field cron cannot say.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "What timezone does Salesforce use to evaluate cron expressions?",
        answer:
          "GMT/UTC — Salesforce evaluates System.schedule expressions in GMT regardless of the organization's default timezone or the scheduling user's locale. 0 0 0 * * ? fires at 00:00 GMT, which is 5:30 PM the previous evening in a GMT+5:30 org. For org-local midnight, convert and encode: 18:30 GMT for +5:30, written 0 30 18 * * ?. The CronTrigger object's records show nextFireTime in GMT, which is the definitive check.",
      },
      {
        question: "Why does the Salesforce cron expression need ? in a day field?",
        answer:
          "Salesforce requires exactly one of day-of-month and day-of-week to be ? (the 'no specific value' placeholder) whenever the other is specified — the Quartz-family rule against ambiguous day-field combinations. In 0 0 0 * * ?, day-of-month is * and day-of-week carries the ?. Writing values in both day fields (or * in both where values are expected) raises a compile/validation error; the ? is grammar, not convention, across Salesforce, Quartz, and EventBridge alike.",
      },
    ],
  },
  "salesforce-third-friday": {
    sections: [
      {
        heading: "The # operator in Apex: reading 6#3",
        body: [
          "0 0 12 ? * 6#3 fires at noon on the third Friday of every month, and the 6#3 carries the schedule: day-of-week 6, third occurrence — Quartz's ordinal grammar in Salesforce's dialect. The numbering is the part to check twice: Salesforce counts 1 = SUN through 7 = SAT, so Friday is 6 (Unix cron would write Friday as 5, Quartz as 6 — here Quartz and Salesforce agree). #3 selects the third Friday within the month, and the ? sits in day-of-month as the dialect requires — exactly one day field may be unconstrained. The whole expression reads: '12:00, the sixth weekday's (#3) third appearance, every month.'",
          "The schedule's residents are the nth-weekday business calendar: third-Friday cut-offs that payroll and finance run on (options expiry anchors the third Friday in finance domains), monthly license and subscription renewals dated by policy to a specific weekday occurrence, 'monthly report, delivered Friday, third week' distribution jobs, and governance cadences — steering-committee reminders, monthly all-hands prep — pinned to a weekday-anchored monthly rhythm. Three Fridays exist in every month (even 28-day February contains exactly four of each weekday), so #3 fires twelve times a year without exception — the reliability edge that #5 lacks, and why #1-#3 are the safe ordinals for anything load-bearing.",
        ],
      },
      {
        heading: "The ordinal family in Salesforce: #, L, and the boundaries of the grammar",
        body: [
          "The operator family extends to every ordinal question a monthly-weekday calendar asks: 6#1 first Friday, 2#2 second Monday (2 = Monday here), 7#4 fourth Saturday, and the L modifier answers from the other end — 6L is the last Friday of the month, L the last day of month (this directory's Salesforce month-end recipe), L-2 the second-to-last day. What the grammar does not have: 'last business day' (L lands on weekends when the month ends on one — the job-side weekday check remains necessary), holidays, and org-specific calendars; those stay in Apex code, where a Calendar check inside execute() extends the schedule's precision the same way Unix guard jobs do.",
          "Operational notes for the Apex wrapper: System.schedule('ThirdFriday', '0 0 12 ? * 6#3', new ReportSchedulable()) registers the job under its name — rescheduling with the same name replaces (the idempotent-deploy pattern), and the CronTrigger record exposes NextFireTime for the definitive 'when does it run next' query. Noon (12 in the hour field — Salesforce clock times are 24-hour as everywhere) is deliberate for these workloads: distribution and reminder jobs land midday org-time-adjacent rather than at the GMT-midnight herd. The simulator above validates the six fields including the # syntax, and this directory's Salesforce hub carries the full special-character reference for the L/W/# family.",
        ],
      },
    ],
    extraFaqs: [
      {
        question: "Why is Friday 6#3 and not 5#3 in Salesforce cron?",
        answer:
          "Salesforce numbers day-of-week 1 = SUN through 7 = SAT, making Friday the sixth day — so the third Friday is 6#3. The Unix convention (0/7 = SUN, 1 = MON ... 5 = FRI) would say 5#3, and that mismatch is the standard porting bug between Unix crontabs and Apex schedules. Quartz uses the same 1 = SUN numbering as Salesforce, so Quartz-family expressions port to Apex unchanged; Unix expressions need the numbers remapped (or day names spelled out where the context allows).",
      },
      {
        question: "Does the third-Friday schedule ever skip a month?",
        answer:
          "Never — every month contains at least four occurrences of every weekday (28 days is exactly four weeks), so #3 always resolves: twelve fires a year, guaranteed. The fragile ordinal is #5, which exists only in months long enough to hold a fifth of that weekday (about a third of the year for any given day) and silently skips the rest. For load-bearing monthly work, #1-#3 are unconditional, #4 is safe, and #5 needs either acceptance of the skips or explicit fallback logic in the job.",
      },
    ],
  },
};

export function getRecipeDeepContent(slug: string): RecipeDeepContent | undefined {
  return RECIPE_DEEP_CONTENT[slug];
}

export function deepContentSlugs(): string[] {
  return Object.keys(RECIPE_DEEP_CONTENT);
}

export function deepContentRecipe(slug: string): CronRecipe | undefined {
  return getRecipe(slug);
}
