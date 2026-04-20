import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Settings, loadSettings, saveSettings as saveSettingsToStorage, clearSettings as clearSettingsFromStorage } from './settings';
import { supabase } from '@/lib/supabase';
import { useAuth } from './AuthContext';

interface SettingsContextValue {
  settings: Settings | null;
  isLoading: boolean;
  updateSettings: (settings: Settings) => Promise<void>;
  clearSettings: () => void;
  hasSettings: boolean;
}

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

interface SettingsProviderProps {
  children: ReactNode;
}

export const SettingsProvider: React.FC<SettingsProviderProps> = ({ children }) => {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { user } = useAuth();

  // Load settings from Supabase or localStorage on mount
  useEffect(() => {
    const loadInitialSettings = async () => {
      try {
        if (user) {
          // Try to load from Supabase first with timeout
          const loadFromSupabase = async () => {
            const { data, error } = await supabase
              .from('settings')
              .select('*')
              .eq('user_id', user.id)
              .single();

            if (data && !error) {
              return data;
            }
            return null;
          };

          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Load timeout')), 3000)
          );

          try {
            const data = await Promise.race([loadFromSupabase(), timeoutPromise]);
            
            if (data) {
              // Convert Supabase format to Settings format
              const supabaseSettings: Settings = {
                name: (data as any).name || user.user_metadata?.name || user.email?.split('@')[0] || '',
                preferIPGeo: (data as any).prefer_ip_geo ?? true,
                locationOverride: {
                  city: (data as any).location_city,
                  lat: (data as any).location_lat,
                  lon: (data as any).location_lon,
                },
                smtpHost: (data as any).smtp_host,
                smtpPort: (data as any).smtp_port,
                smtpUser: (data as any).smtp_user,
                smtpPass: (data as any).smtp_pass_encrypted,
                smtpFrom: (data as any).smtp_from,
              };
              setSettings(supabaseSettings);
            } else {
              // Try localStorage as fallback
              const localSettings = loadSettings();
              if (localSettings) {
                setSettings(localSettings);
              }
            }
          } catch (err) {
            // Timeout or error, use localStorage
            const localSettings = loadSettings();
            if (localSettings) {
              setSettings(localSettings);
            }
          }
        } else {
          // Not authenticated, try localStorage
          const loaded = loadSettings();
          setSettings(loaded);
        }
      } catch (error) {
        console.error('Error loading settings:', error);
        // Fallback to localStorage
        const loaded = loadSettings();
        setSettings(loaded);
      } finally {
        setIsLoading(false);
      }
    };

    loadInitialSettings();
  }, [user]);

  const migrateToSupabase = async (localSettings: Settings, userId: string) => {
    try {
      const settingsData = {
        user_id: userId,
        prefer_ip_geo: localSettings.preferIPGeo ?? true,
        location_city: localSettings.locationOverride?.city,
        location_lat: localSettings.locationOverride?.lat,
        location_lon: localSettings.locationOverride?.lon,
        smtp_host: localSettings.smtpHost,
        smtp_port: localSettings.smtpPort,
        smtp_user: localSettings.smtpUser,
        smtp_pass_encrypted: localSettings.smtpPass,
        smtp_from: localSettings.smtpFrom,
      };

      await supabase
        .from('settings')
        .upsert(settingsData, { onConflict: 'user_id' });

      console.log('Settings migrated to Supabase');
    } catch (error) {
      console.error('Error migrating settings to Supabase:', error);
    }
  };

  const updateSettings = async (newSettings: Settings): Promise<void> => {
    try {
      if (user) {
        // Save to Supabase with timeout
        const settingsData = {
          user_id: user.id,
          prefer_ip_geo: newSettings.preferIPGeo ?? true,
          location_city: newSettings.locationOverride?.city,
          location_lat: newSettings.locationOverride?.lat,
          location_lon: newSettings.locationOverride?.lon,
          smtp_host: newSettings.smtpHost,
          smtp_port: newSettings.smtpPort,
          smtp_user: newSettings.smtpUser,
          smtp_pass_encrypted: newSettings.smtpPass,
          smtp_from: newSettings.smtpFrom,
        };

        const saveToSupabase = async () => {
          const { error } = await supabase
            .from('settings')
            .upsert(settingsData, { onConflict: 'user_id' });

          if (error) {
            throw error;
          }

          // Also update user profile name if changed
          if (newSettings.name) {
            await supabase
              .from('user_profiles')
              .update({ name: newSettings.name })
              .eq('id', user.id);
          }
        };

        // Add 5 second timeout
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Settings save timeout')), 5000)
        );

        try {
          await Promise.race([saveToSupabase(), timeoutPromise]);
        } catch (err) {
          // Silently continue if Supabase fails - settings saved to localStorage
        }

        // Also save to localStorage as backup
        saveSettingsToStorage(newSettings);
      } else {
        // Fallback to localStorage if not authenticated
        saveSettingsToStorage(newSettings);
      }

      setSettings(newSettings);
    } catch (error) {
      console.error('Error updating settings:', error);
      throw error;
    }
  };

  const clearSettings = (): void => {
    clearSettingsFromStorage();
    setSettings(null);
    // Note: Supabase settings will be cleared when user signs out
  };

  const value: SettingsContextValue = {
    settings,
    isLoading,
    updateSettings,
    clearSettings,
    hasSettings: settings !== null,
  };

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
};

/**
 * Hook to access settings context
 * Must be used within a SettingsProvider
 */
export const useSettings = (): SettingsContextValue => {
  const context = useContext(SettingsContext);
  if (context === undefined) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
};
