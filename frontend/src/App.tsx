import React, {useEffect, useState} from 'react';
import {NavigationContainer, DefaultTheme} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {ActivityIndicator, View} from 'react-native';
import {storage} from './lib/storage';
import LoginScreen from './screens/LoginScreen';
import SignupScreen from './screens/SignupScreen';
import HomeScreen from './screens/HomeScreen';
import PlansScreen from './screens/PlansScreen';

export type RootStackParamList = {
  Login: undefined;
  Signup: undefined;
  Home: undefined;
  Plans: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const theme = {
  ...DefaultTheme,
  colors: {...DefaultTheme.colors, background: '#0a1014', card: '#121d24', text: '#ecf3f5', border: '#22343f', primary: '#2dd4bf'},
};

export default function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    (async () => {
      const token = await storage.getAccess();
      setAuthed(!!token);
      setReady(true);
    })();
  }, []);

  if (!ready) {
    return <View style={{flex:1,backgroundColor:'#0a1014',alignItems:'center',justifyContent:'center'}}><ActivityIndicator color="#2dd4bf" /></View>;
  }

  return (
    <NavigationContainer theme={theme}>
      <Stack.Navigator screenOptions={{headerStyle:{backgroundColor:'#121d24'}, headerTintColor:'#ecf3f5', contentStyle:{backgroundColor:'#0a1014'}}}>
        {authed ? (
          <>
            <Stack.Screen name="Home" options={{title:'NEXORA'}}>
              {(props) => <HomeScreen {...props} onLogout={async () => { await storage.clear(); setAuthed(false); }} />}
            </Stack.Screen>
            <Stack.Screen name="Plans" options={{title:'Plans & Billing'}}>
              {(props) => <PlansScreen {...props} />}
            </Stack.Screen>
          </>
        ) : (
          <>
            <Stack.Screen name="Login" options={{title:'Log in'}}>
              {(props) => <LoginScreen {...props} onAuthed={() => setAuthed(true)} />}
            </Stack.Screen>
            <Stack.Screen name="Signup" options={{title:'Create account'}}>
              {(props) => <SignupScreen {...props} onAuthed={() => setAuthed(true)} />}
            </Stack.Screen>
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
