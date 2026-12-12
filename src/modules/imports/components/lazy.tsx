'use client';
// Lazy Import button. The dialog (parsers, specs, zod rules) is about 40 KB of JS that most visits to a list never
// use, so the list page ships only this button. The code starts loading on hover or focus and the dialog opens on
// the first click; after that the real component takes over, trigger included.
import * as React from 'react';
import { UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ImportDialogProps } from './import-dialog';

type Real = React.ComponentType<ImportDialogProps>;
let loaded: Real | null = null;
let loading: Promise<Real> | null = null;
function load(): Promise<Real> {
  loading ??= import('./import-dialog').then((m) => (loaded = m.ImportDialog));
  return loading;
}

export function ImportDialog(props: ImportDialogProps) {
  const [Comp, setComp] = React.useState<Real | null>(() => loaded);
  const [openNow, setOpenNow] = React.useState(false);
  if (Comp) return <Comp {...props} defaultOpen={openNow || props.defaultOpen} />;
  const prefetch = () => void load();
  const open = () => {
    void load().then((c) => {
      setOpenNow(true);
      setComp(() => c);
    });
  };
  const handlers = { onPointerEnter: prefetch, onFocus: prefetch, onClick: open };
  if (props.trigger && React.isValidElement<Record<string, unknown>>(props.trigger)) {
    return React.cloneElement(props.trigger, handlers);
  }
  return (
    <Button variant="secondary" size="sm" {...handlers}>
      <UploadIcon className="size-4" aria-hidden /> Import
    </Button>
  );
}
