// Decisio backend: all Jira/Confluence access lives here, on top of the
// pure text/scoring helpers. Used by the resolver actions (Rovo agent,
// MCP tools) and directly by the issue panel (UI Kit renders server-side
// in the Forge runtime).

import api, { route } from '@forge/api';
import {
  keywords, adfToText, stripHtml, excerpt, escapeHtml,
} from './text.js';
import { relevanceScore, analyzeContradiction } from './scoring.js';

const JIRA_FIELDS = 'summary,description,status,resolution,updated,assignee,reporter';
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]+-\d+$/;

async function ensureOk(res, what) {
  if (res.ok) return;
  let detail = '';
  try {
    detail = (await res.text()).slice(0, 300);
  } catch {
    detail = '';
  }
  throw new Error(`${what} failed with status ${res.status}${detail ? `: ${detail}` : ''}`);
}

function jiraIssueUrl(self, key) {
  if (!self) return null;
  return self.replace(/\/rest\/api\/3\/issue\/[^/]+.*$/, `/browse/${key}`);
}

function confluencePageUrl(page) {
  const links = page?._links || {};
  if (links.webui) return `${links.base || ''}${links.webui}`;
  return null;
}

// --- Search -----------------------------------------------------------------

function buildJql(words, excludeKey, useOr) {
  const terms = useOr
    ? `(${words.map((w) => `text ~ "${w}"`).join(' OR ')})`
    : `text ~ "${words.join(' ')}"`;
  let jql = `${terms} AND statusCategory = Done`;
  if (excludeKey && ISSUE_KEY_PATTERN.test(excludeKey)) {
    jql += ` AND key != ${excludeKey}`;
  }
  return `${jql} ORDER BY updated DESC`;
}

