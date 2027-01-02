import { useEffect, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';

import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '../ui/dialog';
import { serverFieldError } from '../../services/api-error';
import { createStreamSchema, defaultStreamForm, type CreateStreamFormData } from './stream-form';
import {
  RETENTION_OPTIONS, STREAM_FORM_FIELDS, editRetentionOptions, lockedStreamFields, streamFormFromInfo,
  type StreamFormField,
} from './stream-edit';
import { ControlledSelect, FormField } from './form-field';
import type { StreamInfo } from './types';

export type { CreateStreamFormData };

type Tab = 'basic' | 'limits' | 'replication';

const TAB_OF: Record<StreamFormField, Tab> = {
  name: 'basic', subjects: 'basic', description: 'basic', retention: 'basic', storage: 'basic',
  maxMsgs: 'limits', maxBytes: 'limits', maxAge: 'limits', replicas: 'limits',
  mirror: 'replication', sources: 'replication',
};

const TAB_LABEL: Record<Tab, string> = {
  basic: 'Basic', limits: 'Limits & Storage', replication: 'Mirror & Sources',
};

const NO_LOCKS = new Set<StreamFormField>();

/** The tabs holding a field in error, in tab order, for the summary by Save. */
function tabsInError(errors: FieldErrors<CreateStreamFormData>): string[] {
  const tabs = new Set(STREAM_FORM_FIELDS.filter((f) => errors[f]).map((f) => TAB_OF[f]));
  return (Object.keys(TAB_LABEL) as Tab[]).filter((t) => tabs.has(t)).map((t) => TAB_LABEL[t]);
}

interface StreamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when saved; rejects with the server's error otherwise. */
  onSubmit: (data: CreateStreamFormData) => Promise<void>;
  /** The stream to edit; without one the dialog creates a stream. */
  stream?: StreamInfo | null;
}

