// Decisio — the team's decision memory (Codegeist 2026).
//
// One resolver backs every surface:
//   - the Rovo agent actions (searchDecisions, getDecision,
//     checkContradiction, recordDecision),
//   - the rovo:mcp tools of the same names,
//   - and, via the getRelatedForIssue function below, the Jira issue
//     panel frontend (src/frontend), which invokes it over the bridge.
//
// Action handlers return structured results. Errors are returned as
// { error: "..." } instead of throwing, so agents and MCP clients can
// relay a readable message instead of a stack trace.

import ResolverModule from '@forge/resolver';

// The Forge bundler's interop binds the package namespace here, so take
// the class from its default export explicitly.
const Resolver = ResolverModule?.default ?? ResolverModule;
import {
  findPastDecisions,
  getDecisionContext,
  checkContradiction,
  recordDecision,
  getRelatedForIssue,
} from './lib/decisions.js';

// Resolver callbacks receive a request object; the caller's inputs
// (frontend invoke data or Rovo action inputs) live under `.payload`.
function action(fn) {
  return async ({ payload } = {}) => {
    try {
      return await fn(payload || {});
    } catch (error) {
      return { error: error?.message || 'Unexpected error in Decisio.' };
    }
  };
}

const resolver = new Resolver();
resolver.define('searchDecisions', action(findPastDecisions));
resolver.define('getDecision', action(getDecisionContext));
resolver.define('checkContradiction', action(checkContradiction));
resolver.define('recordDecision', action(recordDecision));
resolver.define(
  'getRelatedForIssue',
  action(({ issueKey }) => getRelatedForIssue(issueKey)),
);

export const handler = resolver.getDefinitions();
