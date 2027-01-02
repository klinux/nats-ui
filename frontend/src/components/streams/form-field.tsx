import { useId } from 'react';
import { Controller, type Control } from 'react-hook-form';

import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import type { CreateStreamFormData } from './stream-form';

/** A labelled field; the label is bound to the control through a generated id. */
export function FormField({ label, error, hint, children }: {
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
export function ControlledSelect({ control, name, label, options, disabled, error, hint }: {
  control: Control<CreateStreamFormData>;
  name: 'retention' | 'storage';
  label: string;
  options: [value: string, text: string][];
  disabled?: boolean;
  error?: string;
  hint?: string;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Select value={field.value} onValueChange={field.onChange} disabled={disabled}>
            <SelectTrigger aria-label={label} onBlur={field.onBlur}><SelectValue /></SelectTrigger>
            <SelectContent>
              {options.map(([value, text]) => <SelectItem key={value} value={value}>{text}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
