import React, {useEffect} from 'react';
import {NavigationContainer, DefaultTheme} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {ActivityIndicator, Text, View} from 'react-native';
import {useAuthStore} from '../../store/authStore';
import {colors} from '../../theme';
import WelcomeScreen from '../../features/authentication/WelcomeScreen';
import LoginScreen from '../../features/authentication/LoginScreen';
import SignupScreen from '../../features/authentication/SignupScreen';
import HomeScreen from '../../features/home/HomeScreen';
import NetworkScreen from '../../features/network/NetworkScreen';
import SecurityScreen from '../../features/security/SecurityScreen';
import ProfileScreen from '../../features/profile/ProfileScreen';
import PlansScreen from '../../features/payments/PlansScreen';

export type AuthStackParamList = { Welcome: undefined; Login: undefined; Signup: undefined };
export type AppTabsParamList = { HomeTab: undefined; NetworkTab: undefined; SecurityTab: undefined; ProfileTab: undefined };
export type RootStackParamList = { Tabs: undefined; Plans: undefined };

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const Tabs = createBottomTabNavigator<AppTabsParamList>();
const Root = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DefaultTheme,
  colors: {...DefaultTheme.colors, background: colors.bg, card: colors.bgElevated, text: colors.text, border: colors.border, primary: colors.accent},
};

function TabLabel({label, focused}: {label: string; focused: boolean}) {
  return <Text style={{color: focused ? colors.accent : colors.textMuted, fontSize: 12, fontWeight: focused ? '700' : '500'}}>{label}</Text>;
}

function AppTabs() {
  return (
    <Tabs.Navigator
      screenOptions={{
        headerStyle: {backgroundColor: colors.bgElevated},
        headerTintColor: colors.text,
        tabBarStyle: {backgroundColor: colors.bgElevated, borderTopColor: colors.border, height: 64, paddingBottom: 8, paddingTop: 8},
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
      }}>
      <Tabs.Screen name="HomeTab" component={HomeScreen} options={{title: 'Home', tabBarLabel: ({focused}) => <TabLabel label="Home" focused={focused} />}} />
      <Tabs.Screen name="NetworkTab" component={NetworkScreen} options={{title: 'Network', tabBarLabel: ({focused}) => <TabLabel label="Network" focused={focused} />}} />
      <Tabs.Screen name="SecurityTab" component={SecurityScreen} options={{title: 'Security', tabBarLabel: ({focused}) => <TabLabel label="Security" focused={focused} />}} />
      <Tabs.Screen name="ProfileTab" component={ProfileScreen} options={{title: 'Profile', tabBarLabel: ({focused}) => <TabLabel label="Profile" focused={focused} />}} />
    </Tabs.Navigator>
  );
}

export default function RootNavigator() {
  const {accessToken, mode, hydrated, hydrate} = useAuthStore();
  useEffect(() => { hydrate(); }, [hydrate]);

  if (!hydrated) {
    return <View style={{flex:1,backgroundColor:colors.bg,alignItems:'center',justifyContent:'center'}}><ActivityIndicator color={colors.accent} /></View>;
  }

  const signedIn = Boolean(accessToken) || mode === 'guest';

  return (
    <NavigationContainer theme={navTheme}>
      {signedIn ? (
        <Root.Navigator screenOptions={{headerStyle:{backgroundColor:colors.bgElevated}, headerTintColor: colors.text, contentStyle:{backgroundColor:colors.bg}}}>
          <Root.Screen name="Tabs" component={AppTabs} options={{headerShown: false}} />
          <Root.Screen name="Plans" component={PlansScreen} options={{title:'Plans & Billing'}} />
        </Root.Navigator>
      ) : (
        <AuthStack.Navigator initialRouteName="Welcome" screenOptions={{headerShown: false, contentStyle:{backgroundColor:colors.bg}}}>
          <AuthStack.Screen name="Welcome" component={WelcomeScreen} />
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Signup" component={SignupScreen} />
        </AuthStack.Navigator>
      )}
    </NavigationContainer>
  );
}
