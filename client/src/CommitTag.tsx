import { Tooltip } from './ui.tsx';

// The project commit the flow was last checked against. flowmap cannot see the
// project, so whether that is still the latest is for the reader to compare.
export function CommitTag({ commit }: { commit: string | undefined }) {
  return (
    <Tooltip text={commit ? 'Last checked at this commit' : 'Ask your agent to check this flow'}>
      <span className="quiet" tabIndex={0}>{commit ? <>Commit <code>{commit.slice(0, 7)}</code></> : 'No commit'}</span>
    </Tooltip>
  );
}
