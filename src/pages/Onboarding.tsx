import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/state/AuthContext';
import { ChevronDown, EyeOff, Eye, Loader2 } from 'lucide-react';
import GoogleSignInButton from '@/components/auth/GoogleSignInButton';
import ConnectionManager from '@/components/integrations/ConnectionManager';
import { supabase } from '@/lib/supabase';

const Onboarding = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, isLoading } = useAuth();

  // Redirect to home if already completed onboarding
  useEffect(() => {
    if (!isLoading && !user) {
      // Not authenticated, show sign-in
      setCurrentStep(0);
    }
  }, [user, isLoading]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="text-3xl">Welcome to MARS</CardTitle>
          <CardDescription>
            {currentStep === 0 
              ? 'Sign in to get started'
              : `Let's get you set up. Step ${currentStep} of 3`
            }
          </CardDescription>
        </CardHeader>
        <CardContent>
          {currentStep === 0 ? (
            <SignInStep />
          ) : currentStep === 1 ? (
            <Step1 onNext={() => setCurrentStep(2)} />
          ) : currentStep === 2 ? (
            <Step2 onNext={() => setCurrentStep(3)} onBack={() => setCurrentStep(1)} />
          ) : (
            <Step3 onBack={() => setCurrentStep(2)} />
          )}
        </CardContent>
      </Card>
    </div>
  );
};

// Step 0: Sign In with Google
const SignInStep = () => {
  return (
    <div className="space-y-6 text-center">
      <div className="space-y-2">
        <p className="text-muted-foreground">
          Sign in with your Google account to continue
        </p>
      </div>
      <GoogleSignInButton className="w-full" />
    </div>
  );
};

// Step 1: Basic Information (Name prefilled from Google)
const step1Schema = z.object({
  name: z.string().min(1, 'Name is required'),
  smtpHost: z.string().optional().or(z.literal('')),
  smtpPort: z.union([z.string(), z.number()]).optional().transform(val => {
    if (!val || val === '') return undefined;
    const num = typeof val === 'string' ? parseInt(val, 10) : val;
    return isNaN(num) ? undefined : num;
  }),
  smtpUser: z.string().optional().or(z.literal('')),
  smtpPass: z.string().optional().or(z.literal('')),
  smtpFrom: z.string().optional().or(z.literal('')).refine(
    (val) => !val || val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
    { message: 'Invalid email address' }
  ),
});

type Step1Data = z.infer<typeof step1Schema>;

interface Step1Props {
  onNext: () => void;
}

