import { useState, useEffect, useRef, useCallback } from 'react';
import { Activity, Play, Square, Trash2, Search } from 'lucide-react';

import { Button } from '../components/ui/button';
import { EmptyState } from '../components/page/EmptyState';
import { PageHeader } from '../components/page/PageHeader';
import { Panel } from '../components/page/Panel';
import { Section } from '../components/page/Section';
import { StatStrip } from '../components/page/StatStrip';
import { STATE_TEXT } from '../lib/state';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { subscribeSystemEvents, type SystemEvent } from '../services/api-client-extended';

const MAX_EVENTS = 500;

function getEventColor(subject: string): string {
  const lower = subject.toLowerCase();
  if (lower.includes('disconnect') || lower.includes('error') || lower.includes('stall')) {
    return 'text-state-crit';
  }
  if (lower.includes('connect') || lower.includes('auth')) {
    return 'text-syntax-string';
  }
  if (lower.includes('leafnode') || lower.includes('gateway')) {
    return 'text-syntax-key';
  }
  if (lower.includes('jetstream') || lower.includes('stream')) {
    return 'text-syntax-boolean';
  }
  return 'text-foreground';
}

function getEventBadgeVariant(subject: string): 'default' | 'destructive' | 'secondary' | 'outline' {
  const lower = subject.toLowerCase();
  if (lower.includes('disconnect') || lower.includes('error')) return 'destructive';
  if (lower.includes('connect')) return 'secondary';
  return 'outline';
}

function getEventTypeLabel(subject: string): string {
  const parts = subject.split('.');
  return parts[parts.length - 1] || subject;
}

export function SystemEvents() {
  const [events, setEvents] = useState<SystemEvent[]>([]);
  const [listening, setListening] = useState(false);
  const [subjectFilter, setSubjectFilter] = useState('');
  const stopRef = useRef<(() => void) | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const startListening = useCallback(() => {
    if (stopRef.current) stopRef.current();
    const stop = subscribeSystemEvents((event) => {
      setEvents((prev) => {
        const next = [...prev, event];
        return next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next;
      });
    });
    stopRef.current = stop;
    setListening(true);
  }, []);

  const stopListening = useCallback(() => {
    stopRef.current?.();
    stopRef.current = null;
    setListening(false);
  }, []);

  const clearEvents = useCallback(() => {
    setEvents([]);
  }, []);

  useEffect(() => {
    return () => {
      stopRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [events]);

  const filteredEvents = subjectFilter.trim()
    ? events.filter((e) => e.subject.toLowerCase().includes(subjectFilter.toLowerCase()))
    : events;

  return (
    <>
      <PageHeader
        title="System events"
        description={<>NATS system events (<code className="font-mono text-xs">$SYS.&gt;</code>) in real time</>}
        actions={
          <>
            <Button variant="outline" onClick={clearEvents}>
              <Trash2 className="mr-1.5 h-4 w-4" /> Clear
            </Button>
            {listening ? (
              <Button variant="destructive" onClick={stopListening}>
                <Square className="mr-1.5 h-4 w-4" /> Stop
              </Button>
            ) : (
              <Button onClick={startListening}>
                <Play className="mr-1.5 h-4 w-4" /> Start
              </Button>
            )}
          </>
        }
      />

      <EventStats events={events} listening={listening} />

      <Section
        title="Events"
        meta={filteredEvents.length}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              placeholder="Filter by subject"
              aria-label="Filter events by subject"
              className="h-8 w-56 pl-8 text-sm"
            />
          </div>
        }
      >
        <Panel>
          <div ref={logRef} className="max-h-[min(60vh,640px)] overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <EmptyState
                icon={Activity}
                title={listening ? 'Waiting for system events' : 'Not listening'}
                description={listening ? 'Events appear here as the server publishes them.' : 'Click Start to begin monitoring.'}
              />
            ) : (
              <ul className="divide-y">
                {filteredEvents.map((event, i) => (
                  <EventRow key={i} event={event} />
                ))}
              </ul>
            )}
          </div>
        </Panel>
      </Section>
    </>
  );
}

function EventStats({ events, listening }: { events: SystemEvent[]; listening: boolean }) {
  const connectCount = events.filter((e) => e.subject.toLowerCase().includes('connect') && !e.subject.toLowerCase().includes('disconnect')).length;
  const disconnectCount = events.filter((e) => e.subject.toLowerCase().includes('disconnect')).length;

  return (
    <StatStrip
      stats={[
        { label: 'Total events', value: events.length.toLocaleString() },
        { label: 'Connects', value: connectCount.toLocaleString(), tone: connectCount > 0 ? STATE_TEXT.ok : undefined },
        { label: 'Disconnects', value: disconnectCount.toLocaleString(), tone: disconnectCount > 0 ? STATE_TEXT.crit : undefined },
        { label: 'Status', value: listening ? 'Listening' : 'Stopped', tone: listening ? STATE_TEXT.ok : undefined },
      ]}
    />
  );
}

function EventRow({ event }: { event: SystemEvent }) {
  const [expanded, setExpanded] = useState(false);
  const colorClass = getEventColor(event.subject);

  return (
    <li className="text-xs">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
      >
        <span className="w-20 shrink-0 tabular text-muted-foreground">
          {new Date(event.timestamp).toLocaleTimeString()}
        </span>
        <Badge variant={getEventBadgeVariant(event.subject)} className="text-[10px] shrink-0">
          {getEventTypeLabel(event.subject)}
        </Badge>
        <span className={`min-w-0 flex-1 truncate font-mono ${colorClass}`}>
          {event.subject}
        </span>
      </button>
      {expanded && event.data && (
        <pre className="mx-4 mb-3 overflow-x-auto whitespace-pre-wrap rounded-md bg-muted p-3 font-mono text-xs">
          {typeof event.data === 'string' ? event.data : JSON.stringify(event.data, null, 2)}
        </pre>
      )}
    </li>
  );
}
