'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { updateCompliance } from '../actions';
import { POLICE_LABEL, REGISTRATION_LABEL, type PoliceVerification, type RegistrationStatus } from '../types';
import { inputCls } from './pickers';

export function ComplianceForm(props: {
  id: string;
  registrationStatus: RegistrationStatus;
  registrationNumber: string | null;
  policeVerification: PoliceVerification;
  policeVerificationRef: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [reg, setReg] = useState(props.registrationStatus);
  const [regNo, setRegNo] = useState(props.registrationNumber ?? '');
  const [police, setPolice] = useState(props.policeVerification);
  const [policeRef, setPoliceRef] = useState(props.policeVerificationRef ?? '');
  const dirty = reg !== props.registrationStatus || regNo !== (props.registrationNumber ?? '') || police !== props.policeVerification || policeRef !== (props.policeVerificationRef ?? '');

  function save() {
    start(async () => {
      const r = await updateCompliance({ id: props.id, registrationStatus: reg, registrationNumber: regNo || null, policeVerification: police, policeVerificationRef: policeRef || null });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success('Saved');
        router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="compliance">
      <label className="flex flex-col gap-1 text-ui">
        <span className="font-medium">Registration (Maharashtra e-registration)</span>
        <select className={inputCls} value={reg} disabled={!props.canEdit} onChange={(e) => setReg(e.target.value as RegistrationStatus)} data-testid="registration-status">
          {Object.entries(REGISTRATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-ui">
        <span className="font-medium">Document number</span>
        <input className={inputCls} value={regNo} disabled={!props.canEdit} onChange={(e) => setRegNo(e.target.value)} placeholder="Needed once registered" data-testid="registration-number" />
      </label>
      <label className="flex flex-col gap-1 text-ui">
        <span className="font-medium">Police verification</span>
        <select className={inputCls} value={police} disabled={!props.canEdit} onChange={(e) => setPolice(e.target.value as PoliceVerification)} data-testid="police-status">
          {Object.entries(POLICE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-ui">
        <span className="font-medium">Police reference</span>
        <input className={inputCls} value={policeRef} disabled={!props.canEdit} onChange={(e) => setPoliceRef(e.target.value)} placeholder="Needed once submitted" data-testid="police-ref" />
      </label>
      {props.canEdit && dirty && (
        <div className="sm:col-span-2">
          <Button size="sm" disabled={pending} onClick={save} data-testid="save-compliance">Save</Button>
        </div>
      )}
    </div>
  );
}
