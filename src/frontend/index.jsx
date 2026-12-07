// Decisio issue panel (UI Kit — renders in the browser and invokes the
// app resolver over the Forge bridge).
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Heading,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Tag,
  TagGroup,
  Text,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';
import { formatDate } from '../lib/text.js';

function DecisionCard({ decision }) {
  const isContradiction =
    decision.contradiction?.verdict === 'potential-contradiction';
  const date = formatDate(decision.updated);
  return (
    <Stack space="space.050">
      <Text>
        <Strong>{decision.title}</Strong>
      </Text>
      <TagGroup>
        <Tag
          color={decision.sourceType === 'jira' ? 'blue' : 'teal'}
          text={decision.sourceType === 'jira' ? 'Jira issue' : 'Confluence page'}
        />
        {date ? <Tag text={date} /> : null}
        {decision.decidedBy ? <Tag text={`By ${decision.decidedBy}`} /> : null}
        {typeof decision.relevance === 'number' ? (
          <Tag text={`Match ${decision.relevance}%`} />
        ) : null}
      </TagGroup>
      {isContradiction ? (
        <Stack space="space.050">
          <Box>
            <Lozenge appearance="removed">Possible contradiction</Lozenge>
          </Box>
          {(decision.contradiction.reasons || []).slice(0, 2).map((reason, i) => (
            <Text key={i}>{reason}</Text>
          ))}
        </Stack>
      ) : null}
      {decision.excerpt ? <Text>{decision.excerpt}</Text> : null}
      {decision.url ? (
        <Text>
          <Link href={decision.url} openNewTab>
            {decision.sourceType === 'jira'
              ? `Open ${decision.sourceId} in Jira`
              : 'Open the decision record in Confluence'}
          </Link>
        </Text>
      ) : null}
    </Stack>
  );
}

const Panel = () => {
  const [issueKey, setIssueKey] = useState(undefined);
  const [result, setResult] = useState(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const context = await view.getContext().catch(() => null);
      const key = context?.extension?.issue?.key;
      if (cancelled) return;
      if (!key) {
        setIssueKey(null);
        return;
      }
      setIssueKey(key);
      try {
        const data = await invoke('getRelatedForIssue', { issueKey: key });
        if (cancelled) return;
        if (data?.error) {
          setResult({ state: 'error', message: data.error });
        } else {
          setResult({ state: 'loaded', data });
        }
      } catch (error) {
        if (!cancelled) {
          setResult({
            state: 'error',
            message: error?.message || 'Unknown error',
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  let body;
  if (issueKey === null) {
    body = (
      <SectionMessage title="Open this panel from a Jira issue" appearance="information">
        <Text>Decisio checks the decision record for the issue you are viewing.</Text>
      </SectionMessage>
    );
  } else if (issueKey === undefined || result === undefined) {
    body = (
      <Stack space="space.100">
        <Spinner size="medium" />
        <Text>
          {issueKey
            ? `Checking whether ${issueKey} was already decided…`
            : 'Loading…'}
        </Text>
      </Stack>
    );
  } else if (result.state === 'error') {
    body = (
      <Stack space="space.100">
        <SectionMessage title="Decisio could not check the record" appearance="error">
          <Text>{result.message}</Text>
        </SectionMessage>
        <Text>
          You can still ask the Decisio agent in Rovo: “Has this been decided before?”
        </Text>
      </Stack>
    );
  } else if (result.state === 'loaded' && result.data.count === 0) {
    body = (
      <SectionMessage title="No past decisions found" appearance="information">
        <Text>
          {`Nothing in resolved Jira issues or Confluence pages matches ${issueKey} yet. If this issue settles something new, ask the Decisio agent to record the decision so the next person finds it here.`}
        </Text>
      </SectionMessage>
    );
  } else if (result.state === 'loaded') {
    const { data } = result;
    body = (
      <Stack space="space.150">
        {data.contradictions > 0 ? (
          <SectionMessage title="Review before deciding" appearance="warning">
            <Text>
              {`${data.contradictions} past decision${data.contradictions === 1 ? '' : 's'} may conflict with this issue. The current record is quoted below — the newest decision wins, but make the change explicit.`}
            </Text>
          </SectionMessage>
        ) : null}
        <Text>
          {`${data.count} past decision${data.count === 1 ? '' : 's'} related to this issue, most relevant first:`}
        </Text>
        {data.decisions.map((decision, i) => (
          <DecisionCard key={decision.sourceId || i} decision={decision} />
        ))}
      </Stack>
    );
  }

  return (
    <Stack space="space.150">
      <Heading size="medium">Decisio — Decision Memory</Heading>
      {body}
      <Text>
        Decisio searches resolved Jira issues and Confluence decision records.
        For a deeper check, ask the Decisio agent in Rovo.
      </Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
