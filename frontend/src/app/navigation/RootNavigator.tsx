import React, {useEffect, useState} from 'react';
import {NavigationContainer, DefaultTheme} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {ActivityIndicator, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {HomeIcon, NetworkIcon, ShieldIcon, ProfileIcon} from '../../components/ui/AppIcon';
import {useAuthStore} from '../../store/authStore';
import {useTheme} from '../../theme/ThemeContext';
import WelcomeScreen from '../../features/authentication/WelcomeScreen';
import LoginScreen from '../../features/authentication/LoginScreen';
import SignupScreen from '../../features/authentication/SignupScreen';
import HomeScreen from '../../features/home/HomeScreen';
import NetworkScreen from '../../features/network/NetworkScreen';
import SecurityScreen from '../../features/security/SecurityScreen';
import ProfileScreen from '../../features/profile/ProfileScreen';
import PlansScreen from '../../features/payments/PlansScreen';
import LegalScreen from '../../features/profile/LegalScreen';
import {SplashExperience} from '../../components/splash/SplashExperience';
import {loadSplashSelection, MASTER_SPLASH_ID} from '../../lib/splashSelection';

export type AuthStackParamList = { Welcome: undefined; Login: undefined; Signup: undefined; Legal: { slug?: string } | undefined };
export type AppTabsParamList = { HomeTab: undefined; NetworkTab: undefined; SecurityTab: undefined; ProfileTab: undefined };
export type RootStackParamList = { Tabs: undefined; Plans: undefined; Legal: { slug?: string } | undefined };

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const Tabs = createBottomTabNavigator<AppTabsParamList>();
const Root = createNativeStackNavigator<RootStackParamList>();

function TabLabel({label, focused}: {label: string; focused: boolean}) {
  const colors = useTheme();
  return (
    <Text style={{color: focused ? colors.accent : colors.textMuted, fontSize: 11.5, fontWeight: focused ? '700' : '500', letterSpacing: 0.1}}>
      {label}
    </Text>
  );
}

function AppTabs() {
  const colors = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs.Navigator
      screenOptions={{
        headerStyle: {backgroundColor: colors.header},
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarStyle: {
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: Math.max(insets.bottom, 10) + 6,
          height: 68,
          borderRadius: 34,
          backgroundColor: colors.mode === 'dark' ? '#121A2C' : '#F4F7FD',
          borderWidth: 1,
          borderTopWidth: 1,
          borderColor: colors.mode === 'dark' ? 'rgba(140,170,230,0.18)' : 'rgba(20,40,80,0.10)',
          paddingBottom: 10,
          paddingTop: 8,
          shadowColor: '#000000',
          shadowOpacity: colors.mode === 'dark' ? 0.35 : 0.12,
          shadowRadius: 24,
          shadowOffset: {width: 0, height: 10},
          elevation: 18,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarItemStyle: {borderRadius: 24},
      }}>
      <Tabs.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({color}) => <HomeIcon color={color} />,
          tabBarLabel: ({focused}) => <TabLabel label="Home" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="NetworkTab"
        component={NetworkScreen}
        options={{
          title: 'Network',
          tabBarIcon: ({color}) => <NetworkIcon color={color} />,
          tabBarLabel: ({focused}) => <TabLabel label="Network" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="SecurityTab"
        component={SecurityScreen}
        options={{
          title: 'Security',
          tabBarIcon: ({color}) => <ShieldIcon color={color} />,
          tabBarLabel: ({focused}) => <TabLabel label="Security" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{
          title: 'Profile',
          tabBarIcon: ({color}) => <ProfileIcon color={color} />,
          tabBarLabel: ({focused}) => <TabLabel label="Profile" focused={focused} />,
        }}
      />
    </Tabs.Navigator>
  );
}

export default function RootNavigator() {
  const colors = useTheme();
  const {accessToken, mode, hydrated, hydrate} = useAuthStore();
  const [splashId, setSplashId] = useState<string | null>(null);
  const [splashDone, setSplashDone] = useState(false);
  useEffect(() => { hydrate(); }, [hydrate]);

  // Batch 1 dynamic splash: first launch shows the master composition;
  // later cold launches draw from the persisted shuffled pool.
  useEffect(() => {
    let alive = true;
    loadSplashSelection()
      .then((r) => { if (alive) setSplashId(r.id); })
      .catch(() => { if (alive) setSplashId(MASTER_SPLASH_ID); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!splashId) return;
    const t = setTimeout(() => setSplashDone(true), 1700);
    return () => clearTimeout(t);
  }, [splashId]);

  if (!hydrated) {
    return (
      <View style={{flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center'}}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const signedIn = Boolean(accessToken) || mode === 'guest';
  const navTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: colors.bg,
      card: colors.header,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };

  return (
    <>
    <NavigationContainer theme={navTheme}>
      {signedIn ? (
        <Root.Navigator
          screenOptions={{
            headerStyle: {backgroundColor: colors.header},
            headerTintColor: colors.text,
            headerShadowVisible: false,
            contentStyle: {backgroundColor: colors.bg},
          }}>
          <Root.Screen name="Tabs" component={AppTabs} options={{headerShown: false}} />
          <Root.Screen name="Plans" component={PlansScreen} options={{title: 'Plans & Billing'}} />
          <Root.Screen name="Legal" component={LegalScreen} options={{title: 'Legal'}} />
        </Root.Navigator>
      ) : (
        <AuthStack.Navigator
          initialRouteName="Welcome"
          screenOptions={{headerShown: false, contentStyle: {backgroundColor: colors.bg}}}>
          <AuthStack.Screen name="Welcome" component={WelcomeScreen} />
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Signup" component={SignupScreen} />
          <AuthStack.Screen name="Legal" component={LegalScreen} options={{headerShown: true, title: 'Legal'}} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
    {splashId && !splashDone ? (
      <View style={{position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, elevation: 50}}>
        <SplashExperience splashId={splashId} onPress={() => setSplashDone(true)} />
      </View>
    ) : null}
    </>
  );
}
