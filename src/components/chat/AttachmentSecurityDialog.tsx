import { ShieldAlert } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';

interface AttachmentSecurityDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenReadiness: () => void;
}

/**
 * Informs users why sensitive KYC document uploads are intentionally disabled
 * during Phase 01 pending shared database security remediation.
 */
export function AttachmentSecurityDialog({
  open,
  onOpenChange,
  onOpenReadiness,
}: AttachmentSecurityDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-warning-surface text-warning">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <DialogTitle>Document uploads are paused</DialogTitle>
          <DialogDescription>
            Sensitive KYC uploads (NIC, passport, proof of address, and bank confirmations) are temporarily disabled until final security checks are complete.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
          <p>
            Before accepting real applicant files, the following protections must be active:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-foreground">
            <li>Row-level access policies across all application tables</li>
            <li>Least-privilege permissions for client roles</li>
            <li>Final security review of private document storage rules</li>
          </ul>
          <p className="pt-1">
            In the meantime, you can ask what documents are required for an individual CDS account.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onOpenChange(false);
              onOpenReadiness();
            }}
          >
            View readiness
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            Got it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