async function runJiraSearch(jql, maxResults) {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=${String(maxResults)}&fields=${JIRA_FIELDS}`,
  );
  await ensureOk(res, 'Jira search');
  const data = await res.json();
  return data.issues || [];
}

function mapJiraIssue(issue) {
  const fields = issue.fields || {};
  const bodyText = adfToText(fields.description).trim();
  const resolution = fields.resolution?.name || null;
  return {
    sourceType: 'jira',
    sourceId: issue.key,
    title: fields.summary || issue.key,
    url: jiraIssueUrl(issue.self, issue.key),
    status: fields.status?.name || null,
    resolution,
    updated: fields.updated || null,
    decidedBy: fields.assignee?.displayName || fields.reporter?.displayName || null,
    decisionText: [fields.summary, bodyText, resolution ? `Resolution: ${resolution}` : '']
      .filter(Boolean)
      .join('. '),
  };
}

async function searchJiraDecisions(words, limit, excludeKey) {
  if (!words.length) return [];
  let issues = await runJiraSearch(buildJql(words, excludeKey, false), limit * 3);
  if (!issues.length && words.length > 1) {
    // Phrase search found nothing — retry with an OR of the single terms.
    issues = await runJiraSearch(buildJql(words, excludeKey, true), limit * 3);
  }
  return issues.map(mapJiraIssue);
}

function buildCql(words, useOr) {
  const terms = useOr
    ? `(${words.map((w) => `text ~ "${w}"`).join(' OR ')})`
    : `text ~ "${words.join(' ')}"`;
  return `${terms} AND type = page ORDER BY lastmodified DESC`;
}

async function runConfluenceSearch(cql, limit) {
  const res = await api.asUser().requestConfluence(
    route`/wiki/rest/api/content/search?cql=${cql}&limit=${String(limit)}&expand=${'version,space'}`,
  );
  await ensureOk(res, 'Confluence search');
  const data = await res.json();
  return data.results || [];
}

function mapConfluencePage(page) {
  return {
    sourceType: 'confluence',
    sourceId: page.id,
    title: page.title || `Page ${page.id}`,
    url: confluencePageUrl(page),
    status: 'Decision record',
    resolution: null,
    updated: page.version?.when || null,
    decidedBy: page.version?.by?.displayName || null,
    space: page.space?.key || null,
    // Search results carry no body; the title is the ranking signal until
    // the record is enriched by getDecisionContext.
    decisionText: page.title || '',
  };
}

async function searchConfluenceDecisions(words, limit) {
  if (!words.length) return [];
  let pages = await runConfluenceSearch(buildCql(words, false), limit * 3);
  if (!pages.length && words.length > 1) {
    pages = await runConfluenceSearch(buildCql(words, true), limit * 3);
  }
  return pages.map(mapConfluencePage);
}

// --- Public operations --------------------------------------------------------

/**
 * Find past decisions in resolved Jira issues and Confluence pages,
 * ranked by relevance to the topic (not just recency).
 */
export async function findPastDecisions({ topic, limit = 5, excludeIssueKey = null } = {}) {
  const cleanTopic = (topic || '').trim();
  if (!cleanTopic) throw new Error('A topic is required to search past decisions.');
  const cap = Math.min(Math.max(Number(limit) || 5, 1), 25);
  const words = keywords(cleanTopic);
  if (!words.length) {
    return { topic: cleanTopic, count: 0, decisions: [] };
  }

  const [jira, confluence] = await Promise.all([
    searchJiraDecisions(words, cap, excludeIssueKey),
    searchConfluenceDecisions(words, cap),
  ]);

  const ranked = [...jira, ...confluence]
    .filter((d) => !(excludeIssueKey && d.sourceType === 'jira' && d.sourceId === excludeIssueKey))
    .map((d) => ({
      ...d,
      relevance: Math.round(relevanceScore(cleanTopic, d.title, d.decisionText) * 100),
    }))
    .sort((a, b) => (b.relevance - a.relevance)
      || (new Date(b.updated || 0) - new Date(a.updated || 0)))
    .slice(0, cap);

  return {
    topic: cleanTopic,
    count: ranked.length,
    decisions: ranked.map((d) => ({
      ...d,
      excerpt: excerpt(d.decisionText, words),
    })),
  };
}

/** Fetch the full record of one decision (Jira issue or Confluence page). */
export async function getDecisionContext({ sourceType, sourceId } = {}) {
  if (!sourceType || !sourceId) {
    throw new Error('Both sourceType ("jira" or "confluence") and sourceId are required.');
  }

  if (sourceType === 'jira') {
    if (!ISSUE_KEY_PATTERN.test(sourceId)) {
      throw new Error(`"${sourceId}" is not a valid Jira issue key.`);
    }
    const res = await api.asUser().requestJira(
      route`/rest/api/3/issue/${sourceId}?fields=${`${JIRA_FIELDS},comment`}`,
    );
    await ensureOk(res, `Fetching Jira issue ${sourceId}`);
    const issue = await res.json();
    const base = mapJiraIssue(issue);
    const comments = (issue.fields?.comment?.comments || []).slice(-3).map((c) => ({
      author: c.author?.displayName || null,
      created: c.created || null,
      body: adfToText(c.body).trim(),
    }));
    return {
      ...base,
      excerpt: excerpt(base.decisionText, keywords(base.title)),
      recentComments: comments,
    };
  }

  if (sourceType === 'confluence') {
    // Atlassian removed the v1 content endpoint (410 Gone); use API v2.
    const res = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages/${sourceId}?body-format=${'storage'}`,
    );
    await ensureOk(res, `Fetching Confluence page ${sourceId}`);
    const page = await res.json();
    const bodyText = stripHtml(page.body?.storage?.value || '');
    const result = {
      sourceType: 'confluence',
      sourceId: String(page.id ?? sourceId),
      title: page.title || `Page ${sourceId}`,
      decisionText: [page.title, bodyText].filter(Boolean).join('. '),
      excerpt: excerpt(bodyText || page.title, keywords(page.title)),
      body: bodyText.slice(0, 4000),
    };
    if (page.version?.createdAt) result.updated = page.version.createdAt;
    const webui = page._links?.webui;
    if (webui && (webui.startsWith('http') || page._links?.base)) {
      result.url = webui.startsWith('http') ? webui : `${page._links.base}${webui}`;
    }
    return result;
  }

  throw new Error(`Unknown sourceType "${sourceType}" — expected "jira" or "confluence".`);
}

/** Enrich a search-level decision with its full text (best effort). */
async function enrich(decision) {
  try {
    const full = await getDecisionContext({
      sourceType: decision.sourceType,
      sourceId: decision.sourceId,
    });
    return { ...decision, ...full, relevance: decision.relevance };
  } catch (err) {
    console.error(
      `Decisio: enrich failed for ${decision.sourceType} ${decision.sourceId}: ${err?.message || err}`,
    );
    return decision;
  }
}

/**
 * Check a proposed decision against the recorded past decisions on the
 * same topic. Returns per-decision verdicts with the heuristic reasons,
 * so the caller can quote them instead of trusting a bare score.
 */
