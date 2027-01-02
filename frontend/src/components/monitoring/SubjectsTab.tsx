import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Database } from 'lucide-react';

import { EmptyState } from '../page/EmptyState';
import { Panel } from '../page/Panel';
import { Section } from '../page/Section';
import type { ChartColors } from './useChartColors';
import type { SubjectData } from '../../types/monitoring';

interface SubjectsTabProps {
  subjectData: SubjectData[];
  colors: ChartColors;
}

export function SubjectsTab({ subjectData, colors }: SubjectsTabProps) {
  const tick = { fill: colors.text, fontSize: 12 };
  return (
    <Section title="Subject activity" description="Message distribution across subjects seen by this browser">
      <Panel className={subjectData.length > 0 ? 'p-4' : undefined}>
        {subjectData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={subjectData}>
              <CartesianGrid strokeDasharray="3 3" stroke={colors.grid} vertical={false} />
              <XAxis dataKey="name" tick={tick} tickLine={false} axisLine={{ stroke: colors.grid }} />
              <YAxis tick={tick} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ backgroundColor: colors.tooltip.bg, borderColor: colors.tooltip.border, borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="messages" fill={colors.bar} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState icon={Database} title="No subject activity yet" description="Subjects appear here as messages arrive in the Messages view." />
        )}
      </Panel>
    </Section>
  );
}