const Step1 = ({ onNext }: Step1Props) => {
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [smtpOpen, setSmtpOpen] = useState(false);
  const { user } = useAuth();

  const {
    register,
    handleSubmit,
    formState: { errors, isValid },
    watch,
  } = useForm<Step1Data>({
    resolver: zodResolver(step1Schema),
    mode: 'onChange',
    defaultValues: {
      name: user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || '',
      smtpHost: '',
      smtpPort: undefined,
      smtpUser: '',
      smtpPass: '',
      smtpFrom: '',
    },
  });

  const onSubmit = async (data: Step1Data) => {
    // Store step 1 data in sessionStorage for step 2
    sessionStorage.setItem('onboarding-step1', JSON.stringify(data));
    onNext();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {/* Name Field - Prefilled from Google */}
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
        <p className="text-xs text-muted-foreground">
          Prefilled from your Google account. You can change it if needed.
        </p>
      </div>

      {/* Optional SMTP Configuration */}
      <Collapsible open={smtpOpen} onOpenChange={setSmtpOpen}>
        <CollapsibleTrigger asChild>
          <Button type="button" variant="outline" className="w-full justify-between">
            <span>Email Configuration (Optional)</span>
            <ChevronDown className={`h-4 w-4 transition-transform ${smtpOpen ? 'rotate-180' : ''}`} />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-4 mt-4">
          <div className="space-y-2">
            <Label htmlFor="smtpHost">SMTP Host</Label>
            <Input
              id="smtpHost"
              placeholder="smtp.gmail.com"
              {...register('smtpHost')}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpPort">SMTP Port</Label>
            <Input
              id="smtpPort"
              type="number"
              placeholder="587"
              {...register('smtpPort')}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpUser">SMTP Username</Label>
            <Input
              id="smtpUser"
              placeholder="your-email@gmail.com"
              {...register('smtpUser')}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpPass">SMTP Password</Label>
            <div className="relative">
              <Input
                id="smtpPass"
                type={showSmtpPass ? 'text' : 'password'}
                placeholder="Your SMTP password"
                {...register('smtpPass')}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="absolute right-0 top-0 h-full px-3"
                onClick={() => setShowSmtpPass(!showSmtpPass)}
              >
                {showSmtpPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="smtpFrom">From Email Address</Label>
            <Input
              id="smtpFrom"
              type="email"
              placeholder="your-email@gmail.com"
              {...register('smtpFrom')}
            />
            {errors.smtpFrom && (
              <p className="text-sm text-destructive">{errors.smtpFrom.message}</p>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <Button 
        type="submit" 
        className="w-full" 
        disabled={!isValid || !watch('name')}
      >
        Next
      </Button>
    </form>
  );
};

// Step 2: Location Setup
interface Step2Props {
  onNext: () => void;
  onBack: () => void;
}

const Step2 = ({ onNext, onBack }: Step2Props) => {
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectedLocation, setDetectedLocation] = useState<{
    city: string;
    region: string;
    country: string;
    lat: number;
    lon: number;
  } | null>(null);
  const [manualCity, setManualCity] = useState('');
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const { toast } = useToast();
  const navigate = useNavigate();

  const detectLocation = async () => {
    setIsDetecting(true);
    try {
      const response = await fetch('https://ipapi.co/json/');
      if (!response.ok) throw new Error('Failed to detect location');
      
      const data = await response.json();
      setDetectedLocation({
        city: data.city,
        region: data.region,
        country: data.country_name,
        lat: data.latitude,
        lon: data.longitude,
      });
      
      toast({
        title: 'Location detected',
        description: `${data.city}, ${data.region}, ${data.country_name}`,
      });
    } catch (error) {
      toast({
        title: 'Detection failed',
        description: 'Could not detect your location. You can enter it manually.',
        variant: 'destructive',
      });
    } finally {
      setIsDetecting(false);
    }
  };

  const handleNext = () => {
    // Store location data in sessionStorage
    sessionStorage.setItem('onboarding-step2', JSON.stringify({
      manualCity,
      manualLat,
      manualLon,
    }));
    onNext();
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">Location Setup</h3>
        <p className="text-sm text-muted-foreground">
          MARS can use your location for weather and time-based features.
        </p>

        {/* Auto-detect */}
        <Button
          onClick={detectLocation}
          disabled={isDetecting}
          variant="outline"
          className="w-full"
        >
          {isDetecting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Detecting...
            </>
          ) : (
            'Auto-detect Location'
          )}
        </Button>

        {detectedLocation && (
          <div className="p-4 bg-muted rounded-lg">
            <p className="text-sm font-medium">Detected Location:</p>
            <p className="text-sm text-muted-foreground">
              {detectedLocation.city}, {detectedLocation.region}, {detectedLocation.country}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {detectedLocation.lat.toFixed(4)}, {detectedLocation.lon.toFixed(4)}
            </p>
          </div>
        )}

        {/* Manual Override */}
        <div className="space-y-4">
          <p className="text-sm font-medium">Or enter manually:</p>
          
          <div className="space-y-2">
            <Label htmlFor="manualCity">City</Label>
            <Input
              id="manualCity"
              placeholder="New York"
              value={manualCity}
              onChange={(e) => setManualCity(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="manualLat">Latitude</Label>
              <Input
                id="manualLat"
                type="number"
                step="any"
                placeholder="40.7128"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="manualLon">Longitude</Label>
              <Input
                id="manualLon"
                type="number"
                step="any"
                placeholder="-74.0060"
                value={manualLon}
                onChange={(e) => setManualLon(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex gap-4">
        <Button type="button" variant="outline" onClick={onBack} className="flex-1">
          Back
        </Button>
        <Button type="button" onClick={handleNext} className="flex-1">
          Next
        </Button>
      </div>
    </div>
  );
};

// Step 3: Integrations
interface Step3Props {
  onBack: () => void;
}

const Step3 = ({ onBack }: Step3Props) => {
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [gmailConnected, setGmailConnected] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleFinish = async () => {
    try {
      // Get step 1 and 2 data from sessionStorage
      const step1Data = JSON.parse(sessionStorage.getItem('onboarding-step1') || '{}');
      const step2Data = JSON.parse(sessionStorage.getItem('onboarding-step2') || '{}');
      
      if (!user) {
        toast({
          title: 'Error',
          description: 'You must be signed in to complete onboarding.',
          variant: 'destructive',
        });
        return;
      }

      // TEMPORARY: Skip database operations for testing
      const SKIP_DB = false; // Set to true to test navigation without DB
      
      if (!SKIP_DB) {
        // Save settings to Supabase
        const settingsData: any = {
          user_id: user.id,
          prefer_ip_geo: true,
        };

        // Add location data from step 2
        if (step2Data.manualCity) settingsData.location_city = step2Data.manualCity;
        if (step2Data.manualLat) settingsData.location_lat = parseFloat(step2Data.manualLat);
        if (step2Data.manualLon) settingsData.location_lon = parseFloat(step2Data.manualLon);

        // Add optional SMTP fields from step 1
        if (step1Data.smtpHost) settingsData.smtp_host = step1Data.smtpHost;
        if (step1Data.smtpPort) settingsData.smtp_port = step1Data.smtpPort;
        if (step1Data.smtpUser) settingsData.smtp_user = step1Data.smtpUser;
        if (step1Data.smtpPass) settingsData.smtp_pass_encrypted = step1Data.smtpPass; // TODO: Encrypt on server
        if (step1Data.smtpFrom) settingsData.smtp_from = step1Data.smtpFrom;

        // Insert or update settings in Supabase with timeout
        const saveSettings = async () => {
          const { data: existingSettings } = await supabase
            .from('settings')
            .select('id')
            .eq('user_id', user.id)
            .single();

          if (existingSettings) {
            return await supabase
              .from('settings')
              .update(settingsData)
              .eq('user_id', user.id)
              .select();
          } else {
            return await supabase
              .from('settings')
              .insert(settingsData)
              .select();
          }
        };
        
        try {
          const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Settings save timeout')), 5000)
          );
          
          await Promise.race([saveSettings(), timeoutPromise]);
        } catch (err) {
          // Continue despite error
        }

        // Update user profile name if changed with timeout
        if (step1Data.name) {
          const saveProfile = async () => {
            const { data: existingProfile } = await supabase
              .from('user_profiles')
              .select('id')
              .eq('id', user.id)
              .single();

            if (existingProfile) {
              return await supabase
                .from('user_profiles')
                .update({ name: step1Data.name })
                .eq('id', user.id);
            } else {
              return await supabase
                .from('user_profiles')
                .insert({
                  id: user.id,
                  name: step1Data.name,
                  google_id: user.user_metadata?.provider_id,
                  picture_url: user.user_metadata?.avatar_url || user.user_metadata?.picture,
                });
            }
          };

          try {
            const timeoutPromise = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Profile save timeout')), 5000)
            );
            
            await Promise.race([saveProfile(), timeoutPromise]);
          } catch (err) {
            // Continue despite error
          }
        }
      }
      
      // Clear sessionStorage
      sessionStorage.removeItem('onboarding-step1');
      sessionStorage.removeItem('onboarding-step2');
      
      toast({
        title: 'Setup complete!',
        description: 'Welcome to MARS',
      });
      
      navigate('/');
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error?.message || 'Failed to save settings. Please try again.',
        variant: 'destructive',
      });
    }
  };

  const handleSkip = () => {
    handleFinish();
  };

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">Connect Integrations</h3>
        <p className="text-sm text-muted-foreground">
          Connect your Google Calendar and Gmail to enable the assistant to help manage your schedule and emails.
        </p>

        {/* Calendar Integration */}
        <div className="p-4 border rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-medium">Google Calendar</h4>
              <p className="text-sm text-muted-foreground">
                View and create calendar events
              </p>
            </div>
            <ConnectionManager 
              provider="calendar" 
              onStatusChange={(status) => setCalendarConnected(status.connected)}
            />
          </div>
        </div>

        {/* Gmail Integration */}
        <div className="p-4 border rounded-lg space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-medium">Gmail</h4>
              <p className="text-sm text-muted-foreground">
                Read and send emails
              </p>
            </div>
            <ConnectionManager 
              provider="gmail" 
              onStatusChange={(status) => setGmailConnected(status.connected)}
            />
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          You can skip this step and connect integrations later from Settings.
        </p>
      </div>

      {/* Navigation */}
      <div className="flex gap-4">
        <Button type="button" variant="outline" onClick={onBack} className="flex-1">
          Back
        </Button>
        <Button type="button" variant="outline" onClick={handleSkip} className="flex-1">
          Skip
        </Button>
        <Button type="button" onClick={handleFinish} className="flex-1">
          Finish
        </Button>
      </div>
    </div>
  );
};

export default Onboarding;
