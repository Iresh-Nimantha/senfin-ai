import { ShieldCheck } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';

interface HelpDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenReadiness: () => void;
}

export function HelpDialog({ open, onOpenChange, onOpenReadiness }: HelpDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Help & support</DialogTitle>
          <DialogDescription>
            Guidance for using the Senfin AI CDS Onboarding Assistant safely.
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 space-y-3 text-xs leading-relaxed text-muted-foreground">
          <p>
            <strong className="text-foreground">General questions:</strong> Ask about Sri Lankan CDS accounts, KYC document checklists, broker companies, or investment advisers at any time.
          </p>
          <p>
            <strong className="text-foreground">Registration guide:</strong> Say &ldquo;I want to start a CDS account registration&rdquo; to preview the five-stage workflow. You can interrupt with questions and resume whenever ready.
          </p>
          <p>
            <strong className="text-foreground">Security notice:</strong> Do not share NIC numbers, bank account details, OTP codes, or identity photos until Phase 02 database security remediation is verified and live onboarding opens.
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              onOpenReadiness();
            }}
          >
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            Security status
          </Button>
          <Button size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
