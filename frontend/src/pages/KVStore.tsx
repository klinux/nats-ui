import { useState, useCallback, useEffect } from 'react';
import { toast } from 'sonner';

import { PageHeader } from '../components/page/PageHeader';
import { useNats } from '../hooks/useNats';

import { CreateBucketDialog } from '../components/kv/CreateBucketDialog';
import { EditKeyDialog } from '../components/kv/EditKeyDialog';
import { BucketList } from '../components/kv/BucketList';
import { KeyValueTable } from '../components/kv/KeyValueTable';
import { KVWatchPanel } from '../components/kv/KVWatchPanel';
import { KVStatsCards } from '../components/kv/KVStatsCards';
import type { KVEntry, KVFormData, BucketFormData } from '../components/kv/types';
import { WriteOnly } from '../components/page/WriteOnly';

export function KVStore() {
  const { connection, isConnected } = useNats();
  const [entries, setEntries] = useState<KVEntry[]>([]);
  const [buckets, setBuckets] = useState<string[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<KVEntry | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreateBucketOpen, setIsCreateBucketOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentBucket, setCurrentBucket] = useState<string>('');
  const [watchBucket, setWatchBucket] = useState<string | null>(null);

  const filteredEntries = entries.filter(entry => {
    const matchesSearch = entry.key.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         entry.value.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesBucket = selectedBucket === 'all' || entry.bucket === selectedBucket;
    return matchesSearch && matchesBucket;
  });

  const fetchKVData = useCallback(async () => {
    if (!isConnected || !connection) return;

    setLoading(true);
    try {
      const kvBuckets = await connection.jetstream.listKVBuckets();
      setBuckets(kvBuckets);

      const allEntries: KVEntry[] = [];
      for (const bucket of kvBuckets) {
        const keys = await connection.jetstream.getKVKeys(bucket);
        for (const key of keys) {
          const value = await connection.jetstream.getKVValue(bucket, key);
          if (value !== null) {
            allEntries.push({
              key,
              value,
              revision: 1,
              created: new Date(),
              updated: new Date(),
              bucket,
            });
          }
        }
      }
      setEntries(allEntries);
    } catch (error) {
      console.error('Failed to fetch KV data:', error);
    } finally {
      setLoading(false);
    }
  }, [isConnected, connection]);

  useEffect(() => {
    fetchKVData();
    if (isConnected) {
      const interval = setInterval(fetchKVData, 10000);
      return () => clearInterval(interval);
    }
  }, [isConnected, fetchKVData]);

  const handleCreateBucket = useCallback(async (data: BucketFormData) => {
    if (!connection) {
      toast.error('Not connected to NATS server');
      return;
    }
    try {
      await connection.jetstream.createKVBucket(data.name, data.ttl);
      toast.success(`Created bucket: ${data.name}`);
      setIsCreateBucketOpen(false);
      await fetchKVData();
    } catch (err) {
      console.error('Create bucket error:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      if (errorMessage.includes('JetStream not enabled')) {
        toast.error('JetStream is not enabled on the NATS server');
      } else if (errorMessage.includes('already exists')) {
        toast.error(`Bucket "${data.name}" already exists`);
      } else {
        toast.error(`Failed to create bucket: ${errorMessage}`);
      }
    }
  }, [connection, fetchKVData]);

  const handleCreateOrUpdate = useCallback(async (data: KVFormData) => {
    if (!connection) {
      toast.error('Not connected to NATS server');
      return;
    }
    try {
      const bucket = isEditMode ? selectedEntry?.bucket : (currentBucket || buckets[0]);
      if (!bucket) {
        toast.error('No bucket selected');
        return;
      }
      await connection.jetstream.putKVValue(bucket, data.key, data.value);
      if (isEditMode && selectedEntry) {
        toast.success(`Updated key: ${selectedEntry.key}`);
      } else {
        toast.success(`Created key: ${data.key} in bucket: ${bucket}`);
      }
      setIsCreateOpen(false);
      setIsEditMode(false);
      setSelectedEntry(null);
      await fetchKVData();
      setTimeout(async () => { await fetchKVData(); }, 1500);
    } catch (err) {
      console.error('KV operation error:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      toast.error(`Failed to save key-value pair: ${errorMessage}`);
    }
  }, [connection, isEditMode, selectedEntry, currentBucket, buckets, fetchKVData]);

  // Restoring is a plain put of the old value, so it becomes a new revision.
  // Errors are rethrown for the history sheet to show next to the action.
  const handleRestore = useCallback(async (entry: KVEntry, value: string) => {
    if (!connection) throw new Error('Not connected to NATS server');
    await connection.jetstream.putKVValue(entry.bucket, entry.key, value);
    toast.success(`Restored an earlier value of ${entry.key}`);
    await fetchKVData();
  }, [connection, fetchKVData]);

  const handleEdit = useCallback((entry: KVEntry) => {
    setSelectedEntry(entry);
    setIsEditMode(true);
    setIsCreateOpen(true);
  }, []);

  const handleDelete = useCallback(async (key: string, bucket: string) => {
    if (!connection) {
      toast.error('Not connected to NATS server');
      return;
    }
    try {
      await connection.jetstream.deleteKVKey(bucket, key);
      toast.success(`Deleted key: ${key}`);
      await fetchKVData();
    } catch (err) {
      console.error('Delete key error:', err);
      toast.error(`Failed to delete key: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }, [connection, fetchKVData]);

  const handleDeleteBucket = useCallback(async (bucket: string) => {
    if (!connection) {
      toast.error('Not connected to NATS server');
      return;
    }
    try {
      await connection.jetstream.deleteKVBucket(bucket);
      toast.success(`Deleted bucket: ${bucket}`);
      await fetchKVData();
    } catch (err) {
      console.error('Delete bucket error:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      toast.error(`Failed to delete bucket: ${errorMessage}`);
    }
  }, [connection, fetchKVData]);

  const handleEditDialogClose = useCallback(() => {
    setIsEditMode(false);
    setSelectedEntry(null);
  }, []);

  if (!isConnected) {
    return <PageHeader title="KV Store" description="Connect to a NATS server to manage key-value storage." />;
  }

  return (
    <>
      <PageHeader
        title="KV Store"
        description="Manage NATS JetStream key-value storage"
        actions={
          <>
            <WriteOnly>
              <CreateBucketDialog
                open={isCreateBucketOpen}
                onOpenChange={setIsCreateBucketOpen}
                onSubmit={handleCreateBucket}
              />
            </WriteOnly>
            <WriteOnly>
              <EditKeyDialog
                open={isCreateOpen}
                onOpenChange={setIsCreateOpen}
                isEditMode={isEditMode}
                selectedEntry={selectedEntry}
                buckets={buckets}
                currentBucket={currentBucket}
                onCurrentBucketChange={setCurrentBucket}
                onSubmit={handleCreateOrUpdate}
                onClose={handleEditDialogClose}
              />
            </WriteOnly>
          </>
        }
      />

      <KVStatsCards entries={entries} buckets={buckets} />

      <BucketList
        buckets={buckets}
        onDeleteBucket={handleDeleteBucket}
        onWatch={watchBucket ? undefined : setWatchBucket}
      />

      {watchBucket && <KVWatchPanel bucket={watchBucket} onClose={() => setWatchBucket(null)} />}

      <KeyValueTable
        entries={entries}
        filteredEntries={filteredEntries}
        buckets={buckets}
        loading={loading}
        searchTerm={searchTerm}
        selectedBucket={selectedBucket}
        onSearchChange={setSearchTerm}
        onBucketFilterChange={setSelectedBucket}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onRestore={handleRestore}
      />
    </>
  );
}
