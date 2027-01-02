import { useState, useEffect, useMemo } from 'react';
import { MessageSquare } from 'lucide-react';

import { PageHeader } from '../components/page/PageHeader';
import { Panel } from '../components/page/Panel';
import { EmptyState } from '../components/page/EmptyState';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { useNats } from '../hooks/useNats';
import { filterMessages } from '../lib/message-filter';
import { useTopics } from '../hooks/useTopics';
import { useMessages } from '../hooks/useMessages';
import { useTopicStore } from '../stores/topic-store';
import { TopicList } from '../components/messages/TopicList';
import { MessageList } from '../components/messages/MessageList';
import { PublishForm } from '../components/messages/PublishForm';
import { RequestReplyPanel } from '../components/messages/RequestReplyPanel';
import { AddTopicDialog } from '../components/messages/AddTopicDialog';
import { WriteOnly } from '../components/page/WriteOnly';

export function Messages() {
  const { connection, isConnected } = useNats();
  const selectedTopic = useTopicStore((s) => s.selectedTopic);
  const setSelectedTopic = useTopicStore((s) => s.setSelectedTopic);
  const hideInbox = useTopicStore((s) => s.hideInbox);
  const toggleHideInbox = useTopicStore((s) => s.toggleHideInbox);

  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [publishExpanded, setPublishExpanded] = useState(true);
  const [requestExpanded, setRequestExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState('messages');

  const {
    topics,
    isLoading: isLoadingTopics,
    activities,
    refresh: refreshTopics,
    addCustomTopic,
  } = useTopics({ isConnected });

  const {
    messages,
    isSubscribed,
    toggleSubscription,
    clearMessages,
    exportMessages,
  } = useMessages(connection);

  // Responsive collapse
  useEffect(() => {
    const handleResize = () => setPublishExpanded(window.innerWidth >= 1024);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleAddTopic = (name: string) => {
    addCustomTopic(name);
    setSelectedTopic(name);
  };

  // Memoised: this walks up to 1000 messages and was re-running on every render.
  const filteredMessages = useMemo(
    () => (selectedTopic ? filterMessages(messages, selectedTopic) : []),
    [messages, selectedTopic],
  );

  if (!isConnected) {
    return <PageHeader title="Messages" description="Connect to a NATS server to manage topics and messages." />;
  }

  return (
    <>
      <PageHeader
        title="Messages"
        description="Browse subjects, publish messages and send requests."
      />

      <div className="flex-1 gap-4 lg:grid lg:min-h-0 lg:max-h-[calc(100vh-12rem)] lg:grid-cols-12">
        {/* Topic List — 3 cols */}
        <div className="lg:col-span-3 flex flex-col min-h-0 mb-4 lg:mb-0">
          <TopicList
            topics={topics}
            activities={activities}
            selectedTopic={selectedTopic}
            isLoading={isLoadingTopics}
            isSubscribedFn={isSubscribed}
            onSelect={setSelectedTopic}
            onRefresh={refreshTopics}
            onAddTopic={() => setIsAddTopicOpen(true)}
            hideInbox={hideInbox}
            onToggleInbox={toggleHideInbox}
          />
        </div>

        {/* Topic Detail — 9 cols */}
        <div className="lg:col-span-9 flex flex-col min-h-0">
          {!selectedTopic ? (
            <Panel className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={MessageSquare}
                title="Select a topic"
                description="Choose a topic from the list to view messages, publish, or send a request."
              />
            </Panel>
          ) : (
            <div className="flex-1 flex flex-col gap-3 min-h-0">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-shrink-0">
                <TabsList className="h-8">
                  <TabsTrigger value="messages" className="text-xs h-7">Messages</TabsTrigger>
                  <WriteOnly>
                    <TabsTrigger value="publish" className="text-xs h-7">Publish</TabsTrigger>
                  </WriteOnly>
                  <WriteOnly>
                    <TabsTrigger value="request" className="text-xs h-7">Request-reply</TabsTrigger>
                  </WriteOnly>
                </TabsList>

                <WriteOnly>
                  <TabsContent value="publish" className="mt-3">
                    <PublishForm
                      topic={selectedTopic}
                      connection={connection}
                      isExpanded={publishExpanded}
                      onToggle={setPublishExpanded}
                    />
                  </TabsContent>
                </WriteOnly>

                <WriteOnly>
                  <TabsContent value="request" className="mt-3">
                    <RequestReplyPanel
                      topic={selectedTopic}
                      isExpanded={requestExpanded}
                      onToggle={setRequestExpanded}
                    />
                  </TabsContent>
                </WriteOnly>

                <TabsContent value="messages" className="mt-3 flex-1 flex flex-col min-h-0">
                  <MessageList
                    topic={selectedTopic}
                    messages={filteredMessages}
                    isSubscribed={isSubscribed(selectedTopic)}
                    onToggleSubscription={() => toggleSubscription(selectedTopic)}
                    onClear={() => clearMessages(selectedTopic)}
                    onExport={() => exportMessages(selectedTopic)}
                  />
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
      </div>

      <AddTopicDialog
        open={isAddTopicOpen}
        onOpenChange={setIsAddTopicOpen}
        onAdd={handleAddTopic}
      />
    </>
  );
}
