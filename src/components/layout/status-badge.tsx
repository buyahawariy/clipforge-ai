import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";

export function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (["ready", "completed", "exported", "uploaded", "transcribed"].includes(s)) {
    return <Badge variant="success">{status}</Badge>;
  }
  if (["processing", "queued", "transcribing", "analyzing", "exporting", "uploading"].includes(s)) {
    return (
      <Badge variant="default">
        <Loader2 className="h-3 w-3 animate-spin" />
        {status}
      </Badge>
    );
  }
  if (["failed", "cancelled"].includes(s)) {
    return <Badge variant="destructive">{status}</Badge>;
  }
  return <Badge variant="secondary">{status}</Badge>;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/40 px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        {icon}
      </div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
