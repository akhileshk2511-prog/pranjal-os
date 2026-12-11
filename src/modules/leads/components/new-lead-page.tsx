'use client';
import { useRouter } from 'next/navigation';
import { NewLeadForm, type NewLeadFormProps } from './new-lead-form';

/** Full-page variant of the new lead form; goes to the record after saving. */
export function NewLeadPage(props: Pick<NewLeadFormProps, 'options' | 'canAssign'>) {
  const router = useRouter();
  return <NewLeadForm {...props} onDone={(r) => router.push(`/app/leads/${r.leadId}`)} onCancel={() => router.push('/app/leads')} />;
}
