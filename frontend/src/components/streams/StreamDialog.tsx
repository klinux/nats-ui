import { useId } from 'react';
import { Controller, useForm, type Control } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '../ui/dialog';
import { createStreamSchema, defaultStreamForm, type CreateStreamFormData } from './stream-form';

export type { CreateStreamFormData };

interface CreateStreamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: CreateStreamFormData) => Promise<void>;
}

export function CreateStreamDialog({ open, onOpenChange, onSubmit }: CreateStreamDialogProps) {
  const form = useForm<CreateStreamFormData>({
    resolver: zodResolver(createStreamSchema),
    defaultValues: defaultStreamForm,
  });
  const errors = form.formState.errors;

  const handleSubmit = async (data: CreateStreamFormData) => {
    await onSubmit(data);
    form.reset(defaultStreamForm);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create New Stream</DialogTitle>
          <DialogDescription>
            Configure a new JetStream stream to store and replay messages.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
          <Tabs defaultValue="basic" className="space-y-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="basic">Basic</TabsTrigger>
              <TabsTrigger value="limits">Limits & Storage</TabsTrigger>
              <TabsTrigger value="replication">Mirror & Sources</TabsTrigger>
            </TabsList>

            <TabsContent value="basic" className="space-y-4">
              <div className="grid gap-4">
                <FormField label="Stream Name" error={errors.name?.message}>
                  {(id) => <Input id={id} placeholder="e.g., ORDERS" {...form.register('name')} />}
                </FormField>
                <FormField
                  label="Subjects (comma-separated)"
                  hint="Leave empty for a mirror, or for a stream fed only by sources."
                  error={errors.subjects?.message}
                >
                  {(id) => <Input id={id} placeholder="e.g., orders.*, order.created" {...form.register('subjects')} />}
                </FormField>
                <FormField label="Description (optional)">
                  {(id) => <Textarea id={id} placeholder="Stream description..." {...form.register('description')} />}
                </FormField>
                <div className="grid grid-cols-2 gap-4">
                  <ControlledSelect
                    control={form.control}
                    name="retention"
                    label="Retention Policy"
                    options={[['limits', 'Limits'], ['interest', 'Interest'], ['workqueue', 'Work Queue']]}
                  />
                  <ControlledSelect
                    control={form.control}
                    name="storage"
                    label="Storage Type"
                    options={[['file', 'File'], ['memory', 'Memory']]}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="limits" className="space-y-4">
              <div className="grid gap-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormField label="Max Messages" error={errors.maxMsgs?.message}>
                    {(id) => <Input id={id} type="number" min="0" {...form.register('maxMsgs', { valueAsNumber: true })} />}
                  </FormField>
                  <FormField label="Max Bytes" error={errors.maxBytes?.message}>
                    {(id) => <Input id={id} type="number" min="0" {...form.register('maxBytes', { valueAsNumber: true })} />}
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
                  hint="Name of a stream to copy exactly. A mirror has no subjects and no sources."
                  error={errors.mirror?.message}
                >
                  {(id) => <Input id={id} placeholder="e.g., ORDERS" {...form.register('mirror')} />}
                </FormField>
                <FormField
                  label="Sources (optional)"
                  hint="Comma-separated stream names whose messages this stream aggregates."
                  error={errors.sources?.message}
                >
                  {(id) => <Input id={id} placeholder="e.g., ORDERS, EVENTS" {...form.register('sources')} />}
                </FormField>
              </div>
            </TabsContent>
          </Tabs>

          <div className="flex justify-end space-x-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              Create Stream
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A labelled field; the label is bound to the control through a generated id. */
function FormField({ label, error, hint, children }: {
  label: string; error?: string; hint?: string; children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/**
 * A Radix Select bound to the form through Controller. Spreading register()
 * onto <Select> does nothing: Radix reports changes via onValueChange, never
 * the native onChange register() listens for.
 */
function ControlledSelect({ control, name, label, options }: {
  control: Control<CreateStreamFormData>;
  name: 'retention' | 'storage';
  label: string;
  options: [value: string, text: string][];
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange}>
            <SelectTrigger aria-label={label} onBlur={field.onBlur}><SelectValue /></SelectTrigger>
            <SelectContent>
              {options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      />
    </div>
  );
}
