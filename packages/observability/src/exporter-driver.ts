// @fp/observability exporter driver — Workers-safe telemetry sink (DP-LL-PROFILE, LLP-05).
//
// Deviation recorded: another app of the platform exports no OTLP. The default driver remains the OTLP/
// file/console exporter set built by buildExporterSet, so apps/api and apps/worker are
// unchanged; only an explicitly passed driver opts out.
// Reversal condition: a Workers-compatible OTLP exporter exists, or the app moves off Workers.

export interface TelemetryExporterDriver {
  name: "otlp-node" | "console-workers";
  exportSpans(spans: unknown[]): Promise<void>;
  exportLogs(lines: string[]): Promise<void>;
}

export function consoleWorkersExporter(): TelemetryExporterDriver {
  return {
    name: "console-workers",
    async exportSpans(spans: unknown[]): Promise<void> {
      console.log(JSON.stringify({ kind: "spans", count: spans.length, spans }));
    },
    async exportLogs(lines: string[]): Promise<void> {
      for (const line of lines) {
        console.log(line);
      }
    },
  };
}
