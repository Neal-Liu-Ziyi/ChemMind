import { Route } from "lucide-react";
import type { AgentRunDetail } from "./types";

const label = (value: string) => value
  .replaceAll("-", " ")
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export function ProviderAttemptPanel({ detail }: { detail: AgentRunDetail }) {
  if (!detail.providerAttemptEvents.length) return null;
  return (
    <section className="workspace-section">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><Route size={15} /> Provider attempts</div>
          <h2>Primary + Governed Fallback</h2>
        </div>
        <span className="count-label">{detail.providerAttemptEvents.length}</span>
      </div>
      <div className="compact-ledger">
        {detail.providerAttemptEvents.map((event) => (
          <div key={event.id}>
            <span>Attempt {event.attemptNumber} · {event.fallback ? "fallback" : "primary"}</span>
            <strong>{event.profileId} · {label(event.eventType)}</strong>
            <small>
              {event.errorCode || event.triggerErrorCode || event.responseHash?.slice(0, 18) || "pre-provider gate"}
              {event.inputTokens != null || event.outputTokens != null
                ? ` · ${event.inputTokens ?? "--"}/${event.outputTokens ?? "--"} tokens`
                : ""}
            </small>
          </div>
        ))}
      </div>
    </section>
  );
}
