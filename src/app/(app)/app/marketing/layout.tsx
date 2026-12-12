import { MarketingTabs } from '@/modules/attribution/components/marketing-tabs';

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <div className="pt-3"><MarketingTabs /></div>
      {children}
    </div>
  );
}
