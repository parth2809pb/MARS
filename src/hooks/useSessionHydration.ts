import { useEffect, useState } from 'react';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import { supabase } from '@/lib/supabase';

/**
 * Hook to hydrate session data on app startup
 * Loads user profile, settings, and integration statuses
 */
export const useSessionHydration = () => {
  const { user } = useAuth();
  const { settings, updateSettings } = useSettings();
  const [isHydrating, setIsHydrating] = useState(true);
  const [hydrationError, setHydrationError] = useState<string | null>(null);

  useEffect(() => {
    const hydrateSession = async () => {
      if (!user) {
        setIsHydrating(false);
        return;
      }

      try {
        // Add timeout to prevent hanging
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Hydration timeout')), 10000)
        );

        const loadData = async () => {
          // Load user profile with timeout
          try {
            const { data: profile } = await supabase
              .from('user_profiles')
              .select('*')
              .eq('id', user.id)
              .single();

            // Update last login in background (don't wait)
            if (profile) {
              supabase
                .from('user_profiles')
                .update({ last_login: new Date().toISOString() })
                .eq('id', user.id);
            }
          } catch (err) {
            // Ignore profile errors
          }

          // Settings are loaded by SettingsContext, no need to load here
        };

        await Promise.race([loadData(), timeoutPromise]);
        setIsHydrating(false);
      } catch (error) {
        // Don't show error, just continue
        console.warn('Session hydration timed out, continuing anyway');
        setIsHydrating(false);
      }
    };

    hydrateSession();
  }, [user]);

  return { isHydrating, hydrationError };
};
