import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { api, errMsg } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { EmptyRow, ErrorBox, Field, PageHeader, StatusBadge } from '@/components/common';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

function RateDialog({ merchant, onClose }: { merchant: any; onClose: () => void }) {
  const qc = useQueryClient();
  const [rateType, setRateType] = useState(merchant.rate?.rateType ?? 'PERCENTAGE');
  const [rateValue, setRateValue] = useState(String(merchant.rate?.rateValue ?? ''));
  const [description, setDescription] = useState(merchant.rate?.description ?? '');
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: () => api.put(`/admin/merchant-rates/${merchant.id}`, { rateType, rateValue: Number(rateValue), description }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'merchant-rates'] }); onClose(); },
    onError: (e) => setError(errMsg(e)),
  });
  return <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
    <DialogHeader><DialogTitle>Set rate for {merchant.name}</DialogTitle></DialogHeader>
    <div className="grid gap-4"><div className="grid gap-4 sm:grid-cols-2">
      <Field label="Rate type"><Select value={rateType} onChange={(e) => setRateType(e.target.value)}><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed fee (₹)</option></Select></Field>
      <Field label={rateType === 'PERCENTAGE' ? 'Rate (%)' : 'Fee per transaction (₹)'}><Input type="number" min="0.01" step="0.01" value={rateValue} onChange={(e) => setRateValue(e.target.value)} /></Field>
    </div><Field label="Internal note (optional)"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>{error && <ErrorBox message={error} />}</div>
    <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={save.isPending || !Number(rateValue)} onClick={() => save.mutate()}>Save rate</Button></DialogFooter>
  </DialogContent></Dialog>;
}

export default function MerchantRates() {
  const [editing, setEditing] = useState<any>(null);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'merchant-rates'], queryFn: async () => (await api.get('/admin/merchant-rates', { params: { pageSize: 100 } })).data });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/admin/merchant-rates/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'merchant-rates'] }) });
  return <><PageHeader title="Merchant rates" description="Commercial rates are managed by administrators only." />
    <Card className="overflow-hidden">{error && <div className="p-4"><ErrorBox message="Could not load merchant rates." /></div>}<div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Merchant</TableHead><TableHead>Code</TableHead><TableHead>Status</TableHead><TableHead>Current rate</TableHead><TableHead>Note</TableHead><TableHead /></TableRow></TableHeader><TableBody>{(data?.items ?? []).map((m: any) => <TableRow key={m.id}><TableCell className="font-medium">{m.name}</TableCell><TableCell className="font-mono text-xs">{m.code}</TableCell><TableCell><StatusBadge status={m.status} /></TableCell><TableCell>{m.rate ? `${m.rate.rateValue}${m.rate.rateType === 'PERCENTAGE' ? '%' : ' ₹ fixed'}` : <span className="text-muted-foreground">Not set</span>}</TableCell><TableCell className="max-w-64 truncate">{m.rate?.description ?? '—'}</TableCell><TableCell><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setEditing(m)}><Pencil className="h-4 w-4" /> {m.rate ? 'Edit' : 'Set rate'}</Button>{m.rate && <Button size="icon" variant="outline" aria-label="Delete rate" disabled={del.isPending} onClick={() => { if (confirm(`Delete the rate for ${m.name}?`)) del.mutate(m.id); }}><Trash2 className="h-4 w-4" /></Button>}</div></TableCell></TableRow>)}{!data?.items?.length && <EmptyRow cols={6} loading={isLoading} text="No merchants yet" />}</TableBody></Table></div></Card>{editing && <RateDialog merchant={editing} onClose={() => setEditing(null)} />}</>;
}
