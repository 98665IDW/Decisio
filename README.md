# Decisio — the team's decision memory

Codegeist 2026 submission (Atlassian / Devpost). One Jira Forge app that
stacks four prize surfaces:

- **Category:** Apps for Software Teams
- **Bonus:** Best Agents — Rovo/Assignable agents (`rovo:agent`)
- **Bonus:** Best app with Atlassian MCP (`rovo:mcp`)
- **Bonus:** Best Marketplace published app
- (Stretch) Best apps with Teamwork Graph integration

## What it does

Teams re-decide the same things because past decisions live scattered
across resolved Jira issues and Confluence pages. Decisio is the team's
decision memory:

1. A **Jira issue panel** shows the past decisions related to the issue
   you are viewing — title, date, decider, source link, a match-centred
   excerpt — and flags the ones that may contradict the issue in front
   of you.
2. A **Rovo agent** answers "Has this been decided before?" with
   citations, checks proposals for contradictions, and records new
   decisions back into Confluence.
3. **MCP tools** (`searchDecisions`, `getDecision`,
   `checkContradiction`) expose the same capability to any MCP client.
4. A **rovo:skill** (`decision-memory`) teaches agents the
   check-first procedure: search, read the full record, check for
   contradictions, cite sources, never invent a decision.

## How it works

```
manifest.yml            modules: issue panel, rovo:agent, rovo:mcp,
                        rovo:skill, 4 actions, 1 resolver function,
                        1 UI Kit frontend resource
src/index.js            resolver wiring (one handler backs the agent
                        actions, the MCP tools, and the panel's
                        getRelatedForIssue lookup)
src/frontend/index.jsx  issue panel UI (UI Kit): React app that invokes
                        the resolver over the Forge bridge; loading,
                        error, empty and results states;
                        contradiction banner
src/lib/decisions.js    Forge API layer: JQL/CQL search with phrase →
                        OR fallback, relevance ranking, full-record
                        fetch, Confluence decision recording
src/lib/scoring.js      pure logic: relevance score + contradiction
                        heuristics (stance dimensions, negation)
src/lib/text.js         pure helpers: tokenising, light stemming, ADF
                        → text, HTML stripping, excerpts
skills/decision-memory/ the rovo:skill source
test/                   node:test unit tests for the pure modules
scripts/                offline validation (syntax + manifest schema)
```

**Decision search.** A topic is reduced to keywords, then searched in
parallel: Jira via JQL (`text ~ "…" AND statusCategory = Done`, on the
current `/rest/api/3/search/jql` endpoint) and Confluence via CQL
(`type = page`). If a phrase search finds nothing, it retries with an
OR of the single terms. Results are ranked by a relevance score
(title overlap counts double) with recency as tie-break — not by date
alone.

**Contradiction check.** Deliberately transparent heuristics, never a
black box: for each past decision on the topic it computes topic
overlap plus stance signals — five curated antonym dimensions
(adopt/reject, allow/block, build-in-house/buy, required/optional,
increase/reduce) and terms that are negated in one text but not the
other. A flag is only raised when strong overlap *and* opposing stance
coincide, and every result carries its reasons ("Opposite stance on
adoption: proposal says "migrate to", past decision says "rejected"")
so a human can judge. Verdicts: `potential-contradiction`, `related`,
`weakly-related`, `unrelated`.

## Local development & validation (no Atlassian account needed)

```bash
npm test        # 17 unit tests over the pure text/scoring modules
npm run check   # Babel-parse every source file (JSX-aware) and
                # validate manifest.yml against the @forge/manifest
                # schema bundled with the Forge CLI packages
```

Current status of both: **all passing** (verified 2026-12-07).

`forge lint` currently stops at "Not logged in" — in CLI 16 it needs
an authenticated session, which is part of the deployment step below.

## Deploy (needs the user's Atlassian account)

```bash
forge login                 # user's Atlassian API token (secure entry, never chat)
forge register              # replaces the placeholder app id in manifest.yml
forge deploy                # deploys to the development environment
forge install --site <your-dev-site>.atlassian.net --product jira
forge tunnel                # local testing against the dev site
```

Rovo must be activated on the dev site for the agent and MCP modules.
Marketplace listing: submit via the Atlassian Marketplace vendor flow
once the app installs cleanly on a fresh site.

## Why this idea

The Codegeist theme is context: "Teamwork Graph connects goals, work,
people, decisions, and outcomes like associative memory." Decisio is
that associative memory, pointed at the one thing teams lose most:
decisions. It is deliberately different from the release-readiness
gate concept (a near-identical "ReleaseGate" project was published
publicly on 2026-12-05), which would have cost us the Innovation score.

## Status (2026-12-07)

- [x] Forge CLI 16.0.0 available on the VM (via npx @forge/cli)
- [x] Core implementation: search, ranking, contradiction check,
      recording, panel with loading/empty/error states
- [x] Offline validation: syntax 9/9, manifest schema valid, tests 17/17
- [x] User confirmed the Decisio pivot (2026-12-07)
- [ ] User: Devpost account + Join Hackathon (in progress)
- [ ] User: Atlassian developer site
- [ ] `forge login` + `forge register` + first deploy + install on dev site
- [ ] `forge lint` full run (needs the login above)
- [ ] Seed demo data (sample Jira issues + Confluence decisions) for the video
- [ ] Demo video (<5 min, public YouTube) + English write-up
- [ ] Marketplace listing submitted
- [ ] Submit on Devpost before 22 Dec 2026 12:00 PT (23 Dec 03:00 WIB)

## Install for judges

Install Decisio on your Jira + Confluence site:
https://developer.atlassian.com/console/install/09917987-713d-429e-8a80-d058197708ac?signature=AYABeH0XFdNv3a48PyRi8JEaqoYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBj8wfj5Q6rdxaDSfjZiuIgwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDFqfb4BLXdOdZCVAUAIBEIA7xTT%2F8ApJP16PLX7MH%2BhdzHP6P0ry37prVbpmAM6n%2Fkjyr0NBkHBhIO2xxna6zEqEcT%2FCIS2LlGZD1lAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHXK4FeKFrPR2ItuvFWDIFOAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMgCEUZ5JObqx%2FV5m4AgEQgDvY1WzmsvA%2BvJsC1HM2I%2BJvqCFEBXSelJs11CEGt%2F9Fk0d8IOE2ToQkLoEzOSQfnrEPV0Wovft8uf30WQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARYPJ67Ai2xxG8etJUHH%2BLAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx%2BP%2B%2B5XqdWugBDRLQCARCAO%2BtycrbCJmeAFRBfklmtdrASw1RixICfZOsuB5DF34wKLJ5NpUNlnwesaAQ0h%2Fl7SQXbIJoc%2FPmXzI%2FfAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIVT5qj3ZZcN4wZN75Uft4f%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ7FR5VeHaBsc061RlNpoapQ%2FE6RBgDhzQkueKpE03kdYuyixM5M%2BbbJTlZhEAHtI6OnuoT%2F1cvO7Aid%2FVlF53PXW0%3D&product=jira&product=confluence

Demo video: https://youtu.be/e-jh8Cfrpe0
