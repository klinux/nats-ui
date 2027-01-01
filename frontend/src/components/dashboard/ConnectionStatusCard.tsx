import { motion } from 'framer-motion';
import { Activity } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { easings } from '../../lib/animations';

interface ConnectionStatusCardProps {
  status: string;
  error: string | null;
}

export function ConnectionStatusCard({ status, error }: ConnectionStatusCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <motion.div
              animate={status === 'connected' ? {
                scale: [1, 1.08, 1],
                transition: {
                  duration: 2,
                  repeat: Infinity,
                  ease: easings.standard
                }
              } : {}}
            >
              <Activity className="h-5 w-5" />
            </motion.div>
            Connection Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Server</p>
              <p className="text-lg font-semibold">Backend API</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-muted-foreground">Status</p>
              <motion.div
                initial={{ scale: 0.9 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2 }}
              >
                <Badge variant={status === 'connected' ? 'default' : 'destructive'}>
                  {status}
                </Badge>
              </motion.div>
            </div>
          </div>
          {error && (
            <motion.div
              className="mt-4 p-3 bg-destructive/10 border border-destructive/20 rounded-md"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
            >
              <p className="text-sm text-destructive">{error}</p>
            </motion.div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}

