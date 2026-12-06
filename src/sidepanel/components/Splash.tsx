/** What the app is actually doing at startup. Only stages the app really reaches are shown. */
export type Stage = 'starting' | 'auth' | 'restoring' | 'local' | 'syncing' | 'sessions' | 'ready' | 'error';

export const STAGE_LABEL: Record<Stage, string> = {
  starting: '',
  auth: 'Checking your account…',
  restoring: 'Restoring your session…',
  local: 'Loading your branches…',
  syncing: 'Syncing your branches…',
  sessions: 'Connecting to ChatGPT…',
  ready: '',
  error: '',
};

interface Props {
  stage: Stage;
  /** Why startup failed (stage "error"). */
  message?: string;
  onRetry?: () => void;
  /** Fading out because the app is ready underneath. */
  leaving?: boolean;
}

/**
 * Full-panel startup screen. The same markup is in sidepanel.html so the first paint is already this
 * screen; React then takes over without a visual jump.
 */
export function Splash({ stage, message, onRetry, leaving }: Props) {
  return (
    <div className="splash" data-stage={stage} data-leaving={leaving || undefined} role="status" aria-live="polite" aria-busy={stage !== 'error'}>
      <div className="splash__mark">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 21V14M6.5 3V8.5A5.5 5.5 0 0 0 17.5 8.5V3" />
        </svg>
      </div>
      <span className="splash__name">BranchOff</span>
      {stage === 'error' ? (
        <div className="splash__error">
          <strong>BranchOff couldn’t start</strong>
          <p>{message ?? 'Something went wrong while loading your data. Your saved branches have not been changed.'}</p>
          {onRetry && <button className="splash__retry" onClick={onRetry}>Try again</button>}
        </div>
      ) : (
        <>
          <span className="splash__ring" aria-hidden="true" />
          {/* key: each stage's text cross-fades in instead of swapping abruptly */}
          <p className="splash__status" key={stage} data-swap={stage !== 'local' && stage !== 'starting' ? '' : undefined}>
            {STAGE_LABEL[stage]}
          </p>
        </>
      )}
    </div>
  );
}
