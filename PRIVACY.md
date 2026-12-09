# Privacy Policy — Decisio

_Last updated: 10 December 2026_

Decisio is an Atlassian Forge app for Jira and Confluence, developed by Indra Wijaya. This policy explains what data the app accesses and how it is handled.

## Data the app accesses

When installed on an Atlassian site, Decisio reads, at request time only:

- Jira issue summaries and metadata (such as status, creation date, and reporter display name) in projects the user can access, to find and rank past decisions.
- Confluence page titles and content in spaces the user can access, to include documented decisions in the same ranking.

This access happens through the official Jira and Confluence REST APIs, under the permissions of the signed-in user, and only while the user is using the app (opening the issue panel or chatting with the Rovo agents).

## Data storage

Decisio does **not** store personal data. The app keeps no database of user information, does not copy Jira or Confluence content to any external system, and does not retain issue or page content after a request completes. Ranking is computed in memory at request time.

## Data sharing and tracking

- Decisio runs entirely on Atlassian's Forge platform infrastructure.
- No data is sent to third-party servers, advertisers, or analytics services.
- The app contains no tracking, cookies, or fingerprinting.

## Your control

Site administrators can uninstall Decisio at any time from the site's app management page, which immediately ends the app's access. Because the app stores nothing, uninstalling removes all of its access with no residual data held by the developer.

## Contact

Questions about this policy: indratondra12@gmail.com
