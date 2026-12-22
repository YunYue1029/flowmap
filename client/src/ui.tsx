import type { ReactNode } from 'react';

export function Failure({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="failure" role="alert">
      <span>{message}</span>
      <button type="button" onClick={retry}>Try again</button>
    </div>
  );
}

// Shows on hover and on keyboard focus of whatever it wraps.
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return <span className="tip">{children}<span className="tip-text" role="tooltip">{text}</span></span>;
}
