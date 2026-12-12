import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

export function SwitchVendorModal({
  open,
  existingVendorName,
  newVendorName,
  onCancel,
  onConfirmReplace,
}: {
  open: boolean;
  existingVendorName: string;
  newVendorName: string;
  onCancel: () => void;
  onConfirmReplace: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Replace Cart Items?"
      description="TentKart supports booking one tent house vendor per checkout so delivery logistics and setup schedules remain unified."
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <p>
            Your cart currently has items from <strong>{existingVendorName}</strong>. Replacing your
            cart will clear those items and add equipment from <strong>{newVendorName}</strong>.
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Keep Existing Cart
          </Button>
          <Button onClick={onConfirmReplace}>Replace &amp; Add Item</Button>
        </div>
      </div>
    </Modal>
  );
}
