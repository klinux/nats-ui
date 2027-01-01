import { useState, useCallback, useMemo } from 'react';
import {
  MessageSquare,
  Play,
  Square,
  Trash2,
  Download,
  Search,
  X,
} from 'lucide-react';

import { Panel } from '../page/Panel';
import { EmptyState } from '../page/EmptyState';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { MessageItem } from './MessageItem';
import type { Message } from '../../stores/message-store';
import { matchesSearch } from '../../lib/message-filter';

interface MessageListProps {
  topic: string;
  messages: Message[];
  isSubscribed: boolean;
  onToggleSubscription: () => void;
  onClear: () => void;
  onExport: () => void;
}

export function MessageList({
  topic,
  messages,
  isSubscribed,
  onToggleSubscription,
  onClear,
  onExport,
}: MessageListProps) {
  const [search, setSearch] = useState('');
  const [expandedHeaders, setExpandedHeaders] = useState<Set<string>>(new Set());

  const toggleHeader = useCallback((id: string) => {
    setExpandedHeaders(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  // Memoised and shared with the store's own filter, which had a duplicate of
  // this predicate that could drift.
  const filtered = useMemo(
    () => (search.trim() ? messages.filter((m) => matchesSearch(m, search)) : messages),
    [messages, search],
  );

  return (
    <Panel className="flex min-h-0 flex-1 flex-col">
      <div className="flex-shrink-0 space-y-2 border-b px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <span className="truncate font-mono">{topic}</span>
            <Badge variant="secondary" className="flex-shrink-0 text-[10px] tabular">
              {filtered.length}{search && `/${messages.length}`}
            </Badge>
          </h2>
          <div className="flex items-center gap-1 flex-shrink-0">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onExport}
              disabled={messages.length === 0}
              title="Export messages"
            >
              <Download className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onClear}
              disabled={messages.length === 0}
              title="Clear messages"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant={isSubscribed ? 'default' : 'outline'}
              size="sm"
              className="h-7 text-xs gap-1"
              onClick={onToggleSubscription}
            >
              {isSubscribed ? (
                <>
                  <Square className="h-3 w-3" />
                  Stop
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  Subscribe
                </>
              )}
            </Button>
          </div>
        </div>
        {messages.length > 0 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search messages..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 pl-8 pr-8 text-xs"
            />
            {search && (
              <button
                className="absolute right-2 top-1.5 text-muted-foreground hover:text-foreground"
                onClick={() => setSearch('')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-hidden">
        <div className="h-full space-y-2 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <EmptyState
              icon={MessageSquare}
              title={search ? 'No matching messages' : 'No messages yet'}
              description={search
                ? 'Try a different search term'
                : isSubscribed
                  ? 'Waiting for messages...'
                  : 'Subscribe to start receiving messages'}
              action={!isSubscribed && !search && (
                <Button size="sm" onClick={onToggleSubscription} className="text-xs">
                  <Play className="mr-1 h-3 w-3" />
                  Subscribe
                </Button>
              )}
            />
          ) : (
            filtered.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                isHeaderExpanded={expandedHeaders.has(message.id)}
                onToggleHeader={toggleHeader}
              />
            ))
          )}
        </div>
      </div>
    </Panel>
  );
}