export async function checkContradiction({ topic, statement, limit = 5 } = {}) {
  const proposalText = (statement || '').trim();
  const searchTopic = (topic || '').trim() || proposalText;
  if (!proposalText) {
    throw new Error('A statement describing the proposed decision is required.');
  }
  if (!searchTopic) {
    throw new Error('A topic is required to find the past decisions to check against.');
  }
  const cap = Math.min(Math.max(Number(limit) || 5, 1), 10);

  const { decisions } = await findPastDecisions({ topic: searchTopic, limit: cap });
  const enriched = await Promise.all(decisions.map(enrich));

  const analysed = enriched
    .map((decision) => ({
      decision,
      analysis: analyzeContradiction(proposalText, decision.decisionText),
    }))
    .filter((entry) => entry.analysis.verdict !== 'unrelated')
    .sort((a, b) => b.analysis.score - a.analysis.score);

  const contradictions = analysed.filter(
    (entry) => entry.analysis.verdict === 'potential-contradiction',
  );

  return {
    topic: searchTopic,
    statement: proposalText,
    checkedAgainst: enriched.length,
    verdict: contradictions.length
      ? 'potential-contradiction'
      : analysed.length
        ? 'related-no-conflict-found'
        : 'no-past-decision-found',
    contradictions,
    related: analysed.filter((entry) => entry.analysis.verdict !== 'potential-contradiction'),
  };
}

/** Record a decision as a Confluence page so it can be found later. */
export async function recordDecision({ title, summary, spaceKey } = {}) {
  const cleanTitle = (title || '').trim();
  const cleanSummary = (summary || '').trim();
  const cleanSpace = (spaceKey || '').trim();
  if (!cleanTitle || !cleanSummary || !cleanSpace) {
    throw new Error('title, summary and spaceKey are all required to record a decision.');
  }
  // API v2 creates pages by numeric space id, so resolve the key first.
  const spaceRes = await api.asUser().requestConfluence(
    route`/wiki/api/v2/spaces?keys=${cleanSpace}`,
  );
  await ensureOk(spaceRes, `Looking up Confluence space ${cleanSpace}`);
  const spaceData = await spaceRes.json();
  const spaceId = spaceData.results?.[0]?.id;
  if (!spaceId) {
    throw new Error(`Confluence space "${cleanSpace}" was not found.`);
  }
  const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId: String(spaceId),
      status: 'current',
      title: `[Decision] ${cleanTitle}`,
      body: {
        representation: 'storage',
        value: `<p><strong>Decision:</strong> ${escapeHtml(cleanSummary)}</p>`
          + '<p><em>Recorded by Decisio.</em></p>',
      },
    }),
  });
  await ensureOk(res, 'Recording the decision in Confluence');
  const page = await res.json();
  const webui = page._links?.webui;
  return {
    sourceType: 'confluence',
    sourceId: String(page.id),
    title: page.title,
    url: webui && (webui.startsWith('http') || page._links?.base)
      ? (webui.startsWith('http') ? webui : `${page._links.base}${webui}`)
      : null,
    space: cleanSpace,
  };
}

/**
 * Everything the issue panel needs for one Jira issue: the past
 * decisions related to it, each enriched with full text and scored
 * against the issue's own text for possible contradictions.
 */
export async function getRelatedForIssue(issueKey) {
  if (!ISSUE_KEY_PATTERN.test(issueKey || '')) {
    throw new Error(`"${issueKey}" is not a valid Jira issue key.`);
  }
  const res = await api.asUser().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=${'summary,description,status,updated'}`,
  );
  await ensureOk(res, `Fetching Jira issue ${issueKey}`);
  const issue = await res.json();
  const summary = issue.fields?.summary || issueKey;
  const descriptionText = adfToText(issue.fields?.description).trim();
  const issueText = [summary, descriptionText].filter(Boolean).join('. ');

  const { decisions } = await findPastDecisions({
    topic: issueText,
    limit: 5,
    excludeIssueKey: issueKey,
  });
  const enriched = await Promise.all(decisions.map(enrich));

  const withChecks = enriched.map((decision) => {
    const analysis = analyzeContradiction(issueText, decision.decisionText);
    return {
      ...decision,
      excerpt: excerpt(decision.decisionText, keywords(issueText)),
      contradiction: {
        verdict: analysis.verdict,
        score: analysis.score,
        reasons: analysis.reasons,
      },
    };
  });

  return {
    issueKey,
    issueSummary: summary,
    count: withChecks.length,
    contradictions: withChecks.filter(
      (d) => d.contradiction.verdict === 'potential-contradiction',
    ).length,
    decisions: withChecks,
  };
}
