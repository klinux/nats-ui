import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';

import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../ui/dialog';
import { getConsumer } from '../../services/api-client';
import { updateConsumer } from '../../services/api-edit';
import { serverFieldError } from '../../services/api-error';
import { FormField } from '../streams/form-field';
import {
  CONSUMER_EDIT_FIELDS, buildConsumerUpdate, consumerEditSchema, consumerFormFromInfo, type ConsumerEditForm,
} from './consumer-edit';

export interface ConsumerRef {
  stream: string;
  name: string;
}

interface Loaded {
  values: ConsumerEditForm;
  lockedFilters: string[] | null;
  ackPolicy: string;
  deliverPolicy: string;
}

interface EditConsumerDialogProps {
  open: boolean;
  target: ConsumerRef | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

const message = (err: unknown) => (err instanceof Error ? err.message : 'Unknown error');

export function EditConsumerDialog({ open, target, onOpenChange, onSaved }: EditConsumerDialogProps) {
  const form = useForm<ConsumerEditForm>({ resolver: zodResolver(consumerEditSchema) });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const errors = form.formState.errors;

  // Prefill from the consumer as the server has it now: the table's row
  // carries only part of the config.
  useEffect(() => {
    if (!open || !target) return;
    let cancelled = false;
    setLoaded(null);
    setLoadError(null);
    getConsumer(target.stream, target.name)
      .then((info) => {
        if (cancelled) return;
        const { values, lockedFilters } = consumerFormFromInfo(info);
        const config = info.config ?? {};
        form.reset(values);
        setLoaded({
          values, lockedFilters,
          ackPolicy: String(config.ack_policy ?? 'explicit'),
          deliverPolicy: String(config.deliver_policy ?? 'all'),
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(`Could not load the consumer: ${message(err)}`);
      });
    return () => { cancelled = true; };
  }, [open, target, form]);

  const handleSubmit = async (data: ConsumerEditForm) => {
    if (!target || !loaded) return;
    const update = buildConsumerUpdate(data, loaded.values);
    if (Object.keys(update).length === 0) { onOpenChange(false); return; }
    try {
      await updateConsumer(target.stream, target.name, update);
      toast.success(`Consumer ${target.name} updated`);
      onOpenChange(false);
      onSaved();
    } catch (err) {
      const refused = serverFieldError(err, CONSUMER_EDIT_FIELDS);
      if (refused) form.setError(refused.field, { type: 'server', message: refused.message });
      else toast.error(`Failed to update consumer: ${message(err)}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit consumer {target?.name}</DialogTitle>
          <DialogDescription>
            Change the settings JetStream allows on an existing consumer of {target?.stream}.
          </DialogDescription>
        </DialogHeader>
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}
        {!loaded && !loadError && <p className="text-sm text-muted-foreground">Loading…</p>}
        {loaded && (
          <form noValidate onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField label="Description" error={errors.description?.message}>
              {(id) => <Textarea id={id} {...form.register('description')} />}
            </FormField>
            <FormField
              label="Filter Subject"
              hint={loaded.lockedFilters ? 'This consumer has several filters; edit them with the NATS CLI.' : 'Leave empty to receive every subject of the stream.'}
              error={errors.filterSubject?.message}
            >
              {(id) => loaded.lockedFilters
                ? <Input id={id} readOnly value={loaded.lockedFilters.join(', ')} />
                : <Input id={id} {...form.register('filterSubject')} />}
            </FormField>
            <div className="grid grid-cols-3 gap-4">
              <FormField label="Max Deliver (-1 = unlimited)" error={errors.maxDeliver?.message}>
                {(id) => <Input id={id} type="number" min="-1" {...form.register('maxDeliver', { valueAsNumber: true })} />}
              </FormField>
              <FormField label="Max Ack Pending (-1 = unlimited)" error={errors.maxAckPending?.message}>
                {(id) => <Input id={id} type="number" min="-1" {...form.register('maxAckPending', { valueAsNumber: true })} />}
              </FormField>
              <FormField label="Ack Wait (seconds)" error={errors.ackWait?.message}>
                {(id) => <Input id={id} type="number" min="1" {...form.register('ackWait', { valueAsNumber: true })} />}
              </FormField>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border px-3 py-2 text-sm">
              <dt className="text-muted-foreground">Ack policy</dt><dd>{loaded.ackPolicy}</dd>
              <dt className="text-muted-foreground">Deliver policy</dt><dd>{loaded.deliverPolicy}</dd>
              <dd className="col-span-2 text-xs text-muted-foreground">Fixed at creation; JetStream refuses to change them.</dd>
            </dl>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>Save changes</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
