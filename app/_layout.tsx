import {Stack} from 'expo-router'
import {ProSession} from '../core/pro-session'
import {palette} from '../core/ui'

export default function Layout() {
  return <ProSession><Stack screenOptions={{headerShown:false,animation:'none',contentStyle:{backgroundColor:palette.paper}}}>
    <Stack.Screen name="pro" options={{presentation:'fullScreenModal',gestureEnabled:false,fullScreenGestureEnabled:false,animation:'none'}}/>
    <Stack.Screen name="privacy" options={{presentation:'card'}}/>
    <Stack.Screen name="terms" options={{presentation:'card'}}/>
  </Stack></ProSession>
}
