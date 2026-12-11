'use client';
import { Toaster as Sonner, type ToasterProps } from 'sonner';
import { useTheme } from 'next-themes';

export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === 'dark' ? 'dark' : 'light'}
      position="bottom-right"
      visibleToasts={3}
      duration={4000}
      closeButton
      hotkey={['altKey', 'KeyT']}
      toastOptions={{
        classNames: {
          toast: 'rounded-md border border-border bg-surface text-fg shadow-md font-sans',
          description: 'text-fg-muted',
          actionButton: 'bg-primary text-primary-fg',
        },
      }}
      {...props}
    />
  );
}
