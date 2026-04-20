import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/state/AuthContext';
import { supabase } from '@/lib/supabase';
import { Loader2 } from 'lucide-react';

interface ConnectionManagerProps {
  provider: 'calendar' | 'gmail';
  onStatusChange?: (status: ConnectionStatus) => void;
}

export interface ConnectionStatus {
  connected: boolean;
  scopes: string[];
  lastConnected?: Date;
}

const ConnectionManager = ({ provider, onStatusChange }: ConnectionManagerProps) => {
  console.log(`[${provider}] ConnectionManager mounted`);
  
  const [status, setStatus] = useState<ConnectionStatus>({
    connected: false,
    scopes: [],
  });
  const [isConnecting, setIsConnecting] = useState(false);
  const { toast } = useToast();
  const { session } = useAuth();
  
  console.log(`[${provider}] Session exists:`, !!session);

  const checkConnectionStatus = useCallback(async () => {
    console.log(`[${provider}] checkConnectionStatus called`);
    try {
      // Use session from AuthContext instead of calling getSession
      if (!session) {
        console.log(`[${provider}] No session from context, skipping status check`);
        return;
      }

      console.log(`[${provider}] Session found, user:`, session.user?.email);

      // Use server endpoint instead of direct Supabase query
      const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:3000';
      const token = session.access_token;
      const url = `${serverUrl}/connect/status/${provider}?token=${encodeURIComponent(token)}`;

      console.log(`[${provider}] Checking status via server:`, url);

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      console.log(`[${provider}] Server response status:`, response.status);

      if (!response.ok) {
        console.error(`[${provider}] Server returned error:`, response.status);
        const errorText = await response.text();
        console.error(`[${provider}] Error details:`, errorText);
        return;
      }

      const data = await response.json();
      console.log(`[${provider}] Server response data:`, data);

      const newStatus = {
        connected: data.connected || false,
        scopes: data.scopes || [],
        lastConnected: data.lastConnected ? new Date(data.lastConnected) : undefined,
      };

      console.log(`[${provider}] Setting status:`, newStatus);
      setStatus(newStatus);
      onStatusChange?.(newStatus);
    } catch (error) {
      console.error(`[${provider}] Error checking status:`, error);
    }
  }, [provider, session, onStatusChange]);

  // Check connection status on mount
  useEffect(() => {
    console.log(`[${provider}] useEffect triggered, calling checkConnectionStatus`);
    checkConnectionStatus();
  }, [checkConnectionStatus]);

  // Listen for OAuth callback messages
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      // Only process messages with the expected structure
      if (!event.data || typeof event.data !== 'object') {
        return;
      }
      
      if (event.data.type === `${provider}-connected` && event.data.success) {
        setIsConnecting(false);
        
        // Wait for database to update
        await new Promise(resolve => setTimeout(resolve, 1000));
        await checkConnectionStatus();
        
        toast({
          title: 'Connected!',
          description: `${provider === 'calendar' ? 'Calendar' : 'Gmail'} has been connected successfully.`,
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [provider, toast, checkConnectionStatus]);

  const handleConnect = async () => {
    try {
      setIsConnecting(true);

      if (!session) {
        toast({
          title: 'Error',
          description: 'You must be signed in to connect integrations.',
          variant: 'destructive',
        });
        setIsConnecting(false);
        return;
      }

      const token = session.access_token;

      // Open OAuth popup
      const width = 600;
      const height = 700;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;

      const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:3000';
      const oauthUrl = `${serverUrl}/connect/${provider}?token=${encodeURIComponent(token)}`;

      const popup = window.open(
        oauthUrl,
        `${provider}-oauth`,
        `width=${width},height=${height},left=${left},top=${top}`
      );

      if (!popup) {
        toast({
          title: 'Popup blocked',
          description: 'Please allow popups for this site to connect integrations.',
          variant: 'destructive',
        });
        setIsConnecting(false);
        return;
      }

      // Check if popup was closed without completing
      const checkClosed = setInterval(() => {
        if (popup.closed) {
          clearInterval(checkClosed);
          setIsConnecting(false);
        }
      }, 1000);

    } catch (error) {
      toast({
        title: 'Connection failed',
        description: 'Failed to connect. Please try again.',
        variant: 'destructive',
      });
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      if (!session) {
        toast({
          title: 'Error',
          description: 'You must be signed in to disconnect integrations.',
          variant: 'destructive',
        });
        return;
      }

      // Use server endpoint to disconnect
      const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:3000';
      const response = await fetch(`${serverUrl}/api/integrations/${provider}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error('Failed to disconnect');
      }

      setStatus({ connected: false, scopes: [] });
      onStatusChange?.({ connected: false, scopes: [] });

      toast({
        title: 'Disconnected',
        description: `${provider === 'calendar' ? 'Calendar' : 'Gmail'} has been disconnected.`,
      });
    } catch (error) {
      console.error('Error disconnecting:', error);
      toast({
        title: 'Error',
        description: 'Failed to disconnect. Please try again.',
        variant: 'destructive',
      });
    }
  };

  if (status.connected) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 text-green-600">
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-sm font-medium">Connected</span>
        </div>
        <Button onClick={handleDisconnect} variant="outline" size="sm">
          Disconnect
        </Button>
      </div>
    );
  }

  return (
    <Button 
      onClick={handleConnect} 
      variant="outline"
      disabled={isConnecting}
    >
      {isConnecting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Connecting...
        </>
      ) : (
        `Connect ${provider === 'calendar' ? 'Calendar' : 'Gmail'}`
      )}
    </Button>
  );
};

export default ConnectionManager;
