import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useToast } from '@/components/ui/use-toast';
import { useSettings } from '@/state/SettingsContext';
import { useAuth } from '@/state/AuthContext';
import { Settings as SettingsType, settingsSchema } from '@/state/settings';
import { ArrowLeft, Loader2, CheckCircle2, User, Plug, MapPin, Trash2 } from 'lucide-react';
import ConnectionManager from '@/components/integrations/ConnectionManager';

const Settings = () => {
  const navigate = useNavigate();
  const { settings, updateSettings, clearSettings, isLoading } = useSettings();
  const { user, signOut } = useAuth();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const hasProcessedCallback = useRef(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    watch,
    setValue,
    reset,
  } = useForm<SettingsType>({
    mode: 'onSubmit',
    defaultValues: settings || undefined,
  });

  // Reset form when settings change
  useEffect(() => {
    if (settings) {
      reset(settings);
    }
  }, [settings, reset]);

  // Removed unused saveSection function

  const onSubmit = async (data: any) => {
    setIsSaving(true);
    try {
      // Validate required fields
      if (!data.name || data.name.trim() === '') {
        throw new Error('Name is required');
      }

      // Build cleaned data object, preserving all fields from current settings
      const cleanedData: any = { ...settings };

      // Update required fields
      cleanedData.name = data.name.trim();
      cleanedData.preferIPGeo = data.preferIPGeo ?? true;

      // Update location override fields individually
      if (data.locationOverride) {
        const city = data.locationOverride.city?.trim() || undefined;
        const lat = data.locationOverride.lat ? parseFloat(data.locationOverride.lat) : undefined;
        const lon = data.locationOverride.lon ? parseFloat(data.locationOverride.lon) : undefined;
        
        cleanedData.locationOverride = {
          city,
          lat: !isNaN(lat as any) ? lat : undefined,
          lon: !isNaN(lon as any) ? lon : undefined,
        };
      } else {
        cleanedData.locationOverride = undefined;
      }

      // Validate with Zod schema (partial validation since some fields are optional)
      const validated = settingsSchema.partial().parse(cleanedData);
      
      await updateSettings(validated);
      reset(validated);
      toast({
        title: 'Settings saved',
        description: 'Your settings have been updated successfully.',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to save settings.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearData = () => {
    clearSettings();
    toast({
      title: 'Data cleared',
      description: 'All settings have been removed.',
    });
    navigate('/onboarding');
  };

  const preferIPGeo = watch('preferIPGeo');

  const handleSignOut = async () => {
    try {
      await signOut();
      toast({
        title: 'Signed out',
        description: 'You have been signed out successfully.',
      });
      navigate('/onboarding');
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to sign out.',
        variant: 'destructive',
      });
    }
  };

  const handleConnectSpotify = () => {
    const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID;
    
    if (!clientId) {
      toast({
        title: 'Configuration Error',
        description: 'Spotify Client ID is not configured. Please add VITE_SPOTIFY_CLIENT_ID to your .env file.',
        variant: 'destructive',
      });
      console.error('Missing VITE_SPOTIFY_CLIENT_ID in environment variables');
      return;
    }

    // Build redirect URI based on current location
    const protocol = window.location.protocol;
    const hostname = window.location.hostname;
    const port = window.location.port;
    
    // For local development, use 127.0.0.1 (Spotify requirement)
    // For production, use the actual domain
    let redirectUri;
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      redirectUri = `http://127.0.0.1:${port}/settings`;
    } else {
      redirectUri = `${protocol}//${hostname}/settings`;
    }
    
    const scopes = [
      'user-read-playback-state',
      'user-modify-playback-state',
      'user-read-currently-playing',
      'streaming'
    ].join(' ');

    const authUrl = `https://accounts.spotify.com/authorize?` +
      `client_id=${clientId}&` +
      `response_type=code&` +
      `redirect_uri=${encodeURIComponent(redirectUri)}&` +
      `scope=${encodeURIComponent(scopes)}`;

    window.location.href = authUrl;
  };

  const handleDisconnectSpotify = async () => {
    try {
      await updateSettings({
        ...settings!,
        spotifyAccessToken: undefined,
        spotifyRefreshToken: undefined,
        spotifyTokenExpiry: undefined,
        spotifyConnected: false,
      });
      toast({
        title: 'Spotify Disconnected',
        description: 'Your Spotify account has been disconnected.',
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to disconnect Spotify.',
        variant: 'destructive',
      });
    }
  };

  // Handle Spotify OAuth callback
  useEffect(() => {
    const handleSpotifyCallback = async () => {
      const urlParams = new URLSearchParams(window.location.search);
      const code = urlParams.get('code');

      // Wait for settings to load before processing
      if (isLoading) {
        return;
      }

      // Only process if we have a code, haven't processed it yet, and haven't connected yet
      if (!code || hasProcessedCallback.current || settings?.spotifyConnected) {
        return;
      }

      // Mark as processed immediately to prevent duplicate calls
      hasProcessedCallback.current = true;

      // Check if user has completed onboarding first
      if (!settings || !settings.name) {
        toast({
          title: 'Setup Required',
          description: 'Please complete onboarding before connecting Spotify.',
          variant: 'destructive',
        });
        // Clean up URL and redirect to onboarding
        window.history.replaceState({}, document.title, '/onboarding');
        navigate('/onboarding');
        return;
      }

      try {
        const serverUrl = import.meta.env.VITE_SERVER_URL || 'http://localhost:3000';
        
        // Build redirect URI to match what was used in authorization
        const protocol = window.location.protocol;
        const hostname = window.location.hostname;
        const port = window.location.port;
        
        let redirectUri;
        if (hostname === 'localhost' || hostname === '127.0.0.1') {
          redirectUri = `http://127.0.0.1:${port}/settings`;
        } else {
          redirectUri = `${protocol}//${hostname}/settings`;
        }

        const response = await fetch(`${serverUrl}/api/spotify/auth`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ code, redirectUri }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || 'Failed to authenticate');
        }

        const data = await response.json();
        const expiryTime = Date.now() + (data.expiresIn * 1000);

        await updateSettings({
          ...settings,
          spotifyAccessToken: data.accessToken,
          spotifyRefreshToken: data.refreshToken,
          spotifyTokenExpiry: expiryTime,
          spotifyConnected: true,
        });

        toast({
          title: 'Spotify Connected',
          description: 'You can now control music with voice commands!',
        });

        // Clean up URL
        window.history.replaceState({}, document.title, window.location.pathname);
      } catch (error) {
        console.error('Spotify connection error:', error);
        toast({
          title: 'Connection Failed',
          description: error instanceof Error ? error.message : 'Failed to connect Spotify',
          variant: 'destructive',
        });
        // Clean up URL on error
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    };

    handleSpotifyCallback();
  }, [settings, updateSettings, toast, navigate, isLoading]);

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold">Settings</h1>
            <p className="text-muted-foreground">Manage your MARS configuration</p>
          </div>
        </div>

        <Tabs defaultValue="account" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="account" className="flex items-center gap-2">
              <User className="h-4 w-4" />
              Account
            </TabsTrigger>
            <TabsTrigger value="integrations" className="flex items-center gap-2">
              <Plug className="h-4 w-4" />
              Integrations
            </TabsTrigger>
            <TabsTrigger value="preferences" className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Preferences
            </TabsTrigger>
          </TabsList>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6">
            {/* Account Tab */}
            <TabsContent value="account" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Profile</CardTitle>
                  <CardDescription>Your personal information</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="name">Name *</Label>
                    <Input
                      id="name"
                      placeholder="Enter your name"
                      {...register('name')}
                    />
                    {errors.name && (
                      <p className="text-sm text-destructive">{errors.name.message}</p>
                    )}
                  </div>

                  {user && (
                    <div className="space-y-2">
                      <Label>Email</Label>
                      <Input value={user.email || ''} disabled />
                      <p className="text-xs text-muted-foreground">
                        Signed in with Google
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Session</CardTitle>
                  <CardDescription>Manage your account session</CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSignOut}
                    className="w-full"
                  >
                    Sign Out
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Data Management</CardTitle>
                  <CardDescription>Manage your settings and data</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button type="button" variant="destructive" className="w-full">
                        <Trash2 className="mr-2 h-4 w-4" />
                        Clear All Data
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently delete all your settings and data. You will need to complete the onboarding process again.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearData}>
                          Clear Data
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Integrations Tab */}
            <TabsContent value="integrations" className="space-y-4">

              <Card>
                <CardHeader>
                  <CardTitle>Google Services</CardTitle>
                  <CardDescription>Connect your Google Calendar and Gmail</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Calendar Integration */}
                  <div className="p-4 border rounded-lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Google Calendar</h4>
                        <p className="text-sm text-muted-foreground">
                          View and create calendar events
                        </p>
                      </div>
                      <ConnectionManager provider="calendar" />
                    </div>
                  </div>

                  {/* Gmail Integration */}
                  <div className="p-4 border rounded-lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Gmail</h4>
                        <p className="text-sm text-muted-foreground">
                          Read and send emails
                        </p>
                      </div>
                      <ConnectionManager provider="gmail" />
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Spotify Integration */}
              <Card>
                <CardHeader>
                  <CardTitle>Spotify</CardTitle>
                  <CardDescription>Connect your Spotify account for music control</CardDescription>
                </CardHeader>
            <CardContent className="space-y-4">
              {settings?.spotifyConnected ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-green-500/10 rounded-lg border border-green-500/20">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="h-5 w-5 text-green-500" />
                      <div>
                        <p className="text-sm font-medium text-green-500">Spotify Connected</p>
                        <p className="text-xs text-muted-foreground">You can control music with voice commands</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleDisconnectSpotify}
                    >
                      Disconnect
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Connect Spotify to control music playback with voice commands. Requires Spotify Premium.
                  </p>
                  
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-xs font-medium mb-2">Setup Instructions:</p>
                    <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                      <li>Go to <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer" className="underline text-primary">Spotify Developer Dashboard</a></li>
                      <li>Create an app or edit existing one</li>
                      <li>Add Redirect URI: <code className="bg-background px-1 py-0.5 rounded text-xs">{window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? `http://127.0.0.1:${window.location.port}/settings` : `${window.location.protocol}//${window.location.hostname}/settings`}</code></li>
                      <li>Note: For local dev use 127.0.0.1, for production use your domain</li>
                      <li>Add VITE_SPOTIFY_CLIENT_ID to your .env file</li>
                      <li>Add SPOTIFY_CLIENT_SECRET to your .env file</li>
                      <li>Restart the server</li>
                    </ol>
                  </div>

                  <Button
                    type="button"
                    onClick={handleConnectSpotify}
                    className="w-full bg-green-500 hover:bg-green-600"
                  >
                    Connect Spotify
                  </Button>
                </div>
              )}
                </CardContent>
              </Card>

              <p className="text-xs text-muted-foreground px-1">
                API keys for Gemini and Weather are configured in environment variables.
              </p>
            </TabsContent>

            {/* Preferences Tab */}
            <TabsContent value="preferences" className="space-y-4">
              <Card>
            <CardHeader>
              <CardTitle>Location Preferences</CardTitle>
              <CardDescription>Configure location detection and overrides</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label>Prefer IP Geolocation</Label>
                  <p className="text-sm text-muted-foreground">
                    Automatically detect location from your IP address
                  </p>
                </div>
                <Switch
                  checked={preferIPGeo}
                  onCheckedChange={(checked) => setValue('preferIPGeo', checked, { shouldDirty: true })}
                />
              </div>

              <Separator />

              <div className="space-y-4">
                <p className="text-sm font-medium">Manual Location Override</p>
                
                <div className="space-y-2">
                  <Label htmlFor="locationCity">City</Label>
                  <Input
                    id="locationCity"
                    placeholder="New York"
                    {...register('locationOverride.city')}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="locationLat">Latitude</Label>
                    <Input
                      id="locationLat"
                      type="number"
                      step="any"
                      placeholder="40.7128"
                      {...register('locationOverride.lat')}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="locationLon">Longitude</Label>
                    <Input
                      id="locationLon"
                      type="number"
                      step="any"
                      placeholder="-74.0060"
                      {...register('locationOverride.lon')}
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
            </TabsContent>



            {/* Save/Reset Actions - Fixed at bottom */}
            <div className="sticky bottom-0 bg-background border-t pt-4 mt-6">
              <div className="flex gap-4">
                <Button
                  type="submit"
                  disabled={!isDirty || isSaving}
                  className="flex-1"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => reset()}
                  disabled={!isDirty}
                  className="flex-1"
                >
                  Reset
                </Button>
              </div>
            </div>
          </form>
        </Tabs>
      </div>
    </div>
  );
};

export default Settings;
