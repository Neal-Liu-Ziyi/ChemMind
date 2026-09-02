import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Download, FileArchive } from "lucide-react";
import { api, ApiError } from "./api";
import type { AgentRunDetail } from "./types";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileUrl(exportId: string, filename: string) {
  return `/api/episode-exports/${encodeURIComponent(exportId)}/files/${encodeURIComponent(filename)}`;
}

export function EpisodeExportPanel({ detail }: { detail: AgentRunDetail }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("Export this immutable Episode for offline review and replay.");
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const exportMutation = useMutation({
    mutationFn: (episodeId: string) => api.createEpisodeExport(episodeId, {
      reason,
      idempotencyKey: crypto.randomUUID()
    }),
    onSuccess: async ({ created }) => {
      setNotice(created ? "Episode files materialized and verified." : "Existing verified Episode export reused.");
      setConfirmed(false);
      await queryClient.invalidateQueries({ queryKey: ["agent-run", detail.run.id] });
    },
    onError: (error) => setNotice(
      error instanceof ApiError || error instanceof Error
        ? error.message
        : "Episode export failed."
    )
  });

  return (
    <section className="workspace-section episode-export-panel">
      <div className="section-heading compact-heading">
        <div>
          <div className="section-kicker"><FileArchive size={15} /> Episode export</div>
          <h2>Replay Files</h2>
        </div>
        <span className="count-label">{detail.episodeExports.length}</span>
      </div>
      <div className="management-form-grid episode-export-form">
        <label className="field-group">
          <span>Export reason</span>
          <textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <label className="researcher-confirmation">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span className="check-box">{confirmed && <Check size={14} />}</span>
          <span>I confirm this exact immutable Episode export.</span>
        </label>
      </div>
      {notice && <div className="connection-notice"><CheckCircle2 size={16} />{notice}</div>}
      <div className="compact-ledger episode-export-list">
        {detail.episodePackages.slice().reverse().map((episode) => {
          const exportRecord = detail.episodeExports.find((item) => item.episodeId === episode.id);
          return (
            <div className="episode-export-row" key={episode.id}>
              <span>{episode.packageVersion}</span>
              <strong>{exportRecord ? `${exportRecord.fileCount} files · ${formatBytes(exportRecord.totalBytes)}` : "Not exported"}</strong>
              {!exportRecord && (
                <div className="approval-actions">
                  <button
                    className="button button-secondary"
                    disabled={!confirmed || !reason.trim() || exportMutation.isPending}
                    onClick={() => exportMutation.mutate(episode.id)}
                  >
                    <FileArchive size={14} /> Export files
                  </button>
                </div>
              )}
              {exportRecord && (
                <details className="episode-export-files">
                  <summary><Download size={14} /> Download replay files</summary>
                  <div className="episode-export-actions">
                    <a
                      className="button button-secondary"
                      href={fileUrl(exportRecord.id, "episode-export-manifest.json")}
                      download
                    >
                      <Download size={14} /> Manifest
                    </a>
                    {exportRecord.fileManifest.map((file) => (
                      <a
                        className="button button-secondary"
                        href={fileUrl(exportRecord.id, file.filename)}
                        download
                        key={file.filename}
                        title={`${file.sha256} · ${formatBytes(file.bytes)}`}
                      >
                        <Download size={14} /> {file.filename}
                      </a>
                    ))}
                  </div>
                </details>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