export function StreamDialog({ open, onOpenChange, onSubmit, stream }: StreamDialogProps) {
  const form = useForm<CreateStreamFormData>({
    resolver: zodResolver(createStreamSchema),
    defaultValues: defaultStreamForm,
  });
  const [tab, setTab] = useState<Tab>('basic');
  const errors = form.formState.errors;
  const locked = stream ? lockedStreamFields(stream) : NO_LOCKS;
  const lockHint = (field: StreamFormField, why: string) => (stream && locked.has(field) ? why : undefined);

  // Each opening starts from the stream as it is now, or from a blank form.
  useEffect(() => {
    if (!open) return;
    form.reset(stream ? streamFormFromInfo(stream) : defaultStreamForm);
    setTab('basic');
  }, [open, stream, form]);

  const handleSubmit = async (data: CreateStreamFormData) => {
    try {
      await onSubmit(data);
    } catch (err) {
      const refused = serverFieldError(err, STREAM_FORM_FIELDS);
      if (refused) {
        form.setError(refused.field, { type: 'server', message: refused.message });
        setTab(TAB_OF[refused.field]);
        return;
      }
      toast.error(`Failed to ${stream ? 'update' : 'create'} stream: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  // A rule broken on a tab that is not showing would otherwise go unseen.
  const handleInvalid = (invalid: FieldErrors<CreateStreamFormData>) => {
    const first = STREAM_FORM_FIELDS.find((f) => invalid[f]);
    if (first) setTab(TAB_OF[first]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{stream ? `Edit stream ${stream.name}` : 'Create New Stream'}</DialogTitle>
          <DialogDescription>
            {stream
              ? 'Change the settings JetStream allows on an existing stream. Locked fields are fixed at creation.'
              : 'Configure a new JetStream stream to store and replay messages.'}
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={form.handleSubmit(handleSubmit, handleInvalid)} className="space-y-6">
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="space-y-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="basic">Basic</TabsTrigger>
              <TabsTrigger value="limits">Limits & Storage</TabsTrigger>
              <TabsTrigger value="replication">Mirror & Sources</TabsTrigger>
            </TabsList>

            <TabsContent value="basic" className="space-y-4">
              <div className="grid gap-4">
                <FormField label="Stream Name" error={errors.name?.message}>
                  {(id) => <Input id={id} placeholder="e.g., ORDERS" readOnly={locked.has('name')} {...form.register('name')} />}
                </FormField>
                <FormField
                  label="Subjects (comma-separated)"
                  hint={lockHint('subjects', 'A mirror takes its messages from the stream it copies.')
                    ?? 'Leave empty for a mirror, or for a stream fed only by sources.'}
                  error={errors.subjects?.message}
                >
                  {(id) => <Input id={id} placeholder="e.g., orders.*, order.created" readOnly={locked.has('subjects')} {...form.register('subjects')} />}
                </FormField>
                <FormField label="Description (optional)" error={errors.description?.message}>
                  {(id) => <Textarea id={id} placeholder="Stream description..." {...form.register('description')} />}
                </FormField>
                <div className="grid grid-cols-2 gap-4">
                  <ControlledSelect
                    control={form.control}
                    name="retention"
                    label="Retention Policy"
                    options={stream ? editRetentionOptions(stream.retention) : RETENTION_OPTIONS}
                    disabled={locked.has('retention')}
                    hint={lockHint('retention', 'A work queue cannot change its retention.')}
                    error={errors.retention?.message}
                  />
                  <ControlledSelect
                    control={form.control}
                    name="storage"
                    label="Storage Type"
                    options={[['file', 'File'], ['memory', 'Memory']]}
                    disabled={locked.has('storage')}
                    hint={lockHint('storage', 'Fixed when the stream is created.')}
                    error={errors.storage?.message}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="limits" className="space-y-4">
              <div className="grid gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormField label="Max Messages (-1 = unlimited)" error={errors.maxMsgs?.message}>
                    {(id) => <Input id={id} type="number" min="-1" {...form.register('maxMsgs', { valueAsNumber: true })} />}
                  </FormField>
                  <FormField label="Max Bytes (-1 = unlimited)" error={errors.maxBytes?.message}>
                    {(id) => <Input id={id} type="number" min="-1" {...form.register('maxBytes', { valueAsNumber: true })} />}
                  </FormField>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <FormField label="Max Age (seconds, 0 = forever)" error={errors.maxAge?.message}>
                    {(id) => <Input id={id} type="number" min="0" {...form.register('maxAge', { valueAsNumber: true })} />}
                  </FormField>
                  <FormField label="Replicas" error={errors.replicas?.message}>
                    {(id) => <Input id={id} type="number" min="1" max="5" {...form.register('replicas', { valueAsNumber: true })} />}
                  </FormField>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="replication" className="space-y-4">
              <div className="grid gap-4">
                <FormField
                  label="Mirror (optional)"
                  hint={lockHint('mirror', 'Set when the stream is created; JetStream will not change it.')
                    ?? 'Name of a stream to copy exactly. A mirror has no subjects and no sources.'}
                  error={errors.mirror?.message}
                >
                  {(id) => <Input id={id} placeholder="e.g., ORDERS" readOnly={locked.has('mirror')} {...form.register('mirror')} />}
                </FormField>
                <FormField
                  label="Sources (optional)"
                  hint="Comma-separated stream names whose messages this stream aggregates."
                  error={errors.sources?.message}
                >
                  {(id) => <Input id={id} placeholder="e.g., ORDERS, EVENTS" readOnly={locked.has('sources')} {...form.register('sources')} />}
                </FormField>
              </div>
            </TabsContent>
          </Tabs>

          {tabsInError(errors).length > 0 && (
            <p role="alert" className="text-sm text-destructive">
              Not saved: fix the fields marked on {tabsInError(errors).join(', ')}.
            </p>
          )}
          <div className="flex justify-end space-x-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {stream ? 'Save changes' : 'Create Stream'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
