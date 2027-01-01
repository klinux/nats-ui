import { useState } from 'react';
import {
  RefreshCw,
  Plus,
  MailX,
  Inbox,
  Radio,
  Search,
} from 'lucide-react';

import { Panel } from '../page/Panel';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { TopicSkeleton } from '../ui/skeletons';
import { cn } from '@/lib/utils';
import type { SubjectActivity } from '../../services/subject-tracker';

interface TopicListProps {
  topics: string[];
  activities: Map<string, SubjectActivity>;
  selectedTopic: string | null;
  isLoading: boolean;
  isSubscribedFn: (topic: string) => boolean;
  onSelect: (topic: string) => void;
  onRefresh: () => void;
  onAddTopic: () => void;
  hideInbox: boolean;
  onToggleInbox: () => void;
}

export function TopicList({
  topics,
  activities,
  selectedTopic,
  isLoading,
  isSubscribedFn,
  onSelect,
  onRefresh,
  onAddTopic,
  hideInbox,
  onToggleInbox,
}: TopicListProps) {
  const [search, setSearch] = useState('');

  const filtered = search.trim()
    ? topics.filter(t => t.toLowerCase().includes(search.toLowerCase()))
    : topics;

  return (
    <Panel className="flex flex-1 flex-col">
      <div className="flex-shrink-0 space-y-2 border-b px-3 py-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            Topics <span className="ml-1 font-normal text-muted-foreground tabular">{topics.length}</span>
          </h2>
          <div className="flex gap-0.5">
            <Button
              variant={hideInbox ? 'ghost' : 'secondary'}
              size="icon"
              className="h-7 w-7"
              onClick={onToggleInbox}
              title={hideInbox ? 'Show _INBOX topics' : 'Hide _INBOX topics'}
            >
              {hideInbox ? <MailX className="h-3.5 w-3.5" /> : <Inbox className="h-3.5 w-3.5" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onRefresh}
              disabled={isLoading}
              title="Refresh topics"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onAddTopic}
              title="Add custom topic"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Filter topics..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <div className="h-full space-y-px overflow-y-auto p-1.5">
          {isLoading && topics.length === 0 ? (
            Array.from({ length: 5 }).map((_, i) => <TopicSkeleton key={i} />)
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              {search ? 'No topics match filter' : 'No topics found'}
            </p>
          ) : (
            filtered.map((topic) => {
              const activity = activities.get(topic);
              const isSelected = selectedTopic === topic;
              const subscribed = isSubscribedFn(topic);

              return (
                <button
                  key={topic}
                  className={cn(
                    'w-full rounded-md px-2.5 py-2 text-left transition-colors',
                    isSelected
                      ? 'bg-accent text-accent-foreground'
                      : 'hover:bg-muted/60',
                  )}
                  onClick={() => onSelect(topic)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs truncate flex-1">{topic}</span>
                    {subscribed && (
                      <Badge variant="secondary" className="flex h-4 items-center gap-1 bg-state-ok-soft px-1.5 py-0 text-[10px] text-state-ok-on-soft">
                        <Radio className="h-2.5 w-2.5" />
                        Live
                      </Badge>
                    )}
                  </div>
                  {activity && (
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground tabular">
                      <span>{activity.messageCount} msgs</span>
                      <span className="text-muted-foreground/50">·</span>
                      <span>{new Date(activity.lastSeen).toLocaleTimeString()}</span>
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </Panel>
  );
}
